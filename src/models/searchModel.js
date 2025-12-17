import { logger } from "../utils/logger.js";
import { pool } from "./db.js";


export const insertRecentStoreSearched = async (userId, name) => {
  if (!userId || !name) return null;

  try {
    // Insert or update the search term
    const insertSql = `
      INSERT INTO recent_store_searches (user_id, store_name)
      VALUES (?, ?)
      ON DUPLICATE KEY UPDATE searched_at = CURRENT_TIMESTAMP
      `;
    await pool.query(insertSql, [userId, name]);

    // Check if user has more than 5 searches
    const countSql = `
      SELECT COUNT(*) as total
      FROM recent_store_searches
      WHERE user_id = ?
      `;
    const [countResult] = await pool.query(countSql, [userId]);
    const totalSearches = countResult[0].total;

    // If more than 5, delete the oldest ones
    if (totalSearches > 5) {
      const deleteOldSql = `
         DELETE FROM recent_store_searches
         WHERE user_id = ?
         ORDER BY searched_at ASC
         LIMIT ?
         `;
      const excessRows = totalSearches - 5;
      await pool.query(deleteOldSql, [userId, excessRows]);
    }

    return { success: true };
  } catch (err) {
    logger.error("Error occured while inserting recent store searched", {
      error: err.message,
      userId,
    });
    throw err;
  }
};

/**
 * Fetch Recent Store Searches
 * ===========================
 * Retrieves user's recent store searches ordered by most recent first.
 * Limited to 5 results to match the cleanup policy.
 */
export const fetchRecentSearchedStores = async (userId) => {
  const sql = `
      SELECT id, store_name AS search_term
      FROM recent_store_searches
      WHERE user_id = ?
      ORDER BY searched_at DESC
      LIMIT 5
    `;
  const param = [userId];

  try {
    const [rows] = await pool.query(sql, param);
    return rows || null;
  } catch (err) {
    logger.error("Error occured while fetching recently searched stores", {
      error: err.message,
      userId,
    });
    throw err;
  }
};

/**
 * Delete Specific Store Search from History
 * =========================================
 * Removes a specific store search term from user's search history.
 * Used when user wants to manually clean up their search history.
 */
export const deleteFromRecentSearchedStores = async (userId, name) => {
  if (!userId || !name) return false;

  const sql = `
      DELETE FROM recent_store_searches
      WHERE user_id = ? AND store_name = ?
      `;
  const params = [userId, name];

  try {
    const [result] = await pool.query(sql, params);
    return result.affectedRows > 0; // returns true if a row was deleted
  } catch (err) {
    logger.error("Error occurred while deleting recent store search:", {
      error: err.message,
      userId,
      name,
    });
    throw err;
  }
};


export const deleteFromRecentSearchedProducts = async (userId, title) => {
  if (!userId || !title) return false;

  const sql = `
      DELETE FROM recent_product_searches
      WHERE user_id = ? AND product_title = ?
      `;
  const params = [userId, title];

  try {
    const [result] = await pool.query(sql, params);
    return result.affectedRows > 0; // returns true if a row was deleted
  } catch (err) {
    logger.error("Error occurred while deleting recent product search:", {
      error: err.message,
      userId,
      title,
    });
    throw err;
  }
};

export const findStoresByName = async (
  name,
  limit = parseInt(process.env.PAGINATION_LIMIT) || 20,
  offset = 0
) => {
  if (!name) return null;

  const sql = `SELECT * FROM teststores WHERE LOWER(name) LIKE ? LIMIT ? OFFSET ?`;
  const params = [`%${name.toLowerCase()}%`, limit, offset];

  try {
    const [rows] = await pool.query(sql, params);
    return rows || null;
  } catch (err) {
    logger.error("Error occured while fetching stores from the database", {
      error: err.message,
      searchTerm: name,
    });
    throw err;
  }
};


export const getStoreCountByName = async (name) => {
  if (!name) return 0;

  const sql = `SELECT COUNT(*) as count FROM teststores WHERE LOWER(name) LIKE ?`;
  const params = [`%${name.toLowerCase()}%`];

  try {
    const [rows] = await pool.query(sql, params);
    return rows[0].count;
  } catch (err) {
    logger.error("Error occurred while counting stores", {
      error: err.message,
      searchTerm: name,
    });
    throw err;
  }
};


export const insertRecentProductSearched = async (userId, title) => {
  if (!userId || !title) return null;

  try {
    // Insert or update the search term
    const insertSql = `
      INSERT INTO recent_product_searches (user_id, product_title)
      VALUES (?, ?)
      ON DUPLICATE KEY UPDATE searched_at = CURRENT_TIMESTAMP
      `;
    await pool.query(insertSql, [userId, title]);

    // Check if user has more than 5 searches
    const countSql = `
      SELECT COUNT(*) as total
      FROM recent_product_searches
      WHERE user_id = ?
      `;
    const [countResult] = await pool.query(countSql, [userId]);
    const totalSearches = countResult[0].total;

    // If more than 5, delete the oldest ones
    if (totalSearches > 5) {
      const deleteOldSql = `
         DELETE FROM recent_product_searches
         WHERE user_id = ?
         ORDER BY searched_at ASC
         LIMIT ?
         `;
      const excessRows = totalSearches - 5;
      await pool.query(deleteOldSql, [userId, excessRows]);
    }

    return { success: true };
  } catch (err) {
    logger.error("Error occured while inserting recent product searched", {
      error: err.message,
      userId,
      title,
    });
    throw err;
  }
};

