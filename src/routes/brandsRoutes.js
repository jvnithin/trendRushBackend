import express from 'express'
import { getAllBrands, getProductsByBrandId } from '../controllers/brandsController.js';

const router=express.Router();

router.get('/',getAllBrands);
router.get('/:brandId',getProductsByBrandId);
export default router;