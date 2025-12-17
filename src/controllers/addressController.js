import * as model from "../models/addressModel.js";
import { geocode } from "../services/geoService.js";
import { buildResponse, isValidAddress } from "../utils/validators.js";

/* POST  /address */
export const createAddress = async (req, res, next) => {
  try {
    const errs = isValidAddress(req.body);
    if (errs.length)
      return res
        .status(400)
        .json(buildResponse(400, "Validation failed", { errors: errs }));
    let geo = {};
    if (req.body.fromCurrentLocation) {
      geo = { lat: req.body.lat, lng: req.body.lng };
    } else {
      geo = await geocode(
        `${req.body.addressLine1}, ${req.body.addressLine2 ?? ""}, ${req.body.city}, ${
          req.body.state ?? ""
        }, ${req.body.country ?? ""}, ${req.body.pincode}`
      );
    }
    await model.insertAddress(req.user.user_id, { ...req.body, ...geo });
    res.status(201).json(buildResponse(201, "Address created successfully"));
  } catch (e) {
    next(e);
  }
};

/* GET /address */
export const listAddresses = async (req, res, next) => {
  try {
    // Parse pagination parameters
    const defaultLimit = parseInt(process.env.PAGINATION_LIMIT) || 20;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || defaultLimit;
    const offset = (page - 1) * limit;

    // Validate pagination parameters
    if (page < 1 || limit < 1 || limit > defaultLimit) {
      return res
        .status(400)
        .json(
          buildResponse(
            400,
            `Invalid pagination parameters. Page must be >= 1, limit must be between 1-${defaultLimit}`
          )
        );
    }

    // Get paginated addresses and total count
    const [addresses, totalCount] = await Promise.all([
      model.listAddressesPaginated(req.user.user_id, limit, offset),
      model.getAddressCount(req.user.user_id),
    ]);

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCount / limit);
    const hasNextPage = page < totalPages;
    const hasPrevPage = page > 1;

    // Build base URL for pagination links
    const protocol = req.headers["x-forwarded-proto"] || req.protocol;
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const baseUrl = `${protocol}://${host}${req.baseUrl}${req.path}`;

    // Create next and prev URLs or null if not available
    const nextUrl = hasNextPage
      ? `${baseUrl}?page=${page + 1}&limit=${limit}`
      : null;
    const prevUrl = hasPrevPage
      ? `${baseUrl}?page=${page - 1}&limit=${limit}`
      : null;

    res.json({
      status: 200,
      next: nextUrl,
      prev: prevUrl,
      count: totalCount,
      address: addresses,
    });
  } catch (e) {
    next(e);
  }
};

/* PATCH / PUT /address/:id */
export const updateAddress = async (req, res, next) => {
  try {
    if (req.method === "PUT") {
      const errs = isValidAddress(req.body);
      if (errs.length)
        return res
          .status(400)
          .json(buildResponse(400, "Validation failed", { errors: errs }));
    }
    // re-geocode only if key fields changed

    let geo = {};
    if (req.body.addressLine1 || req.body.city || req.body.pincode)
      geo = await geocode(
        `${req.body.addressLine1 ?? ""} ${req.body.addressLine2 ?? ""} ${
          req.body.city ?? ""
        } ${req.body.pincode ?? ""}`
      );

    const ok = await model.updateAddress(req.user.user_id, req.params.id, {
      ...req.body,
      ...geo,
    });

    if (!ok)
      return res.status(404).json(buildResponse(404, "Address not found"));

    res.json(buildResponse(200, "Address updated successfully"));
  } catch (e) {
    next(e);
  }
};

/* DELETE /address/:id */
export const removeAddress = async (req, res, next) => {
  try {
    await model.deleteAddress(req.user.user_id, req.params.id);
    res.status(204).end();
  } catch (e) {
    next(e);
  }
};
