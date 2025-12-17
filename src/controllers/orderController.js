import { pool } from "../models/db.js";
export const placeOrder = async (req, res) => {
  const {
    items,
    subtotal: subtotalParam,
    discount = 0,
    tax = 0,
    shipping_fee = 0,
    grand_total: grandTotalParam,
    payment_method = "UNKNOWN",
    shipping_address_id,
    notes,
    metadata,
  } = req.body;

  console.debug("Incoming items:", items);

  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "No items provided" });
  }

  const userId = req.user?.user_id;
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    
    const normalized = items.map((it) => {
      const product_id = Number(it.product_id ?? it.productId ?? it.product_id);
      const qty = Number(it.quantity ?? it.qty ?? 1);
      const price = Number(it.price ?? 0); 
      const originalPrice = it.originalPrice ?? it.old_price ?? it.original_price ?? null;
      const originalPriceNum = originalPrice !== null ? Number(originalPrice) : null;
      const providedStoreId = it.store_id ?? it.storeId ?? null;

      return {
        raw: it,
        product_id,
        product_name: it.product_name ?? it.name ?? null,
        sku: it.sku ?? null,
        image: it.image ?? it.product_image_url ?? null,
        size: it.size ?? null,
        color: it.color ?? null,
        qty,
        price,
        originalPriceNum,
        providedStoreId,
      };
    });

    const missingStoreProductIds = normalized
      .filter((n) => n.providedStoreId === null || n.providedStoreId === undefined)
      .map((n) => n.product_id)
      .filter(Boolean);

    const productToStoreMap = {};
    if (missingStoreProductIds.length > 0) {
      const placeholders = missingStoreProductIds.map(() => "?").join(",");
      const [rows] = await conn.execute(
        `SELECT id, store_id FROM fproducts WHERE id IN (${placeholders})`,
        missingStoreProductIds
      );
      rows.forEach((r) => {
        productToStoreMap[Number(r.id)] = r.store_id === null ? null : Number(r.store_id);
      });
    }

    const productIdsForCartCleanup = new Set();
    normalized.forEach((n) => {
      if (n.providedStoreId !== null && n.providedStoreId !== undefined) {
        n.store_id = Number(n.providedStoreId);
      } else {
        n.store_id = productToStoreMap[n.product_id] ?? null;
      }
      if (n.product_id) productIdsForCartCleanup.add(n.product_id);
    });

    const stillMissing = normalized.filter((n) => n.store_id === null || n.store_id === undefined);
    if (stillMissing.length > 0) {
      const missingProductIds = stillMissing.map((n) => n.product_id);
      await conn.rollback();
      return res.status(400).json({
        error: "Missing store_id for some products. Provide store_id or ensure product->store mapping exists.",
        missing_product_ids: missingProductIds,
      });
    }

    
    const groups = {}; 
    for (const n of normalized) {
      const sKey = String(n.store_id);
      if (!groups[sKey]) {
        groups[sKey] = {
          store_id: Number(n.store_id),
          store_name: null,
          items: [],
          subtotal: 0,
          final_items_total: 0,
          total_qty: 0,
          item_level_discount_total: 0,
        };
      }

      const perUnitDiscount = n.originalPriceNum
        ? Number(n.originalPriceNum) - Number(n.price)
        : 0;

      const discountTotalForLine = perUnitDiscount * n.qty;
      const finalLineTotal = n.price * n.qty;
      groups[sKey].items.push({
        product_id: n.product_id,
        product_name: n.product_name,
        product_sku: n.sku,
        product_image_url: n.image,
        size: n.size,
        color: n.color,
        quantity: n.qty,
        price: n.price,
        discount_per_unit: perUnitDiscount,
        discount_total: discountTotalForLine,
        final_price: finalLineTotal,
      });

      groups[sKey].subtotal += n.price * n.qty;
      groups[sKey].final_items_total += finalLineTotal;
      groups[sKey].total_qty += n.qty;
      groups[sKey].item_level_discount_total += discountTotalForLine;
    }

    const allStoreIds = Object.values(groups).map((g) => g.store_id);
    if (allStoreIds.length > 0) {
      const placeholders = allStoreIds.map(() => "?").join(",");
      const [storeRows] = await conn.execute(
        `SELECT id, name FROM teststores WHERE id IN (${placeholders})`,
        allStoreIds
      );
      const storeNameMap = {};
      storeRows.forEach((r) => (storeNameMap[Number(r.id)] = r.name));
      Object.values(groups).forEach((g) => {
        g.store_name = storeNameMap[g.store_id] ?? null;
      });
    }

    const totalItems = Object.values(groups).reduce((s, g) => s + g.total_qty, 0);
    const totalStores = Object.keys(groups).length;
    const computedSubtotal = Number(
      Object.values(groups).reduce((s, g) => s + Number(g.subtotal || 0), 0).toFixed(2)
    );
    const subtotal = subtotalParam ?? computedSubtotal;
    const grand_total = grandTotalParam ?? Number((subtotal - discount + tax + shipping_fee).toFixed(2));

    const orderNumber = `ORD-${Date.now()}`;
    const transactionId = `TXN-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const [orderResult] = await conn.execute(
      `INSERT INTO norders
       (user_id, order_number, total_items, total_stores, subtotal, discount, tax, shipping_fee, grand_total,
        payment_method, payment_status, order_status, shipping_address_id, notes, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        orderNumber,
        totalItems,
        totalStores,
        subtotal,
        discount,
        tax,
        shipping_fee,
        grand_total,
        (payment_method || "UNKNOWN").toUpperCase(),
        "PAID",
        "PENDING",
        shipping_address_id || null,
        notes || null,
        metadata ? JSON.stringify(metadata) : null,
      ]
    );

    const orderId = orderResult.insertId;

    const totalGroupsSubtotal = Object.values(groups).reduce((s, g) => s + Number(g.subtotal || 0), 0);
    const fallbackDenominator = Object.values(groups).reduce((s, g) => s + g.total_qty, 0) || 1;

    const orderShopsResult = [];
    let sgIndex = 1;

    for (const gKey of Object.keys(groups)) {
      const g = groups[gKey];

      const weight =
        totalGroupsSubtotal > 0 ? Number(g.subtotal) / totalGroupsSubtotal : g.total_qty / fallbackDenominator;

      const allocated_order_discount = Number(discount || 0) * weight;
      const allocated_tax = Number(tax || 0) * weight;
      const allocated_shipping = Number(shipping_fee || 0) * weight;

      const store_subtotal = Number(g.subtotal.toFixed(2));
      const store_discount_total = Number((g.item_level_discount_total + allocated_order_discount).toFixed(2));
      const store_tax = Number(allocated_tax.toFixed(2));
      const store_shipping_fee = Number(allocated_shipping.toFixed(2));
      const store_total = Number((g.final_items_total - allocated_order_discount + allocated_tax + allocated_shipping).toFixed(2));
      const store_total_items = g.total_qty;

      const storeOrderNumber = `${orderNumber}-S${sgIndex++}`;
      const [storeInsert] = await conn.execute(
        `INSERT INTO norder_store_groups
         (order_id, store_id, store_order_number, store_total_items, store_subtotal, store_discount, store_tax, store_shipping_fee, store_total, store_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          g.store_id,
          storeOrderNumber,
          store_total_items,
          store_subtotal,
          store_discount_total,
          store_tax,
          store_shipping_fee,
          store_total,
          "PENDING",
        ]
      );
      const store_group_id = storeInsert.insertId;

      const insertedItems = [];
      for (const it of g.items) {
        const perUnitDiscount = Number(it.discount_per_unit || 0);
        const finalPriceLine = Number(it.final_price || 0); 

        const [itemRes] = await conn.execute(
          `INSERT INTO norder_items
           (order_id, store_group_id, product_id, product_name, product_sku, product_image_url, size, color, quantity, price, discount, final_price, item_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderId,
            store_group_id,
            it.product_id,
            it.product_name,
            it.product_sku,
            it.product_image_url,
            it.size,
            it.color,
            it.quantity,
            it.price, 
            perUnitDiscount, 
            finalPriceLine,
            "PENDING",
          ]
        );

        insertedItems.push({
          order_item_id: itemRes.insertId,
          product_id: it.product_id,
          product_name: it.product_name,
          sku: it.product_sku,
          image: it.product_image_url,
          quantity: it.quantity,
          price: it.price,
          discount_per_unit: perUnitDiscount,
          final_price: finalPriceLine,
        });
      }

      orderShopsResult.push({
        store_group_id,
        store_order_number: storeOrderNumber,
        store_id: g.store_id,
        store_name: g.store_name,
        total_items: store_total_items,
        subtotal: store_subtotal,
        discount: store_discount_total,
        tax: store_tax,
        shipping_fee: store_shipping_fee,
        grand_total: store_total,
        status: "PENDING",
        items: insertedItems,
      });
    }

    const productIds = Array.from(productIdsForCartCleanup);
    if (productIds.length > 0) {
      const placeholders = productIds.map(() => "?").join(",");
      await conn.execute(
        `DELETE FROM carts WHERE user_id = ? AND product_id IN (${placeholders})`,
        [userId, ...productIds]
      );
    }

    await conn.commit();

    let shippingAddress = null;
    if (shipping_address_id) {
      const [shippingRows] = await conn.execute(
        `SELECT name, phone, address_line1, address_line2, city, state, pincode FROM addresses WHERE address_id = ?`,
        [shipping_address_id]
      );
      shippingAddress = shippingRows.length > 0 ? shippingRows[0] : null;
    }
    return res.status(201).json({
      message: "Order created successfully",
      order_id: orderId,
      order_number: orderNumber,
      transaction_id: transactionId,
      payment_method: (payment_method || "UNKNOWN").toUpperCase(),
      payment_status: "PAID",
      amount_paid: grand_total,
      placed_at: new Date().toISOString(),
      shipping_address: shippingAddress,
      order_shops: orderShopsResult,
      summary: {
        subtotal,
        discount,
        tax,
        shipping_fee,
        grand_total,
      },
    });
  } catch (err) {
    console.error("Order creation error (grouped):", err);
    await conn.rollback();
    return res.status(500).json({ error: "Failed to create order" });
  } finally {
    conn.release();
  }
};

