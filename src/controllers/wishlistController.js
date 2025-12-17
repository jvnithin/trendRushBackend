
import { pool } from '../models/db.js';


export const addToWishlist = async (req, res) => {
  try {
    const { productId, colorId, selectedSize } = req.body;
    const userId = req.user.user_id;

    const [existing] = await pool.query(
      `SELECT * FROM wishlist 
       WHERE user_id = ? AND product_id = ? 
       AND (color_id = ? OR (color_id IS NULL AND ? IS NULL))
       AND (selected_size = ? OR (selected_size IS NULL AND ? IS NULL))`,
      [userId, productId, colorId, colorId, selectedSize, selectedSize]
    );

    if (existing.length > 0) {
      return res.json({ success: false, message: 'Product already in wishlist' });
    }

    await pool.query(
      `INSERT INTO wishlist (user_id, product_id, color_id, selected_size)
       VALUES (?, ?, ?, ?)`,
      [userId, productId, colorId || null, selectedSize || null]
    );

    res.json({ success: true, message: 'Product added to wishlist' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'Database error' });
  }
};

export const removeFromWishlist = async (req, res) => {
  try {
    const { productId } = req.params;
    const userId = req.user.user_id;

    await pool.query(
      `DELETE FROM wishlist WHERE user_id = ? AND product_id = ?`,
      [userId, productId]
    );

    res.json({ success: true, message: 'Product removed from wishlist' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'Database error' });
  }
};

export const getUserWishlist = async (req, res) => {
  try {
    const userId = req.user.user_id;

    const [rows] = await pool.query(
      `SELECT 
          w.id AS wishlist_id, 
          f.id AS product_id, 
          f.name, 
          b.name AS brand, 
          f.old_price, 
          f.discount, 
          f.price,
          f.reviews_count,
          f.rating,
          f.available_sizes,
          (
            SELECT image_url 
            FROM product_images 
            WHERE product_id = f.id 
            LIMIT 1
          ) AS imageUrl,
          ts.name AS store_name,
          ts.location AS store_location
       FROM wishlist w
       JOIN fproducts f ON w.product_id = f.id
       LEFT JOIN brands b ON f.brand_id = b.id
       LEFT JOIN teststores ts ON f.store_id = ts.id
       WHERE w.user_id = ?
       ORDER BY w.created_at DESC`,
      [userId]
    );

    const formatted = rows.map(row => ({
      id: row.product_id.toString(),
      name: row.name,
      brand: row.brand || 'Unknown Brand',
      imageUrl: row.imageUrl,
      currentPrice: parseFloat(row.price),
      originalPrice: parseFloat(row.old_price),
      discount: row.discount,
      sizes: row.available_sizes,
      store: {
        name: row.store_name || 'Unknown Store',
        location: row.store_location || 'N/A',
      },
      isInStock: true,
    }));

    res.json(formatted);
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: 'Database error' });
  }
};

