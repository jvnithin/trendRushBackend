

import {
  deleteFromRecentSearchedProducts,
  deleteFromRecentSearchedStores,
  fetchRecentSearchedProducts,
  fetchRecentSearchedStores,
  findCategoriesByName,
  findFproductsByTitle,
  findProductsByTitle,
  findStoresByName,
  getCategoryCountByName,
  getFproductCountByTitle,
  getProductCountByTitle,
  getStoreCountByName,
  insertRecentProductSearched,
  insertRecentStoreSearched,
} from "../models/searchModel.js";
import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";

export const searchStores = async (req, res, next) => {
  try {
    const { query } = req.query;

    if (!query || query.trim() === "") {
      return res.status(400).json({
        status: 400,
        message: "Search query is required",
      });
    }

    const defaultLimit = parseInt(process.env.PAGINATION_LIMIT) || 20;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || defaultLimit;
    const offset = (page - 1) * limit;

    if (page < 1 || limit < 1 || limit > defaultLimit) {
      return res.status(400).json({
        status: 400,
        message: `Invalid pagination parameters. Page must be >= 1, limit must be between 1-${defaultLimit}`,
      });
    }

    // Get paginated stores and total count
    const [stores, totalCount] = await Promise.all([
      findStoresByName(query, limit, offset),
      getStoreCountByName(query),
    ]);

    if (!stores) throw new AppError("Stores not found", 404);

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCount / limit);
    const hasNextPage = page < totalPages;
    const hasPrevPage = page > 1;

    // Build base URL for pagination links
    const protocol = req.headers["x-forwarded-proto"] || req.protocol;
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const baseUrl = `${protocol}://${host}${req.baseUrl}${req.path}`;

    // Preserve existing query parameters
    const queryParams = new URLSearchParams(req.query);

    // Create next and prev URLs or null if not available
    let nextUrl = null;
    let prevUrl = null;

    if (hasNextPage) {
      const nextQueryParams = new URLSearchParams(queryParams);
      nextQueryParams.set("page", page + 1);
      nextUrl = `${baseUrl}?${nextQueryParams.toString()}`;
    }

    if (hasPrevPage) {
      const prevQueryParams = new URLSearchParams(queryParams);
      prevQueryParams.set("page", page - 1);
      prevUrl = `${baseUrl}?${prevQueryParams.toString()}`;
    }

    const userId = req.user.user_id;

    // Save search history - use the search term
    if (query && userId) {
      try {
        await insertRecentStoreSearched(userId, query);
      } catch (err) {
        logger.warn("Failed to save search history:", {
          error: err.message,
          userId,
          query,
          type: "store",
        });
      }
    }

    res.json({
      status: 200,
      next: nextUrl,
      prev: prevUrl,
      count: totalCount,
      stores: stores,
    });
  } catch (err) {
    next(err);
  }
};

export const searchProducts = async (req, res, next) => {
  try {
    const { query } = req.query;

    if (!query || query.trim() === "") {
      return res.status(400).json({
        status: 400,
        message: "Search query is required",
      });
    }

    // Parse pagination parameters
    const defaultLimit = parseInt(process.env.PAGINATION_LIMIT) || 20;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || defaultLimit;
    const offset = (page - 1) * limit;

    // Validate pagination parameters
    if (page < 1 || limit < 1 || limit > defaultLimit) {
      return res.status(400).json({
        status: 400,
        message: `Invalid pagination parameters. Page must be >= 1, limit must be between 1-${defaultLimit}`,
      });
    }

    // Get paginated products and total count
    const [products, totalCount] = await Promise.all([
      findProductsByTitle(query, limit, offset),
      getProductCountByTitle(query),
    ]);

    if (!products) throw new AppError("Products not found", 404);

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCount / limit);
    const hasNextPage = page < totalPages;
    const hasPrevPage = page > 1;

    // Build base URL for pagination links
    const protocol = req.headers["x-forwarded-proto"] || req.protocol;
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const baseUrl = `${protocol}://${host}${req.baseUrl}${req.path}`;

    // Preserve existing query parameters
    const queryParams = new URLSearchParams(req.query);

    // Create next and prev URLs or null if not available
    let nextUrl = null;
    let prevUrl = null;

    if (hasNextPage) {
      const nextQueryParams = new URLSearchParams(queryParams);
      nextQueryParams.set("page", page + 1);
      nextUrl = `${baseUrl}?${nextQueryParams.toString()}`;
    }

    if (hasPrevPage) {
      const prevQueryParams = new URLSearchParams(queryParams);
      prevQueryParams.set("page", page - 1);
      prevUrl = `${baseUrl}?${prevQueryParams.toString()}`;
    }

    const userId = req.user.user_id;

    // Save search history - use the search term
    if (query && userId) {
      try {
        await insertRecentProductSearched(userId, query);
      } catch (err) {
        logger.warn("Failed to save search history:", {
          error: err.message,
          userId,
          query,
          type: "product",
        });
      }
    }
    res.json({
      status: 200,
      next: nextUrl,
      prev: prevUrl,
      count: totalCount,
      products: products,
    });
  } catch (err) {
    next(err);
  }
};

