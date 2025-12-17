import { Router } from 'express';
import { getProfile, updateProfile } from '../controllers/userController.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';

const r = Router();
r.get('/user/profile', authMiddleware, getProfile);
r.put('/user/profile', authMiddleware,updateProfile);
export default r;
