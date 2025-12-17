// routes/stores.js
import express from 'express';
import { getAllStores, getNearbyStores, getOnTheWayStores,getSimilarStores,getStoreDetails,getStoreProducts,getRecommendedStores } from '../controllers/storeController.js';

const router = express.Router();

router.get('/recommended',getRecommendedStores);
router.get('/nearby', getNearbyStores);
router.get('/',getAllStores );
router.get('/:id',getOnTheWayStores);
router.get('/details/:id',getStoreDetails);
router.get('/:storeId/products', getStoreProducts);
router.post('/:id/similar', getSimilarStores);

export default router;
