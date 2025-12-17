import fs from 'fs';
import path from 'path';
import { pool } from '../models/db.js';
import { buildInvoiceHTML } from '../services/invoiceTemplate.js';
import { generatePdfBufferFromHtml, savePdfBuffer } from '../services/pdfGenerator.js';

export const generateAndSendInvoice = async (req, res) => {
  const INVOICE_FOLDER = path.join(process.cwd(), 'src', 'public', 'uploads', 'invoices');

  const ensureInvoiceFolder = () => {
    if (!fs.existsSync(INVOICE_FOLDER)) {
      fs.mkdirSync(INVOICE_FOLDER, { recursive: true });
    }
  };

  try {
    ensureInvoiceFolder();

    const orderIdParam = req.params.orderId ?? req.body.orderId;

    if (!orderIdParam) {
      return res.status(400).json({ success: false, message: 'orderId is required' });
    }

    // 1) Load order row
    const orderSql = 'SELECT * FROM norders WHERE order_id = ? LIMIT 1';
    const [orderRows] = await pool.query(orderSql, [orderIdParam]);

    if (!orderRows || orderRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    const orderRow = orderRows[0];

    // 2) Load store groups (detailed query using norder_store_groups schema)
    const storeGroupsSql = `
      SELECT
        sg.store_group_id,
        sg.order_id,
        sg.store_id,
        sg.store_order_number,
        sg.store_total_items,
        sg.store_subtotal,
        sg.store_discount,
        sg.store_tax,
        sg.store_shipping_fee,
        sg.store_total,
        sg.store_status,
        sg.confirmed_at,
        sg.packed_at,
        sg.shipped_at,
        sg.out_for_delivery_at,
        sg.delivered_at,
        sg.cancelled_at,
        sg.tracking_number,
        sg.courier_name,
        sg.estimated_delivery_date,
        sg.store_notes,
        sg.store_metadata,
        sg.created_at AS sg_created_at,
        sg.updated_at AS sg_updated_at,
        sg.driver_id,
        sg.driver_lat,
        sg.driver_lng,
        sg.driver_status
      FROM norder_store_groups sg
      WHERE sg.order_id = ?
      ORDER BY sg.store_group_id ASC
    `;
    let storeGroupsRows = [];
    try {
      const sgResult = await pool.query(storeGroupsSql, [orderRow.order_id]);
      storeGroupsRows = Array.isArray(sgResult) && Array.isArray(sgResult[0]) ? sgResult[0] : (sgResult || []);
    } catch (sgErr) {
      storeGroupsRows = [];
    }

    // normalize store groups
    const normalizedStoreGroups = (storeGroupsRows || []).map((sg) => {
      let parsedMeta = null;
      try {
        parsedMeta = sg.store_metadata ? (typeof sg.store_metadata === 'string' ? JSON.parse(sg.store_metadata) : sg.store_metadata) : null;
      } catch (mErr) {
        parsedMeta = null;
      }

      const storeName =
        (sg.store_name && String(sg.store_name).trim()) ||
        (parsedMeta && (parsedMeta.storeName || parsedMeta.name || parsedMeta.store_name)) ||
        null;
      const storeLogo =
        (sg.store_logo && String(sg.store_logo).trim()) ||
        (parsedMeta && (parsedMeta.storeLogo || parsedMeta.logo || parsedMeta.store_logo)) ||
        null;

      return {
        storeGroupId: sg.store_group_id,
        orderId: sg.order_id,
        storeId: sg.store_id,
        storeOrderNumber: sg.store_order_number,
        storeTotalItems: Number(sg.store_total_items ?? 0),
        storeSubtotal: Number(sg.store_subtotal ?? 0),
        storeDiscount: Number(sg.store_discount ?? 0),
        storeTax: Number(sg.store_tax ?? 0),
        storeShippingFee: Number(sg.store_shipping_fee ?? 0),
        storeTotal: Number(sg.store_total ?? 0),
        storeStatus: sg.store_status ?? null,
        confirmedAt: sg.confirmed_at ? new Date(sg.confirmed_at) : null,
        packedAt: sg.packed_at ? new Date(sg.packed_at) : null,
        shippedAt: sg.shipped_at ? new Date(sg.shipped_at) : null,
        outForDeliveryAt: sg.out_for_delivery_at ? new Date(sg.out_for_delivery_at) : null,
        deliveredAt: sg.delivered_at ? new Date(sg.delivered_at) : null,
        cancelledAt: sg.cancelled_at ? new Date(sg.cancelled_at) : null,
        trackingNumber: sg.tracking_number ?? null,
        courierName: sg.courier_name ?? null,
        estimatedDeliveryDate: sg.estimated_delivery_date ? new Date(sg.estimated_delivery_date) : null,
        storeNotes: sg.store_notes ?? null,
        storeMetadata: parsedMeta,
        createdAt: sg.sg_created_at ? new Date(sg.sg_created_at) : null,
        updatedAt: sg.sg_updated_at ? new Date(sg.sg_updated_at) : null,
        driverId: sg.driver_id ?? null,
        driverLat: sg.driver_lat != null ? Number(sg.driver_lat) : null,
        driverLng: sg.driver_lng != null ? Number(sg.driver_lng) : null,
        driverStatus: sg.driver_status ?? null,
        storeName,
        storeLogo,
      };
    });

    // 3) Load items (norder_items)
    const itemsSql = `
      SELECT
        oi.order_item_id,
        oi.order_id,
        oi.store_group_id,
        oi.product_id,
        oi.product_name,
        oi.product_sku,
        oi.product_image_url AS product_image,
        oi.size,
        oi.color,
        oi.quantity,
        oi.price,
        oi.discount,
        oi.final_price
      FROM norder_items oi
      WHERE oi.order_id = ?
      ORDER BY oi.store_group_id, oi.order_item_id
    `;
    const [itemsRows] = await pool.query(itemsSql, [orderRow.order_id]);

    // 4) Compose storeGroups + items
    const storeGroupsMap = new Map();
    normalizedStoreGroups.forEach((sg) => {
      storeGroupsMap.set(String(sg.storeGroupId), {
        storeGroupId: sg.storeGroupId,
        storeName: sg.storeName || `Store ${sg.storeGroupId}`,
        storeLogo: sg.storeLogo || null,
        items: [],
        storeSubtotal: sg.storeSubtotal,
        storeTotalItems: sg.storeTotalItems,
        storeTotal: sg.storeTotal,
        storeStatus: sg.storeStatus,
      });
    });

    (itemsRows || []).forEach((it) => {
      const key = String(it.store_group_id ?? 'default');
      if (!storeGroupsMap.has(key)) {
        storeGroupsMap.set(key, {
          storeGroupId: it.store_group_id ?? 'default',
          storeName: 'Store',
          storeLogo: null,
          items: [],
        });
      }
      storeGroupsMap.get(key).items.push({
        orderItemId: it.order_item_id,
        productId: it.product_id,
        productName: it.product_name,
        quantity: Number(it.quantity ?? 1),
        price: Number(it.final_price ?? it.price ?? 0),
        brand: null,
        size: it.size ?? null,
        productImage: it.product_image ?? null,
        storeGroupId: it.store_group_id ?? null,
      });
    });

    const storeGroups = Array.from(storeGroupsMap.values());

    // 5) Prepare invoice items (flat)
    const invoiceItems = [];
    for (const sg of storeGroups) {
      for (const it of sg.items) {
        invoiceItems.push({
          name: it.productName || 'Item',
          qty: it.quantity ?? 1,
          price: Number(it.price ?? 0),
          brand: it.brand ?? undefined,
          size: it.size ?? undefined,
          storeName: sg.storeName,
        });
      }
    }

    // 6) Build invoice HTML using your builder
    const html = buildInvoiceHTML({
      order: {
        orderId: orderRow.order_id,
        orderNumber: orderRow.order_number,
        placedAt: orderRow.placed_at ?? orderRow.created_at,
        subtotal: Number(orderRow.subtotal ?? 0),
        tax: Number(orderRow.tax ?? 0),
        shippingFee: Number(orderRow.shipping_fee ?? 0),
        grandTotal: Number(orderRow.grand_total ?? 0),
      },
      storeName: storeGroups[0]?.storeName ?? '',
      customerName: orderRow.customer_name ?? orderRow.shipping_name ?? '',
      customerPhone: orderRow.customer_phone ?? orderRow.shipping_phone ?? '',
      items: invoiceItems,
    });

    // 7) Generate PDF buffer from HTML
    let pdfBuffer;
    try {
      pdfBuffer = await generatePdfBufferFromHtml(html, { format: 'A4' });
      if (!Buffer.isBuffer(pdfBuffer)) {
        throw new Error('PDF generator did not return a Buffer');
      }
    } catch (genErr) {
      return res.status(500).json({ success: false, message: 'PDF generation failed', error: String(genErr) });
    }

    // 8) Save file on server - use canonical INVOICE_FOLDER
    const fileName = `invoice_${orderRow.order_number ?? orderRow.order_id}_${Date.now()}.pdf`;
    const relativeSavePathUnderSrc = path.join('src', 'public', 'uploads', 'invoices', fileName);

    let savedPath;
    try {
      if (typeof savePdfBuffer === 'function') {
        savedPath = await savePdfBuffer(pdfBuffer, relativeSavePathUnderSrc);
      } else {
        const absoluteSavePath = path.join(INVOICE_FOLDER, fileName);
        fs.writeFileSync(absoluteSavePath, pdfBuffer);
        savedPath = absoluteSavePath;
      }

      if (!savedPath) {
        throw new Error('savePdfBuffer did not return a saved path');
      }

      const resolvedSavedPath = path.isAbsolute(savedPath) ? savedPath : path.resolve(process.cwd(), savedPath);
      const stat = fs.statSync(resolvedSavedPath);

      const fileUrl = `${req.protocol}://${req.get('host')}/uploads/invoices/${encodeURIComponent(fileName)}`;

      const fileBase64 = pdfBuffer.toString('base64');

      return res.json({
        success: true,
        message: 'Invoice generated',
        data: {
          fileName,
          savedPath: resolvedSavedPath,
          fileUrl,
          fileBase64,
        },
      });
    } catch (saveErr) {
      return res.status(500).json({ success: false, message: 'Failed to save invoice file', error: String(saveErr) });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Internal server error while generating invoice', error: String(err) });
  }
};
