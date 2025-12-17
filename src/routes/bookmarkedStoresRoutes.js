import express from 'express';
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { addBookmark, getBookmarkedStores, removeBookmark } from '../controllers/bookmarkedStoresController.js';

const router=express.Router();
router.use(authMiddleware);
router.post("/", addBookmark); 
router.get("/", getBookmarkedStores); 
router.delete("/:store_id", removeBookmark); 

export default router;