export const getOrderHistory = async (req, res, next) => {
  try {
    const userId = req.user?.user_id;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * perPage;

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS count FROM norders WHERE user_id = ?`,
      [userId]
    );
    const totalItems = Number(countRows?.[0]?.count ?? 0);
    if (totalItems === 0)
      return res.json({ data: [], totalItems: 0, page, perPage });

    const [ordersRows] = await pool.query(
      `
      SELECT
        order_id AS orderId,
        order_number AS orderNumber,
        total_items AS totalItems,
        subtotal,
        grand_total AS grandTotal,
        order_status AS orderStatus,
        placed_at AS placedAt,
        -- keep shipping_address_id in case client wants to show short address later
        shipping_address_id AS shippingAddressId
      FROM norders
      WHERE user_id = ?
      ORDER BY placed_at DESC
      LIMIT ? OFFSET ?
      `,
      [userId, perPage, offset]
    );

    if (!ordersRows.length)
      return res.json({ data: [], totalItems, page, perPage });

    const orderIds = ordersRows.map(o => o.orderId);
    const placeholders = orderIds.map(() => '?').join(',');
    const [storeGroupsRows] = await pool.query(
      `
      SELECT
        sg.store_group_id AS storeGroupId,
        sg.order_id AS orderId,
        sg.store_id AS storeId,
        s.name AS storeName,
        s.latitude AS storeLat,
        s.longitude AS storeLng,
        sg.store_status AS storeStatus
      FROM norder_store_groups sg
      LEFT JOIN teststores s ON s.id = sg.store_id
      WHERE sg.order_id IN (${placeholders})
      ORDER BY sg.order_id DESC, sg.created_at ASC
      `,
      orderIds
    );

    const ordersMap = new Map();
    ordersRows.forEach(o => {
      ordersMap.set(o.orderId, {
        orderId: String(o.orderId),
        orderNumber: o.orderNumber,
        totalItems: Number(o.totalItems ?? 0),
        subtotal: Number(o.subtotal ?? 0),
        grandTotal: Number(o.grandTotal ?? 0),
        orderStatus: o.orderStatus,
        placedAt: o.placedAt,
        shippingAddressId: o.shippingAddressId ?? null,
        storeGroups: [],
      });
    });

    storeGroupsRows.forEach(sg => {
      const order = ordersMap.get(sg.orderId);
      if (!order) return;
      order.storeGroups.push({
        storeGroupId: String(sg.storeGroupId),
        storeId: sg.storeId != null ? String(sg.storeId) : null,
        storeName: sg.storeName ?? null,
        storeLat: sg.storeLat != null ? Number(sg.storeLat) : null,
        storeLng: sg.storeLng != null ? Number(sg.storeLng) : null,
        storeStatus: sg.storeStatus ?? null,
      });
    });

    const ordersResult = Array.from(ordersMap.values());

    return res.json({
      data: ordersResult,
      totalItems,
      page,
      perPage,
    });
  } catch (err) {
    console.error("getOrderHistory (summary) error:", err);
    next(err);
  }
};


export const deleteOrderStoreGroup = async (req, res) => {
  const { orderId, storeGroupId } = req.params;
  const userId = req.user?.user_id;
  if (!orderId || !storeGroupId) {
    return res.status(400).json({ message: 'Missing orderId or storeGroupId' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [orderRows] = await conn.execute(
      `SELECT order_id AS orderId, user_id AS userId, order_status AS orderStatus, subtotal, tax, shipping_fee AS shippingFee, grand_total AS grandTotal
       FROM norders WHERE order_id = ? FOR UPDATE`,
      [orderId]
    );
    if (orderRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Order not found' });
    }
    const order = orderRows[0];

    const isOwner = String(order.userId) === String(userId);
    const isStaff = req.user?.role === 'admin' || req.user?.role === 'staff';
    if (!isOwner && !isStaff) {
      await conn.rollback();
      return res.status(403).json({ message: 'Not authorized to modify this order' });
    }

    const [sgRows] = await conn.execute(
      `SELECT store_group_id AS storeGroupId, store_status AS storeStatus, store_total AS storeTotal
       FROM norder_store_groups WHERE store_group_id = ? AND order_id = ? FOR UPDATE`,
      [storeGroupId, orderId]
    );
    if (sgRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Store group not found for this order' });
    }
    const storeGroup = sgRows[0];

    const nonCancellable = ['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED', 'CANCELLED'];
    if (nonCancellable.includes(String(storeGroup.storeStatus ?? '').toUpperCase())) {
      await conn.rollback();
      return res.status(400).json({ message: `Cannot cancel store group in status ${storeGroup.storeStatus}` });
    }

    await conn.execute(`DELETE FROM norder_items WHERE store_group_id = ?`, [storeGroupId]);

    await conn.execute(`DELETE FROM norder_store_groups WHERE store_group_id = ?`, [storeGroupId]);

    const [totalsRows] = await conn.execute(
      `SELECT COALESCE(SUM(store_total),0) AS subtotal, COALESCE(SUM(store_tax),0) AS tax
       FROM norder_store_groups WHERE order_id = ?`,
      [orderId]
    );
    const newSubtotal = Number(totalsRows[0]?.subtotal ?? 0);
    const newTax = Number(totalsRows[0]?.tax ?? 0);

    const shippingFee = Number(order.shippingFee ?? 0);

    const platformFee = 0;

    const newGrandTotal = Number((newSubtotal + newTax + shippingFee + platformFee).toFixed(2));

    await conn.execute(
      `UPDATE norders SET subtotal = ?, tax = ?, grand_total = ? WHERE order_id = ?`,
      [newSubtotal, newTax, newGrandTotal, orderId]
    );

    const [remRows] = await conn.execute(
      `SELECT COUNT(*) AS cnt FROM norder_store_groups WHERE order_id = ?`,
      [orderId]
    );
    const remaining = Number(remRows[0]?.cnt ?? 0);
    if (remaining === 0) {
      await conn.execute(`UPDATE norders SET order_status = 'CANCELLED' WHERE order_id = ?`, [orderId]);
    }

    await conn.commit();

    const [updatedOrderRows] = await conn.execute(
      `SELECT order_id AS orderId, order_number AS orderNumber, order_status AS orderStatus,
              subtotal, discount, tax, shipping_fee AS shippingFee, grand_total AS grandTotal
       FROM norders WHERE order_id = ?`,
      [orderId]
    );
    const updatedOrder = updatedOrderRows[0] ?? null;

    const [remainingGroups] = await conn.execute(
      `SELECT store_group_id AS storeGroupId, order_id AS orderId, store_id AS storeId, store_order_number AS storeOrderNumber,
              store_total_items AS storeTotalItems, store_subtotal AS storeSubtotal, store_discount AS storeDiscount,
              store_tax AS storeTax, store_shipping_fee AS storeShippingFee, store_total AS storeTotal,
              store_status AS storeStatus, tracking_number AS trackingNumber, courier_name AS courierName, created_at AS createdAt,
              confirmed_at AS confirmedAt, shipped_at AS shippedAt, delivered_at AS deliveredAt
       FROM norder_store_groups WHERE order_id = ? ORDER BY created_at`,
      [orderId]
    );
    return res.json({
      success: true,
      message: 'Store group removed and order totals updated',
      order: updatedOrder,
      storeGroups: remainingGroups,
      remainingCount: remaining,
    });
  } catch (err) {
    if (conn) {
      try { await conn.rollback(); } catch (e) { /* ignore */ }
    }
    console.error('deleteOrderStoreGroup err', err);
    return res.status(500).json({ message: 'Failed to delete store group', error: err?.message ?? String(err) });
  } finally {
    if (conn) try { conn.release(); } catch (e) {}
  }
};

export const softDeleteOrder = async (req, res) => {
  const userId = req.user?.user_id;
  const userRole = req.user?.role ?? "user";
  const orderId = req.params.orderId;

  if (!orderId) return res.status(400).json({ success: false, message: "orderId required" });
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [orderRows] = await conn.execute(
      `SELECT order_id AS orderId, user_id AS userId, order_status AS orderStatus
       FROM norders WHERE order_id = ? FOR UPDATE`,
      [orderId]
    );

    if (orderRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: "Order not found" });
    }
    const order = orderRows[0];

    if (String(order.orderStatus ?? "").toUpperCase() === "CANCELLED") {
      await conn.rollback();
      return res.status(400).json({ success: false, message: "Order already cancelled" });
    }
    const isOwner = String(order.userId) === String(userId);
    const isAdmin = userRole === "admin" || userRole === "staff";
    if (!isOwner && !isAdmin) {
      await conn.rollback();
      return res.status(403).json({ success: false, message: "Not authorized to delete this order" });
    }

    const [sgRows] = await conn.execute(
      `SELECT store_group_id AS id, store_status AS status
       FROM norder_store_groups
       WHERE order_id = ? FOR UPDATE`,
      [orderId]
    );

    const nonCancellable = ["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "RETURNED"];
    const blocked = sgRows.find(sg => nonCancellable.includes(String(sg.status ?? "").toUpperCase()));
    if (blocked) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: `Cannot cancel order: store group ${blocked.id} is in status ${blocked.status}`,
      });
    }

    await conn.execute(
      `UPDATE norder_store_groups SET store_status = 'CANCELLED' WHERE order_id = ?`,
      [orderId]
    );

    await conn.execute(
      `UPDATE norder_items SET item_status = 'CANCELLED' WHERE order_id = ?`,
      [orderId]
    );

    await conn.execute(
      `UPDATE norders SET order_status = 'CANCELLED' WHERE order_id = ?`,
      [orderId]
    );

    await conn.commit();
    const [updatedRows] = await conn.execute(
      `SELECT
         order_id AS orderId,
         user_id AS userId,
         order_number AS orderNumber,
         order_status AS orderStatus,
         total_items AS totalItems,
         total_stores AS totalStores,
         subtotal,
         discount,
         tax,
         shipping_fee AS shippingFee,
         grand_total AS grandTotal,
         payment_method AS paymentMethod,
         payment_status AS paymentStatus,
         placed_at AS placedAt,
         notes,
         metadata
       FROM norders
       WHERE order_id = ?`,
      [orderId]
    );

    return res.json({
      success: true,
      message: "Order cancelled (soft-delete applied)",
      order: updatedRows[0] ?? null,
    });
  } catch (err) {
    if (conn) {
      try { await conn.rollback(); } catch (e) { /* ignore */ }
    }
    console.error("softDeleteOrder error", err);
    return res.status(500).json({ success: false, message: "Server error", error: err?.message ?? String(err) });
  } finally {
    if (conn) try { conn.release(); } catch (e) {}
  }
};


export const getOrderById = async (req, res, next) => {
  try {
    const userId = req.user?.user_id;
    const orderId = req.params.id;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    if (!orderId) return res.status(400).json({ message: "order id required" });

    const [orderRows] = await pool.query(
      `SELECT
         order_id AS orderId,
         order_number AS orderNumber,
         user_id AS userId,
         total_items AS totalItems,
         total_stores AS totalStores,
         subtotal,
         discount,
         tax,
         shipping_fee AS shippingFee,
         grand_total AS grandTotal,
         payment_method AS paymentMethod,
         payment_status AS paymentStatus,
         order_status AS orderStatus,
         placed_at AS placedAt,
         notes,
         metadata,
         shipping_address_id AS shippingAddressId
       FROM norders
       WHERE order_id = ?`,
      [orderId]
    );

    if (!orderRows.length) return res.status(404).json({ message: "Order not found" });

    const orderRow = orderRows[0];

    let shippingAddress = null;
    if (orderRow.shippingAddressId) {
      const [addrRows] = await pool.query(
        `SELECT
           address_id AS addressId,
           name,
           address_line1 AS addressLine1,
           address_line2 AS addressLine2,
           city,
           state,
           country,
           pincode,
           phone,
           lat,
           lng
         FROM addresses
         WHERE address_id = ?`,
        [orderRow.shippingAddressId]
      );
      if (addrRows.length) shippingAddress = addrRows[0];
    }

    const [storeGroupsRows] = await pool.query(
      `SELECT
         sg.store_group_id AS storeGroupId,
         sg.order_id AS orderId,
         sg.store_id AS storeId,
         s.name AS storeName,
         s.latitude AS storeLat,
         s.longitude AS storeLng,
         sg.store_order_number AS storeOrderNumber,
         sg.store_total_items AS storeTotalItems,
         sg.store_subtotal AS storeSubtotal,
         sg.store_discount AS storeDiscount,
         sg.store_tax AS storeTax,
         sg.store_shipping_fee AS storeShippingFee,
         sg.store_total AS storeTotal,
         sg.store_status AS storeStatus,
         sg.tracking_number AS trackingNumber,
         sg.courier_name AS courierName,
         sg.created_at AS createdAt,
         sg.confirmed_at AS confirmedAt,
         sg.shipped_at AS shippedAt,
         sg.delivered_at AS deliveredAt,
         -- optional driver columns if you have them on the table
         sg.driver_lat AS driverLat,
         sg.driver_lng AS driverLng
       FROM norder_store_groups sg
       LEFT JOIN teststores s ON s.id = sg.store_id
       WHERE sg.order_id = ?
       ORDER BY sg.created_at ASC`,
      [orderId]
    );

    const storeGroupIds = storeGroupsRows.map((r) => r.storeGroupId);
    let itemsRows = [];
    if (storeGroupIds.length) {
      const placeholders = storeGroupIds.map(() => "?").join(",");
      const [rows] = await pool.query(
        `SELECT
           i.order_item_id AS orderItemId,
           i.order_id AS orderId,
           i.store_group_id AS storeGroupId,
           i.product_id AS productId,
           i.product_name AS productName,
           i.product_sku AS productSku,
           i.product_image_url AS productImageUrl,
           i.size,
           i.color,
           i.quantity,
           i.price,
           i.discount,
           i.final_price AS finalPrice,
           i.item_status AS itemStatus,
           b.name AS brand
         FROM norder_items i
         LEFT JOIN fproducts p ON i.product_id = p.id
         LEFT JOIN brands b ON p.brand_id = b.id
         WHERE i.store_group_id IN (${placeholders})
         ORDER BY i.store_group_id, i.order_item_id`,
        storeGroupIds
      );
      itemsRows = rows;
    }

    const clampNum = (v) => (v === null || v === undefined ? null : Number(v));

    const interpolate = (fromLat, fromLng, toLat, toLng, frac = 0.5) => {
      if (fromLat == null || fromLng == null) return null;
      if (toLat == null || toLng == null) return { latitude: fromLat, longitude: fromLng };
      const lat = Number(fromLat) + (Number(toLat) - Number(fromLat)) * frac;
      const lng = Number(fromLng) + (Number(toLng) - Number(fromLng)) * frac;
      return { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
    };

 
    const inTransitStatuses = new Set([
      "OUT_FOR_DELIVERY",
      "SHIPPED",
      "PICKED_UP",
      "IN_TRANSIT",
      "PARTIALLY_SHIPPED",
      "PARTIALLY_DELIVERED",
    ]);
    const deliveredStatuses = new Set(["DELIVERED"]);

    const storeGroupMap = new Map();
    const storeGroups = storeGroupsRows.map((sg) => {
      const storeLat = clampNum(sg.storeLat);
      const storeLng = clampNum(sg.storeLng);
      const destLat = shippingAddress ? clampNum(shippingAddress.lat) : null;
      const destLng = shippingAddress ? clampNum(shippingAddress.lng) : null;

      let driverPos = null;
      if (sg.driverLat != null && sg.driverLng != null) {
        driverPos = { latitude: Number(sg.driverLat), longitude: Number(sg.driverLng) };
      } else {
        const status = String(sg.storeStatus ?? "").toUpperCase();
        if (deliveredStatuses.has(status)) {
          driverPos = destLat != null && destLng != null ? { latitude: destLat, longitude: destLng } : { latitude: storeLat, longitude: storeLng };
        } else if (inTransitStatuses.has(status)) {
          driverPos = interpolate(storeLat, storeLng, destLat, destLng, 0.5) || { latitude: storeLat, longitude: storeLng };
        } else {
          driverPos = { latitude: storeLat, longitude: storeLng };
        }
      }

      const sgObj = {
        storeGroupId: String(sg.storeGroupId),
        storeOrderNumber: sg.storeOrderNumber,
        storeId: sg.storeId != null ? String(sg.storeId) : null,
        storeName: sg.storeName || null,
        storeLat: storeLat,
        storeLng: storeLng,
        storeTotalItems: clampNum(sg.storeTotalItems),
        storeSubtotal: clampNum(sg.storeSubtotal),
        storeDiscount: clampNum(sg.storeDiscount),
        storeTax: clampNum(sg.storeTax),
        storeShippingFee: clampNum(sg.storeShippingFee),
        storeTotal: clampNum(sg.storeTotal),
        storeStatus: sg.storeStatus,
        trackingNumber: sg.trackingNumber || null,
        courierName: sg.courierName || null,
        createdAt: sg.createdAt,
        confirmedAt: sg.confirmedAt || null,
        shippedAt: sg.shippedAt || null,
        deliveredAt: sg.deliveredAt || null,
        driver: driverPos,
        items: [],
      };

      storeGroupMap.set(String(sg.storeGroupId), sgObj);
      return sgObj;
    });

     itemsRows.forEach((it) => {
      const sg = storeGroupMap.get(String(it.storeGroupId));
      if (!sg) return;
      sg.items.push({
        orderItemId: String(it.orderItemId),
        productId: String(it.productId),
        productName: it.productName,
        brand: it.brand || null, 
        productSku: it.productSku || null,
        size: it.size || null,
        color: it.color || null,
        quantity: Number(it.quantity),
        price: Number(it.price),
        discount: Number(it.discount),
        finalPrice: Number(it.finalPrice),
        itemStatus: it.itemStatus,
        image: it.productImageUrl || null,
      });
    });

    const order = {
      orderId: String(orderRow.orderId),
      orderNumber: orderRow.orderNumber,
      userId: orderRow.userId,
      totalItems: Number(orderRow.totalItems),
      totalStores: Number(orderRow.totalStores ?? (storeGroups.length)),
      subtotal: Number(orderRow.subtotal ?? 0),
      discount: Number(orderRow.discount ?? 0),
      tax: Number(orderRow.tax ?? 0),
      shippingFee: Number(orderRow.shippingFee ?? 0),
      grandTotal: Number(orderRow.grandTotal ?? 0),
      paymentMethod: orderRow.paymentMethod,
      paymentStatus: orderRow.paymentStatus,
      orderStatus: orderRow.orderStatus,
      placedAt: orderRow.placedAt,
      notes: orderRow.notes,
      metadata: (typeof orderRow.metadata === "string") ? (() => { try { return JSON.parse(orderRow.metadata); } catch { return orderRow.metadata; } })() : orderRow.metadata,
      shippingAddress: shippingAddress,
      storeGroups: storeGroups,
    };

    return res.json({ data: order });
  } catch (err) {
    console.error("getOrderById error:", err);
    next(err);
  }
};

export const updateStatus = async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const { orderId } = req.params;
    const {
      orderStatus: incomingStatus,
      updatedAt,
      storeGroupId,
      driverId,
      driverLat,
      driverLng,
      courierName,
      trackingNumber,
      estimatedDeliveryDate,
      storeNotes,
      storeMetadata,
    } = req.body;

    const io = req.app?.get("io");

    if (!orderId) return res.status(400).json({ error: "Missing orderId param" });
    if (!incomingStatus || typeof incomingStatus !== "string")
      return res.status(400).json({ error: "Missing or invalid orderStatus in body" });

    const orderStatusRaw = incomingStatus.toUpperCase();

    const FRONTEND_TO_DB_MAP = {
      PENDING: "PENDING",
      CONFIRMED: "CONFIRMED",
      PACKED: "PACKED",
      PICKED_UP: "SHIPPED",
      IN_TRANSIT: "SHIPPED",
      NEAR_DELIVERY: "OUT_FOR_DELIVERY",
      DELIVERED: "DELIVERED",
    };

    const mappedStatus = FRONTEND_TO_DB_MAP[orderStatusRaw] || orderStatusRaw;

    await conn.beginTransaction();

    const [orderRows] = await conn.query("SELECT * FROM norders WHERE order_id = ? FOR UPDATE", [orderId]);
    if (!orderRows || orderRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ error: "Order not found" });
    }
    const orderRow = orderRows[0];

    const now = new Date();
    const updatedAtToUse = updatedAt ? new Date(updatedAt) : now;

    let newMetadataStr;
    try {
      const metaObj = orderRow.metadata ? (typeof orderRow.metadata === "string" ? JSON.parse(orderRow.metadata) : orderRow.metadata) : {};
      if (!Array.isArray(metaObj.status_history)) metaObj.status_history = [];
      metaObj.status_history.push({
        status: mappedStatus,
        rawStatus: orderStatusRaw,
        changedAt: updatedAtToUse.toISOString(),
        note: "Updated from simulation/backend",
      });
      newMetadataStr = JSON.stringify(metaObj);
    } catch (metaErr) {
      newMetadataStr = JSON.stringify({
        status_history: [{
          status: mappedStatus,
          rawStatus: orderStatusRaw,
          changedAt: updatedAtToUse.toISOString(),
          note: "Updated from simulation/backend (metadata parse fallback)"
        }]
      });
    }

    await conn.query(
      `UPDATE norders SET order_status = ?, metadata = ? WHERE order_id = ?`,
      [mappedStatus, newMetadataStr, orderId]
    );

    let storeGroupsSql = "SELECT * FROM norder_store_groups WHERE order_id = ?";
    let storeGroupsParams = [orderId];
    if (storeGroupId) {
      storeGroupsSql = "SELECT * FROM norder_store_groups WHERE store_group_id = ? AND order_id = ?";
      storeGroupsParams = [storeGroupId, orderId];
    }

    const [storeGroupsRows] = await conn.query(storeGroupsSql, storeGroupsParams);
    const updatedStoreGroups = [];

    const statusToTimestampColumn = (status) => {
      switch (status) {
        case "CONFIRMED": return "confirmed_at";
        case "PACKED": return "packed_at";
        case "SHIPPED": return "shipped_at";
        case "OUT_FOR_DELIVERY": return "out_for_delivery_at";
        case "DELIVERED": return "delivered_at";
        case "CANCELLED": return "cancelled_at";
        default: return null;
      }
    };

    const frontendStatusToDriverStatus = (s) => {
      switch (s) {
        case "PICKED_UP": return "PICKED";
        case "IN_TRANSIT":
        case "SHIPPED": return "IN_TRANSIT";
        case "DELIVERED": return "DELIVERED";
        case "CANCELLED": return "CANCELLED";
        default: return null;
      }
    };

    for (const group of storeGroupsRows) {
      const timestampColumn = statusToTimestampColumn(mappedStatus);
      const updates = [];
      const params = [];

      updates.push("store_status = ?");
      params.push(mappedStatus);

      if (timestampColumn) {
        updates.push(`${timestampColumn} = ?`);
        params.push(updatedAtToUse);
      }

      if (driverId !== undefined) { updates.push("driver_id = ?"); params.push(driverId); }
      if (driverLat !== undefined) { updates.push("driver_lat = ?"); params.push(driverLat); }
      if (driverLng !== undefined) { updates.push("driver_lng = ?"); params.push(driverLng); }

      const mappedDriverStatus = frontendStatusToDriverStatus(orderStatusRaw);
      if (mappedDriverStatus) { updates.push("driver_status = ?"); params.push(mappedDriverStatus); }

      if (courierName !== undefined) { updates.push("courier_name = ?"); params.push(courierName); }
      if (trackingNumber !== undefined) { updates.push("tracking_number = ?"); params.push(trackingNumber); }
      if (estimatedDeliveryDate !== undefined) { updates.push("estimated_delivery_date = ?"); params.push(estimatedDeliveryDate); }
      if (storeNotes !== undefined) { updates.push("store_notes = ?"); params.push(storeNotes); }
      if (storeMetadata !== undefined) {
        try {
          updates.push("store_metadata = ?");
          params.push(typeof storeMetadata === "string" ? storeMetadata : JSON.stringify(storeMetadata));
        } catch (e) { /* ignore */ }
      }

      updates.push("updated_at = ?");
      params.push(now);

      params.push(group.store_group_id); 

      const updateSql = `UPDATE norder_store_groups SET ${updates.join(", ")} WHERE store_group_id = ?`;
      await conn.query(updateSql, params);

      const [freshRows] = await conn.query("SELECT * FROM norder_store_groups WHERE store_group_id = ?", [group.store_group_id]);
      if (freshRows && freshRows[0]) updatedStoreGroups.push(freshRows[0]);
    }

    await conn.commit();

    try {
      if (io) {
        io.to(`order_${orderId}`).emit("orderStatusUpdated", {
          orderId,
          status: mappedStatus,
          rawStatus: orderStatusRaw,
          updatedAt: updatedAtToUse,
        });
        for (const sg of updatedStoreGroups) {
          io.to(`store_order_${sg.store_group_id}`).emit("storeGroupStatusUpdated", {
            orderId,
            storeGroupId: sg.store_group_id,
            status: sg.store_status,
            updatedAt: sg.updated_at,
          });
        }
      }
    } catch (ioErr) {
      console.warn("Socket emit error (non-fatal):", ioErr);
    }

    const [updatedOrderRows] = await conn.query("SELECT * FROM norders WHERE order_id = ?", [orderId]);
    return res.json({
      success: true,
      message: `Order ${orderId} updated to ${mappedStatus}`,
      order: updatedOrderRows[0] || null,
      updatedStoreGroups,
    });
  } catch (err) {
    try { await conn.rollback(); } catch (rbErr) { console.error("rollback error", rbErr); }
    console.error("Error updating order status:", err);
    return res.status(500).json({ error: err.message || "Internal error" });
  } finally {
    conn.release();
  }
};