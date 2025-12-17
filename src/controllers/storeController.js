import { pool } from '../models/db.js';
const parseNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
export const getAllStores=async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM teststores');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database query failed' });
  }
}
export const getOnTheWayStores = async (req, res, next) => {
  try {
    const { storeId, radius = 500 } = req.query; 
    
    if (!storeId) {
      return res.status(400).json({ error: 'Store ID is required' });
    }
    const [currentStore] = await pool.query(
      `SELECT latitude, longitude, name 
       FROM teststores 
       WHERE id = ?`,
      [storeId]
    );
    
    if (currentStore.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    
    const { latitude: currentLat, longitude: currentLng } = currentStore[0];
    
    const [nearbyStores] = await pool.query(
      `SELECT id, name,location, latitude, longitude,
              (6371000 * acos(cos(radians(?)) * cos(radians(latitude)) * 
               cos(radians(longitude) - radians(?)) + sin(radians(?)) * 
               sin(radians(latitude)))) AS distance
       FROM teststores 
       WHERE id != ?
       HAVING distance <= ?
       ORDER BY distance ASC
       LIMIT 10`,
      [currentLat, currentLng, currentLat, storeId, radius]
    );
    
    res.json({
      currentStore: currentStore[0],
      nearbyStores: nearbyStores,
      radius: radius
    });
  } catch (err) {
    console.error("Error fetching nearby stores:", err);
    next(err);
  }
};
export const getNearbyStores = async (req, res, next) => {
  try {
    const { latitude, longitude, radius = 1000 } = req.query; 

    if (!latitude || !longitude) {
      return res.status(400).json({ error: 'Latitude and longitude are required' });
    }

    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    const rad = parseFloat(radius);
    if (isNaN(lat) || isNaN(lng) || isNaN(rad)) {
      return res.status(400).json({ error: 'Invalid latitude, longitude, or radius format' });
    }

    const [nearbyStores] = await pool.query(
      `SELECT id, name,offer,logo, location, latitude, longitude,
              (6371000 * acos(
                cos(radians(?)) * cos(radians(latitude)) * 
                cos(radians(longitude) - radians(?)) + 
                sin(radians(?)) * sin(radians(latitude))
              )) AS distance
       FROM teststores
       HAVING distance <= ?
       ORDER BY distance ASC
       LIMIT 50`,
      [lat, lng, lat, rad]
    );
    res.json({
      center: { latitude: lat, longitude: lng },
      radius: rad,
      nearbyStores,
    });

  } catch (err) {
    console.error("Error fetching nearby stores:", err);
    next(err);
  }
};

export const getStoreDetails=async(req,res)=>{
  try {
    const { id } = req.params;
    const [rows] = await pool.query('SELECT id,name,latitude,longitude,logo,location FROM teststores WHERE id = ?', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Database query failed' });
  }
}

export const getStoreProducts = async (req, res) => {
  try {
    const storeId = req.params.storeId;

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

    const whereClauses = [`p.store_id = ?`];
    const values = [storeId];

    if (brands) {
      const brandArr = brands.split(',').map(b => b.trim());
      whereClauses.push(`b.name IN (${brandArr.map(() => '?').join(',')})`);
      values.push(...brandArr);
    }

    if (sizes) {
      const sizeArr = sizes.split(',').map(s => s.trim());
      const sizeConditions = sizeArr
        .map(() => `JSON_CONTAINS(p.available_sizes, ?)`)
        .join(' OR ');
      whereClauses.push(`(${sizeConditions})`);
      values.push(...sizeArr.map(s => JSON.stringify(s)));
    }

    if (colors) {
      const colorArr = colors.split(',').map(c => c.trim());
      whereClauses.push(`pc.name IN (${colorArr.map(() => '?').join(',')})`);
      values.push(...colorArr);
    }

    if (rating) {
      let minRating = 0;
      switch (rating) {
        case '5':
          minRating = 5;
          break;
        case '4 & above':
          minRating = 4;
          break;
        case '3 & above':
          minRating = 3;
          break;
        case '2 & above':
          minRating = 2;
          break;
        case '1 & above':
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
      if (priceRange.includes('+')) {
        const num = Number(priceRange.replace('+', '')) || 0;
        min = num;
        max = 999999999;
      } else {
        const [minRaw, maxRaw] = priceRange.split('-');
        min = Number(minRaw) || 0;
        max = Number(maxRaw) || 999999999;
      }
      whereClauses.push(`p.price BETWEEN ? AND ?`);
      values.push(min, max);
    }

    let orderBy = 'ORDER BY p.id DESC';
    switch (sort) {
      case 'priceLowHigh':
      case 'price_asc':
        orderBy = 'ORDER BY p.price ASC';
        break;
      case 'priceHighLow':
      case 'price_desc':
        orderBy = 'ORDER BY p.price DESC';
        break;
      case 'rating':
        orderBy = 'ORDER BY p.rating DESC';
        break;
      case 'newest':
      case 'new':
        orderBy = 'ORDER BY p.id DESC';
        break;
      case 'popularity':
        orderBy = 'ORDER BY p.reviews_count DESC';
        break;
      case 'relevance':
        orderBy = 'ORDER BY p.id DESC';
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
      WHERE ${whereClauses.join(' AND ')}
      GROUP BY p.id
      ${orderBy}
      LIMIT ? OFFSET ?
    `;

    const countQuery = `
      SELECT COUNT(DISTINCT p.id) AS total
      FROM fproducts p
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN product_colors pc ON pc.product_id = p.id
      WHERE ${whereClauses.join(' AND ')}
    `;

    const valuesForCount = [...values];
    const valuesForSelect = [...values, pageLimit, offset];

    const [productsRows] = await pool.query(selectQuery, valuesForSelect);
    const [countRows] = await pool.query(countQuery, valuesForCount);

    const formattedProducts = productsRows.map(p => ({
      id: p.id.toString(),
      name: p.name,
      brand: p.brand,
      brandLogo: p.brandLogo || null,
      description: p.description,
      image: p.images ? p.images.split(',')[0] : null,
      images: p.images ? p.images.split(',') : [],
      colors: p.colors ? p.colors.split(',') : [],
      colorImages: p.colorImages ? p.colorImages.split(',') : [],
      sizes: p.available_sizes,
      price: p.price != null ? p.price.toString() : null,
      originalPrice: p.originalPrice != null ? p.originalPrice.toString() : null,
      discount: p.discount != null ? p.discount.toString() : null,
      rating: p.rating != null ? p.rating.toString() : '0',
      reviewsCount: p.reviews_count != null ? p.reviews_count.toString() : '0',
      category: {
        id: p.categoryId != null ? p.categoryId.toString() : null,
        name: p.categoryName,
      },
    }));

    res.json({
      page: pageNum,
      limit: pageLimit,
      total: countRows[0] ? Number(countRows[0].total) : formattedProducts.length,
      products: formattedProducts,
    });
  } catch (err) {
    console.error('Error fetching store products:', err);
    res.status(500).json({ error: 'Database query failed', details: err.message });
  }
};
export const getRecommendedStores=async (req, res) => {
  try {
    const lat = parseNum(req.query.lat);
    const lng = parseNum(req.query.lng);
    if (lat === null || lng === null) {
      return res.status(400).json({ error: 'lat and lng are required and must be numeric' });
    }

    let radiusKm = parseNum(req.query.radius) ?? 50;
    if (!Number.isFinite(radiusKm) || radiusKm <= 0) radiusKm = 50;
    radiusKm = Math.min(Math.max(radiusKm, 1), 200); // clamp 1..200

    let limit = parseInt(String(req.query.limit ?? '30'), 10);
    if (!Number.isFinite(limit) || limit <= 0) limit = 30;
    limit = Math.max(1, Math.min(limit, 200));

    const sql = `
      SELECT
        id,
        name,
        logo,
        location,
        latitude,
        longitude,
        status,
        offer,
        rating,
        (6371 * ACOS(
            COS(RADIANS(?)) * COS(RADIANS(latitude)) * COS(RADIANS(longitude) - RADIANS(?))
            + SIN(RADIANS(?)) * SIN(RADIANS(latitude))
         )) AS distance_km
      FROM teststores
      HAVING distance_km <= ?
      ORDER BY
        /* sort by numeric rating high->low; treat empty as 0 */
        CAST(NULLIF(TRIM(rating), '') AS DECIMAL(4,2)) DESC,
        distance_km ASC
      LIMIT ?
    `;

    const params = [lat, lng, lat, radiusKm, limit];

    

    const [rows] = await pool.query(sql, params);

    const data = (rows || []).map((r) => ({
      id: r.id,
      name: r.name,
      logo: r.logo,
      location: r.location,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      status: r.status,
      offer: r.offer,
      rating: r.rating,
      distance_km: Number(Number(r.distance_km ?? 0).toFixed(3)),
    }));
    return res.json({ data });
  } catch (err) {
    console.error('stores.recommended error', err && err.message ? err.message : err);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

export const getSimilarStores = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { lat: bodyLat, lng: bodyLng, name: bodyName, radius: bodyRadius } = req.body || {};
    const radiusQuery = req.query.radius;
    const limitQuery = req.query.limit;
    const radius = parseFloat(bodyRadius ?? radiusQuery ?? 1000); // meters, default 1000
    const limit = Math.max(1, Math.min(200, parseInt(limitQuery ?? '50'))); // clamp limit [1,200]

    const [rows] = await pool.query('SELECT id, name, latitude, longitude FROM teststores WHERE id = ?', [id]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'Store not found' });
    }
    const storeRow = rows[0];

    const lat = (bodyLat !== undefined && bodyLat !== null) ? parseFloat(bodyLat) : parseFloat(storeRow.latitude);
    const lng = (bodyLng !== undefined && bodyLng !== null) ? parseFloat(bodyLng) : parseFloat(storeRow.longitude);
    const nameToMatch = (bodyName && String(bodyName).trim()) ? String(bodyName).trim() : String(storeRow.name || '').trim();

    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({ error: 'Latitude and longitude are required (either in body or stored on the store record) and must be numeric.' });
    }
    if (!nameToMatch) {
      return res.status(400).json({ error: 'Store name is required (either in body or stored on the store record).' });
    }
    if (isNaN(radius) || radius <= 0) {
      return res.status(400).json({ error: 'Invalid radius' });
    }

    const sql = `
      SELECT
        id,
        name,
        offer,
        logo,
        location,
        latitude,
        longitude,
        (6371000 * acos(
          cos(radians(?)) * cos(radians(latitude)) *
          cos(radians(longitude) - radians(?)) +
          sin(radians(?)) * sin(radians(latitude))
        )) AS distance
      FROM teststores
      WHERE LOWER(name) = LOWER(?)
        AND id != ?
      HAVING distance <= ?
      ORDER BY distance ASC
      LIMIT ?
    `;

    const params = [lat, lng, lat, nameToMatch, id, radius, limit];

    const [similarRows] = await pool.query(sql, params);
    const similarStores = (similarRows || []).map(r => ({
      id: r.id,
      name: r.name,
      offer: r.offer,
      logo: r.logo,
      location: r.location,
      latitude: r.latitude != null ? Number(r.latitude) : null,
      longitude: r.longitude != null ? Number(r.longitude) : null,
      distance: typeof r.distance === 'number' ? Math.round(r.distance) : Number(r.distance),
    }));

    return res.json({
      center: { latitude: lat, longitude: lng },
      radius,
      nameMatched: nameToMatch,
      similarStores,
    });
  } catch (err) {
    console.error('Error in getSimilarStores:', err);
    return next(err);
  }
};
