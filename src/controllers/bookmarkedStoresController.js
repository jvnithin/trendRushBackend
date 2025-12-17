
import { pool } from "../models/db.js";

//  Add a bookmark
export const addBookmark = async (req, res) => {
  const { store_id } = req.body;
  const user_id = req.user.user_id;

  if (!store_id) return res.status(400).json({ message: "store_id required" });

  try {
    const [existing] = await pool.query(
      "SELECT * FROM user_store_bookmarks WHERE user_id = ? AND store_id = ?",
      [user_id, store_id]
    );
    if (existing.length > 0)
      return res.status(409).json({ message: "Already bookmarked" });

    await pool.query(
      "INSERT INTO user_store_bookmarks (user_id, store_id) VALUES (?, ?)",
      [user_id, store_id]
    );

    res.status(201).json({ message: "Bookmark added successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

//  Remove a bookmark
export const removeBookmark = async (req, res) => {
  const { store_id } = req.params;
  const user_id = req.user.user_id;

  try {
    const [result] = await pool.query(
      "DELETE FROM user_store_bookmarks WHERE user_id = ? AND store_id = ?",
      [user_id, store_id]
    );

    if (result.affectedRows === 0)
      return res.status(404).json({ message: "Bookmark not found" });

    res.json({ message: "Bookmark removed successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};

//  Get all bookmarked stores for user
export const getBookmarkedStores = async (req, res) => {
  const user_id = req.user.user_id;

  try {
    const [rows] = await pool.query(
      `SELECT s.* 
       FROM teststores s 
       INNER JOIN user_store_bookmarks b 
       ON s.id = b.store_id 
       WHERE b.user_id = ?`,
      [user_id]
    );

    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
};
