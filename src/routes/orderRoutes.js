
import express from "express";
import {
  getOrderHistory,
  placeOrder,
  deleteOrderStoreGroup,
  softDeleteOrder,
  getOrderById,
  updateStatus
} from "../controllers/orderController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

const router = express.Router();

router.use(authMiddleware);
router.post("/", placeOrder);
router.get("/", getOrderHistory);
router.get("/:id", getOrderById);
router.patch('/:orderId', updateStatus);

router.delete("/:orderId", softDeleteOrder);
router.delete('/:orderId/store-groups/:storeGroupId', deleteOrderStoreGroup);

export default router;