// ✅ --- ADDED: Controller function for categories ---
export const searchCategories = async (req, res, next) => {
  try {
    const { query } = req.query;

    if (!query || query.trim() === "") {
      return res
        .status(400)
        .json({ status: 400, message: "Search query is required" });
    }

    const defaultLimit = parseInt(process.env.PAGINATION_LIMIT) || 20;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || defaultLimit;
    const offset = (page - 1) * limit;

    if (page < 1 || limit < 1 || limit > defaultLimit) {
      return res
        .status(400)
        .json({
          status: 400,
          message: `Invalid pagination parameters. Page must be >= 1, limit must be between 1-${defaultLimit}`,
        });
    }

    const [categories, totalCount] = await Promise.all([
      findCategoriesByName(query, limit, offset),
      getCategoryCountByName(query),
    ]);

    if (!categories) throw new AppError("Categories not found", 404);

    res.json({
      status: 200,
      count: totalCount,
      categories: categories,
    });
  } catch (err) {
    next(err);
  }
};

// ✅ --- ADDED: Controller function for fproducts ---
export const searchFproducts = async (req, res, next) => {
  try {
    const { query } = req.query;

    if (!query || query.trim() === "") {
      return res
        .status(400)
        .json({ status: 400, message: "Search query is required" });
    }

    const defaultLimit = parseInt(process.env.PAGINATION_LIMIT) || 20;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || defaultLimit;
    const offset = (page - 1) * limit;

    if (page < 1 || limit < 1 || limit > defaultLimit) {
      return res
        .status(400)
        .json({
          status: 400,
          message: `Invalid pagination parameters. Page must be >= 1, limit must be between 1-${defaultLimit}`,
        });
    }

    const [fproducts, totalCount] = await Promise.all([
      findFproductsByTitle(query, limit, offset),
      getFproductCountByTitle(query),
    ]);

    if (!fproducts) throw new AppError("FProducts not found", 404);

    res.json({
      status: 200,
      count: totalCount,
      fproducts: fproducts,
    });
  } catch (err) {
    next(err);
  }
};

export const getRecentSearchedProducts = async (req, res, next) => {
  try {
    const userId = req.user.user_id;

    const recentSearchedProducts = await fetchRecentSearchedProducts(userId);
    if (!recentSearchedProducts)
      throw new AppError("recentSearchedProducts not found", 404);
    res.json({
      statusCode: 200,
      statusMessage: "OK",
      data: recentSearchedProducts,
    });
  } catch (err) {
    next(err);
  }
};

export const getRecentSearchedStores = async (req, res, next) => {
  try {
    const userId = req.user.user_id;

    const recentSearchedStores = await fetchRecentSearchedStores(userId);
    if (!recentSearchedStores)
      throw new AppError("recentSearchedStores not found", 404);
    res.json({
      statusCode: 200,
      statusMessage: "OK",
      data: recentSearchedStores,
    });
  } catch (err) {
    next(err);
  }
};

export const deleteRecentSearchedStore = async (req, res, next) => {
  try {
    const userId = req.user.user_id;
    const { storeName } = req.params;

    if (!storeName) {
      return res.status(400).json({
        statusCode: 400,
        statusMessage: "Bad Request",
        message: "Store name is required",
      });
    }

    const deleted = await deleteFromRecentSearchedStores(userId, storeName);

    if (!deleted) {
      return res.status(404).json({
        statusCode: 404,
        statusMessage: "Not Found",
        message: "Recent search not found or already deleted",
      });
    }

    res.json({
      statusCode: 200,
      statusMessage: "OK",
      message: "Recent store search deleted successfully",
    });
  } catch (err) {
    next(err);
  }
};

export const deleteRecentSearchedProduct = async (req, res, next) => {
  try {
    const userId = req.user.user_id;
    const { productTitle } = req.params;

    if (!productTitle) {
      return res.status(400).json({
        statusCode: 400,
        statusMessage: "Bad Request",
        message: "Product title is required",
      });
    }

    const deleted = await deleteFromRecentSearchedProducts(
      userId,
      productTitle
    );

    if (!deleted) {
      return res.status(404).json({
        statusCode: 404,
        statusMessage: "Not Found",
        message: "Recent search not found or already deleted",
      });
    }

    res.json({
      statusCode: 200,
      statusMessage: "OK",
      message: "Recent product search deleted successfully",
    });
  } catch (err) {
    next(err);
  }
};