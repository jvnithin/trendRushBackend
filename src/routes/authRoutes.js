
import { Router } from "express";
import {
  initiate,
  verify,
  refreshToken,
  closeSession,
} from "../controllers/authController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

const r = Router();
r.post("/user/auth/initiate", initiate);
r.post("/user/auth/verify", verify);
r.post("/user/auth/session/refresh", refreshToken);
r.post("/user/auth/session/close", authMiddleware, closeSession);
export default r;
