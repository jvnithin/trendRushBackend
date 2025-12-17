import { pool } from "../models/db.js"; 
export const getAllProducts = async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT * FROM fproducts");
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database query failed" });
  }
};

export const getProductById = async (req, res) => {
  const productId = req.params.id;

  try {
    
    const [[product]] = await pool.query(
      `SELECT 
          p.id, 
          p.name, 
          p.description, 
          p.old_price, 
          p.discount, 
          p.price, 
          p.rating, 
          p.reviews_count,
          p.size_details, 
          p.available_sizes,
          p.store_id,
          b.id AS brand_id,
          b.name AS brand_name,
          b.logo_url AS brand_logo
       FROM fproducts p
       LEFT JOIN brands b ON p.brand_id = b.id
       WHERE p.id = ?`,
      [productId]
    );

    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }
    const [store] = await pool.query(
      `SELECT name, location FROM teststores WHERE id = ?`,
      [product.store_id]
    );

    const [colors] = await pool.query(
      `SELECT name, image_url AS image FROM product_colors WHERE product_id = ?`,
      [productId]
    );
    const [images] = await pool.query(
      `SELECT image_url FROM product_images WHERE product_id = ?`,
      [productId]
    );
    const [details] = await pool.query(
      `SELECT detail FROM product_details WHERE product_id = ?`,
      [productId]
    );

    const [reviews] = await pool.query(
      `SELECT id, user_name AS name, avatar_url AS avatar, rating, review_text AS text, review_date AS date
       FROM product_reviews
       WHERE product_id = ?`,
      [productId]
    );

    for (let review of reviews) {
      const [revImgs] = await pool.query(
        `SELECT image_url FROM review_images WHERE review_id = ?`,
        [review.id]
      );
      review.images = revImgs.map((img) => img.image_url);
    }

    const responseProduct = {
      id: product.id,
      brand: {
        id: product.brand_id,
        name: product.brand_name || "Unknown Brand",
        logo: product.brand_logo || null,
      },
      price: Number(product.price),
      oldPrice: Number(product.old_price),
      name: product.name,
      rating: Number(product.rating),
      reviews: Number(product.reviews_count || 0),
      discount: Number(product.discount || 0),
      sizeDetails: product.size_details || "",
      sizes: product.available_sizes || [],
      colors: (colors || []).filter(Boolean),
      store: {
        id: product.store_id,
        name: store[0]?.name || "Unknown Store",
        location: store[0]?.location || "",
      },
      images: (images || []).map((img) => img.image_url).filter(Boolean),
      description: product.description || "",
      details: details.map((d) => d.detail).filter(Boolean),
      reviewsData: reviews.map((r) => ({
        id: r.id,
        name: r.name,
        date: r.date,
        rating: Number(r.rating),
        avatar: r.avatar,
        text: r.text,
        images: r.images,
      })),
    };

    res.json(responseProduct);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database error", details: err.message });
  }
};


export const getProductsById = async (req, res) => {
  const categoryId = Number(req.params.id);

  const {
    sort,
    brands,
    sizes,
    colors,
    priceRange,
    rating,
    page = 1,
    limit = 20,
  } = req.query;

  try {
    const whereClauses = [`p.category_id IN (SELECT id FROM all_cats)`];
    const values = [categoryId];

    if (brands) {
      const brandArr = brands.split(",").map((b) => b.trim());
      whereClauses.push(`b.name IN (${brandArr.map(() => "?").join(",")})`);
      values.push(...brandArr);
    }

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
      if (priceRange.includes("+")) {
        const num = Number(priceRange.replace("+", "")) || 0;
        min = num;
        max = 999999999;
      } else {
        const [minRaw, maxRaw] = priceRange.split("-");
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

    const baseCTE = `
      WITH RECURSIVE
      target_desc AS (
        SELECT id FROM categories WHERE id = ?
        UNION ALL
        SELECT c.id FROM categories c JOIN target_desc td ON c.parent_id = td.id
      ),
      mapped_sources AS (
        SELECT source_category_id AS id FROM category_mappings
        WHERE target_category_id IN (SELECT id FROM target_desc)
      ),
      source_desc AS (
        SELECT id FROM categories WHERE id IN (SELECT id FROM mapped_sources)
        UNION ALL
        SELECT c.id FROM categories c JOIN source_desc sd ON c.parent_id = sd.id
      ),
      all_cats AS (
        SELECT id FROM target_desc
        UNION
        SELECT id FROM source_desc
      )
    `;

    const selectQuery = `
      ${baseCTE}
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
      JOIN categories c ON p.category_id = c.id
      LEFT JOIN product_images pi ON pi.product_id = p.id
      LEFT JOIN product_colors pc ON pc.product_id = p.id
      LEFT JOIN teststores ts ON p.store_id = ts.id
      WHERE ${whereClauses.join(" AND ")}
      GROUP BY p.id
      ${orderBy}
      LIMIT ? OFFSET ?
    `;

    const countQuery = `
      ${baseCTE}
      SELECT COUNT(DISTINCT p.id) AS total
      FROM fproducts p
      LEFT JOIN brands b ON p.brand_id = b.id
      JOIN categories c ON p.category_id = c.id
      LEFT JOIN product_colors pc ON pc.product_id = p.id
      WHERE ${whereClauses.join(" AND ")}
    `;

    const valuesForCount = [...values];
    const valuesForSelect = [...values, pageLimit, offset];

    const [productsRows] = await pool.query(selectQuery, valuesForSelect);
    const [countRows] = await pool.query(countQuery, valuesForCount);

    const formattedProducts = productsRows.map((p) => ({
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
    console.error(err);
    res.status(500).json({ error: "Database error", details: err.message });
  }
};
