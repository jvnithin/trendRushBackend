import { pool } from "../models/db.js";

export const getAllBrands=async(req,res)=>{
    try {
        const [rows] = await pool.query("SELECT id,name,logo_url as logo FROM brands");
        res.json(rows);
      } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Database query failed" });
      }
}
export const getProductsByBrandId = async (req, res) => {
  const brandId = Number(req.params.brandId);

  const {
    sort,
    sizes,
    colors,
    priceRange,
    rating,
    page = 1,
    limit = 20,
  } = req.query;

  try {
    const whereClauses = [`p.brand_id = ?`];
    const values = [brandId];

    if (sizes) {
      const sizeArr = sizes.split(",").map((s) => s.trim());
      const sizeConditions = sizeArr.map(() => `JSON_CONTAINS(p.available_sizes, ?)`).join(" OR ");
      whereClauses.push(`(${sizeConditions})`);
      values.push(...sizeArr.map((s) => JSON.stringify(s)));
    }

    if (colors) {
      const colorArr = colors.split(",").map((c) => c.trim());
      whereClauses.push(`pc.name IN (${colorArr.map(() => "?").join(",")})`);
      values.push(...colorArr);
    }

    if (rating) {
      let minRating = 0;
      switch (rating) {
        case "5":
          minRating = 5;
          break;
        case "4 & above":
          minRating = 4;
          break;
        case "3 & above":
          minRating = 3;
          break;
        case "2 & above":
          minRating = 2;
          break;
        case "1 & above":
          minRating = 1;
          break;
        default:
          minRating = Number(rating) || 0;
      }
      if (minRating > 0) {
        whereClauses.push(`p.rating >= ?`);
        values.push(minRating);
      }
    }

    if (priceRange) {
      let min = 0;
      let max = 999999999;
      if (typeof priceRange === "string" && priceRange.includes("+")) {
        const num = Number(priceRange.replace("+", "")) || 0;
        min = num;
        max = 999999999;
      } else {
        const [minRaw, maxRaw] = String(priceRange).split("-");
        min = Number(minRaw) || 0;
        max = Number(maxRaw) || 999999999;
      }
      whereClauses.push(`p.price BETWEEN ? AND ?`);
      values.push(min, max);
    }

    let orderBy = "ORDER BY p.id DESC";
    switch (sort) {
      case "priceLowHigh":
      case "price_asc":
        orderBy = "ORDER BY p.price ASC";
        break;
      case "priceHighLow":
      case "price_desc":
        orderBy = "ORDER BY p.price DESC";
        break;
      case "rating":
        orderBy = "ORDER BY p.rating DESC";
        break;
      case "newest":
      case "new":
        orderBy = "ORDER BY p.id DESC";
        break;
      case "popularity":
        orderBy = "ORDER BY p.reviews_count DESC";
        break;
      case "relevance":
        orderBy = "ORDER BY p.id DESC";
        break;
    }

    const pageNum = Math.max(1, Number(page));
    const pageLimit = Math.max(1, Number(limit));
    const offset = (pageNum - 1) * pageLimit;

    const selectQuery = `
      SELECT 
        p.id,
        p.name,
        b.name AS brand,
        b.logo_url AS brandLogo,
        p.description,
        p.old_price AS originalPrice,
        p.price,
        p.discount,
        p.rating,
        p.reviews_count,
        p.available_sizes,
        c.id AS categoryId,
        c.name AS categoryName,
        GROUP_CONCAT(DISTINCT pi.image_url) AS images,
        GROUP_CONCAT(DISTINCT pc.name) AS colors,
        GROUP_CONCAT(DISTINCT pc.image_url) AS colorImages,
        ts.id AS storeId,
        ts.name AS storeName,
        ts.location AS storeLocation,
        ts.latitude AS storeLatitude,
        ts.longitude AS storeLongitude
      FROM fproducts p
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN product_images pi ON pi.product_id = p.id
      LEFT JOIN product_colors pc ON pc.product_id = p.id
      LEFT JOIN teststores ts ON p.store_id = ts.id
      WHERE ${whereClauses.join(" AND ")}
      GROUP BY p.id
      ${orderBy}
      LIMIT ? OFFSET ?
    `;

    const countQuery = `
      SELECT COUNT(DISTINCT p.id) AS total
      FROM fproducts p
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN product_colors pc ON pc.product_id = p.id
      WHERE ${whereClauses.join(" AND ")}
    `;

    const valuesForCount = [...values];
    const valuesForSelect = [...values, pageLimit, offset];

    const [productsRows] = await pool.query(selectQuery, valuesForSelect);
    const [countRows] = await pool.query(countQuery, valuesForCount);

    const formattedProducts = (productsRows || []).map((p) => ({
      id: p.id.toString(),
      name: p.name,
      brand: p.brand,
      brandLogo: p.brandLogo || null,
      description: p.description,
      image: p.images ? p.images.split(",")[0] : null,
      images: p.images ? p.images.split(",") : [],
      colors: p.colors ? p.colors.split(",") : [],
      colorImages: p.colorImages ? p.colorImages.split(",") : [],
      sizes: p.available_sizes,
      price: p.price != null ? p.price.toString() : null,
      originalPrice: p.originalPrice != null ? p.originalPrice.toString() : null,
      discount: p.discount != null ? p.discount.toString() : null,
      rating: p.rating != null ? p.rating.toString() : "0",
      reviewsCount: p.reviews_count != null ? p.reviews_count.toString() : "0",
      category: {
        id: p.categoryId != null ? p.categoryId.toString() : null,
        name: p.categoryName,
      },
      store: {
        id: p.storeId != null ? p.storeId.toString() : null,
        name: p.storeName || "Unknown Store",
        location: p.storeLocation || null,
        latitude: p.storeLatitude != null ? Number(p.storeLatitude) : null,
        longitude: p.storeLongitude != null ? Number(p.storeLongitude) : null,
      },
    }));

    res.json({
      page: pageNum,
      limit: pageLimit,
      total: countRows[0] ? Number(countRows[0].total) : formattedProducts.length,
      products: formattedProducts,
    });
  } catch (err) {
    console.error('Error fetching products by brand:', err);
    res.status(500).json({ error: "Database error", details: err.message });
  }
};
