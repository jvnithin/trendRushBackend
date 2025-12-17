import express from 'express';
import { getAllProducts,getProductsById ,getProductById} from '../controllers/productController.js';

const router=express.Router();
router.get('/',getAllProducts);
router.get('/:id',getProductById);
router.get('/level/:id',getProductsById);
export default router;