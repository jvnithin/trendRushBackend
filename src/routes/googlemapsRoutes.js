import { Router } from "express";
import { authMiddleware } from "../middlewares/authMiddleware.js";
import { autocomplete, getApiKey, placeDetails, reverseGeocoding } from "../controllers/googlemapsController.js";

const router=Router();
// router.use(authMiddleware);
router.post('/reverse-geocode',reverseGeocoding);
router.post('/autocomplete',autocomplete);
router.post('/place-details',placeDetails)
router.get('/getApiKey',getApiKey)
export default router;