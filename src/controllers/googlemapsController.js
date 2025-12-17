import axios from "axios";

const cache = new Map();

const setCache = (key, value, ttl = 30_000) => {
  cache.set(key, { value, expiry: Date.now() + ttl });
};

const getCache = (key) => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    cache.delete(key);
    return null;
  }
  return entry.value;
};

export const reverseGeocoding = async (req, res, next) => {
  try {
    const { lat, lng } = req.body;
    if (!lat || !lng) {
      return res
        .status(400)
        .json({ message: "Latitude and Longitude are required" });
    }

    const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;
    if (!GOOGLE_API_KEY) {
      return res.status(500).json({ message: "Google API Key not configured" });
    }

    const url = "https://maps.googleapis.com/maps/api/geocode/json";

    const response = await axios.get(url, {
      params: {
        latlng: `${lat},${lng}`,
        key: process.env.GOOGLE_API_KEY,
      },
    });

    if (response.data.status !== "OK" || response.data.results.length === 0) {
      return res
        .status(404)
        .json({ message: "No address found for the given coordinates" });
    }

    const result = response.data.results[0];
    const addressComponents = result.address_components;

    const getComponent = (types) =>
      addressComponents.find((c) => types.every((t) => c.types.includes(t)))
        ?.long_name;

    const formattedAddress = {
      formattedAddress: result.formatted_address,
      addressLine1: getComponent(["street_number"])
        ? `${getComponent(["street_number"])} ${getComponent(["route"])}`
        : getComponent(["route"]),
      addressLine2: getComponent(["sublocality", "sublocality_level_1"]) || "",
      city: getComponent(["locality"]) || "",
      state: getComponent(["administrative_area_level_1"]) || "",
      country: getComponent(["country"]) || "",
      pincode: getComponent(["postal_code"]) || "",
    };

    return res.json(formattedAddress);
  } catch (error) {
    console.error("Reverse geocoding error:", error.message);
    next(error);
    return res
      .status(500)
      .json({ message: "Failed to reverse geocode", error: error.message });
  }
};

export const autocomplete = async (req, res) => {
  try {
    const { input, sessionToken, location, radius, components } = req.body;

    if (!input || input.trim().length < 1) {
      return res.json({ predictions: [] });
    }

    const cacheKey = `ac:${input}:${location?.lat || ""}:${location?.lng || ""}`;
    const cached = getCache(cacheKey);
    if (cached) return res.json({ predictions: cached });

    const url = "https://maps.googleapis.com/maps/api/place/autocomplete/json";
    const params = {
      input,
      key: process.env.GOOGLE_API_KEY,
      sessiontoken: sessionToken || undefined,
      types: "address",
    };

    if (
      location &&
      typeof location.lat === "number" &&
      typeof location.lng === "number"
    ) {
      params.location = `${location.lat},${location.lng}`;
      if (radius) params.radius = radius;
    }
    if (components) params.components = components;


    const { data } = await axios.get(url, { params, timeout: 8000 });

    if (data.status !== "OK" && data.status !== "ZERO_RESULTS") {
      console.error(
        "Google Places API Error:",
        data.status,
        data.error_message || ""
      );

      return res.status(400).json({
        message: "Google Places API error",
        status: data.status,
        error_message: data.error_message,
      });
    }

    const predictions = (data.predictions || []).map((p) => ({
      id: p.place_id,
      text: p.description,
      structured: p.structured_formatting || null,
    }));

    setCache(cacheKey, predictions, 30_000);
    return res.json({ predictions });
  } catch (err) {
    console.error("autocomplete error", err?.response?.data || err.message || err);
    return res.status(500).json({
      message: "Autocomplete failed",
      error: err.message || err,
    });
  }
};




export const placeDetails = async (req, res, next) => {
  try {
    const { placeId, sessionToken } = req.body;
    if (!placeId) return res.status(400).json({ message: "placeId required" });

    const cacheKey = `pd:${placeId}`;
    const cached = getCache(cacheKey);
    if (cached) return res.json(cached);

    const url = "https://maps.googleapis.com/maps/api/place/details/json";
    const params = {
      place_id: placeId,
      key: process.env.GOOGLE_API_KEY,
      fields: "geometry,address_component,formatted_address,name",
      sessiontoken: sessionToken || undefined,
    };

    const { data } = await axios.get(url, { params, timeout: 8000 });

    if (data.status !== "OK") {
      console.warn(
        "place details status",
        data.status,
        data.error_message || ""
      );
      return res.status(404).json({ message: "No details found" });
    }

    const result = data.result;
    const addressComponents = result.address_components || [];

    const getComp = (types) =>
      (
        addressComponents.find((c) =>
          types.every((t) => c.types.includes(t))
        ) || {}
      ).long_name || "";

    const details = {
      formattedAddress: result.formatted_address || "",
      addressLine1: getComp(["street_number"])
        ? `${getComp(["street_number"])} ${getComp(["route"])}`
        : getComp(["route"]) || "",
      addressLine2: getComp(["sublocality", "sublocality_level_1"]) || "",
      city:
        getComp(["locality"]) || getComp(["administrative_area_level_2"]) || "",
      state: getComp(["administrative_area_level_1"]) || "",
      country: getComp(["country"]) || "",
      pincode: getComp(["postal_code"]) || "",
      lat: result.geometry?.location?.lat,
      lng: result.geometry?.location?.lng,
    };

    setCache(cacheKey, details, 60 * 60 * 1000); 
    return res.json(details);
  } catch (err) {
    console.error("place-details error", err?.message || err);
    return res.status(500).json({ message: "Place details failed" });
  }
};

export const getApiKey = async (req, res, next) => {
  try {
    return res.json({ key: process.env.GOOGLE_API_KEY });
  } catch (err) {
    console.error("getApiKey error", err?.message || err);
    return res.status(500).json({ message: "Get API Key failed" });
  }
};