export const fetchRecentSearchedProducts = async (userId) => {
  const sql = `
      SELECT id, product_title AS search_term
      FROM recent_product_searches
      WHERE user_id = ?
      ORDER BY searched_at DESC
      LIMIT 5
    `;
  const param = [userId];

  try {
    const [rows] = await pool.query(sql, param);
    return rows || null;
  } catch (err) {
    logger.error("Error occured while fetching recently searched products", {
      error: err.message,
      userId,
    });
    throw err;
  }
};



export const findProductsByTitle = async (
  title,
  limit = parseInt(process.env.PAGINATION_LIMIT) || 20,
  offset = 0
) => {
  if (!title) return null;

  const sql = `
    SELECT 
      p.id,
      p.name,
      b.name AS brand,
      p.price,
      (
        SELECT pi.image_url 
        FROM product_images pi 
        WHERE pi.product_id = p.id 
        LIMIT 1
      ) AS image
    FROM fproducts p
    LEFT JOIN brands b ON p.brand_id = b.id
    WHERE LOWER(p.name) LIKE ?
    LIMIT ? OFFSET ?
  `;

  const params = [`%${title.toLowerCase()}%`, limit, offset];

  try {
    const [rows] = await pool.query(sql, params);
    return rows || null;
  } catch (err) {
    logger.error("Error occurred while fetching products from the database", {
      error: err.message,
      searchTerm: title,
    });
    throw err;
  }
};
export const getProductCountByTitle = async (title) => {
  if (!title) return 0;

  // ✅ --- FIX: Changed 'title' to 'name' in the WHERE clause ---
  const sql = `SELECT COUNT(*) as count FROM testproducts WHERE LOWER(name) LIKE ?`;
  const params = [`%${title.toLowerCase()}%`];

  try {
    const [rows] = await pool.query(sql, params);
    return rows[0].count;
  } catch (err) {
    logger.error("Error occurred while counting products", {
      error: err.message,
      searchTerm: title,
    });
    throw err;
  }
};

export const findCategoriesByName = async (
  name,
  limit = parseInt(process.env.PAGINATION_LIMIT) || 20,
  offset = 0
) => {
  if (!name) return null;

  const sql = `SELECT * FROM categories WHERE LOWER(name) LIKE ? LIMIT ? OFFSET ?`;
  const params = [`%${name.toLowerCase()}%`, limit, offset];

  try {
    const [rows] = await pool.query(sql, params);
    return rows || null;
  } catch (err) {
    logger.error("Error occured while fetching categories from the database", {
      error: err.message,
      searchTerm: name,
    });
    throw err;
  }
};

export const getCategoryCountByName = async (name) => {
  if (!name) return 0;

  const sql = `SELECT COUNT(*) as count FROM categories WHERE LOWER(name) LIKE ?`;
  const params = [`%${name.toLowerCase()}%`];

  try {
    const [rows] = await pool.query(sql, params);
    return rows[0].count;
  } catch (err) {
    logger.error("Error occurred while counting categories", {
      error: err.message,
      searchTerm: name,
    });
    throw err;
  }
};


export const findFproductsByTitle = async (
  title,
  limit = parseInt(process.env.PAGINATION_LIMIT) || 20,
  offset = 0
) => {
  if (!title) return null;

  const sql = `
    SELECT 
      p.id,
      p.name,
      b.name AS brand,
      p.price,
      (
        SELECT pi.image_url 
        FROM product_images pi 
        WHERE pi.product_id = p.id 
        LIMIT 1
      ) AS image
    FROM fproducts p
    LEFT JOIN brands b ON p.brand_id = b.id
    WHERE LOWER(p.name) LIKE ?
    LIMIT ? OFFSET ?
  `;
  const params = [`%${title.toLowerCase()}%`, limit, offset];

  try {
    const [rows] = await pool.query(sql, params);
    const products = rows.map((row) => ({
      id: row.id,
      name: row.name,
      brand: row.brand || null, // from brands table
      price: Number(row.price),
      image: row.image || null, // fallback if no image found
    }));

    return products;
  } catch (err) {
    logger.error("Error occurred while fetching fproducts by title", {
      error: err.message,
      searchTerm: title,
    });
    throw err;
  }
};
export const getFproductCountByTitle = async (title) => {
  if (!title) return 0;

  // ✅ --- FIX: Changed 'title' to 'name' in the WHERE clause ---
  const sql = `SELECT COUNT(*) as count FROM fproducts WHERE LOWER(name) LIKE ?`;
  const params = [`%${title.toLowerCase()}%`];

  try {
    const [rows] = await pool.query(sql, params);
    return rows[0].count;
  } catch (err) {
    logger.error("Error occurred while counting fproducts", {
      error: err.message,
      searchTerm: title,
    });
    throw err;
  }
};