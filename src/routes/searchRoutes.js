// import { Router } from "express";
// import { deleteRecentSearchedProduct, deleteRecentSearchedStore, getRecentSearchedProducts, getRecentSearchedStores, searchProducts, searchStores } from "../controllers/searchController.js";
// import { authMiddleware } from "../middlewares/authMiddleware.js";

// const router = Router();

// router.use(authMiddleware);

// router.get("/stores", searchStores);
// router.get("/products", searchProducts);
// router.get("/recentProducts", getRecentSearchedProducts);
// router.get("/recentStores", getRecentSearchedStores);
// router.delete("/recentStores/:storeName", deleteRecentSearchedStore);
// router.delete("/recentProducts/:productTitle", deleteRecentSearchedProduct);


// export default router;




import { Router } from "express";
import {
  deleteRecentSearchedProduct,
  deleteRecentSearchedStore,
  getRecentSearchedProducts,
  getRecentSearchedStores,
  searchCategories,
  searchFproducts,
  searchProducts,
  searchStores,
} from "../controllers/searchController.js";
import { authMiddleware } from "../middlewares/authMiddleware.js";

const router = Router();

router.use(authMiddleware);

router.get("/stores", searchStores);
router.get("/products", searchProducts); // Searches the 'testproducts' table
router.get("/categories", searchCategories);
router.get("/fproducts", searchFproducts); // Searches the 'fproducts' table

router.get("/recentProducts", getRecentSearchedProducts);
router.get("/recentStores", getRecentSearchedStores);
router.delete("/recentStores/:storeName", deleteRecentSearchedStore);
router.delete("/recentProducts/:productTitle", deleteRecentSearchedProduct);

export default router;