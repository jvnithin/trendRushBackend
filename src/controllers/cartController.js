import { pool } from "../models/db.js";

export const getCart = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT 
          c.id AS cartId,
          c.qty,
          c.size,
          p.id AS productId,
          p.name,
          b.name AS brand,
          b.logo_url AS brandLogo,
          p.price,
          p.old_price AS originalPrice,
          p.discount,
          p.store_id,
          pi.image_url AS image,
          c.color_id,
          pc.name AS color
       FROM carts c
       JOIN fproducts p ON c.product_id = p.id
       LEFT JOIN brands b ON p.brand_id = b.id
       LEFT JOIN product_images pi ON p.id = pi.product_id
       LEFT JOIN product_colors pc ON c.color_id = pc.id
       WHERE c.user_id = ?
       GROUP BY c.id`,
      [req.user.user_id]
    );

    res.json(rows);
  } catch (err) {
    next(err);
  }
};

export const addToCart = async (req, res, next) => {
  try {

    const { productId, qty, size, colorId } = req.body;
    await pool.query(
      `INSERT INTO carts (user_id, product_id, qty, size, color_id) 
       VALUES (?, ?, ?, ?, ?)`,
      [req.user.user_id, productId, qty || 1, size || null, colorId || null]
    );
    res.json({ message: "Added to cart" });
  } catch (err) {
    next(err);
  }
};

export const updateCartItem = async (req, res, next) => {
  try {
    const { qty, size, colorId } = req.body;
    await pool.query(
      `UPDATE carts 
       SET qty = ?, size = ?, color_id = ?
       WHERE id = ? AND user_id = ?`,
      [qty, size || null, colorId || null, req.params.id, req.user.user_id]
    );
    res.json({ message: "Cart item updated" });
  } catch (err) {
    next(err);
  }
};

export const removeCartItem = async (req, res, next) => {
  try {
    await pool.query(`DELETE FROM carts WHERE id = ? AND user_id = ?`, [
      req.params.id,
      req.user.user_id
    ]);
    res.json({ message: "Item removed" });
  } catch (err) {
    next(err);
  }
};

export const clearCart = async (req, res, next) => {
  try {
    await pool.query(`DELETE FROM carts WHERE user_id = ?`, [req.user.id]);
    res.json({ message: "Cart cleared" });
  } catch (err) {
    next(err);
  }
};
