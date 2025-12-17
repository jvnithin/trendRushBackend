import { pool } from "./db.js";

/* ───── INSERT ───────────────────────────────────── */
export const insertAddress = (user_id, a) =>{
  pool.query(
    `INSERT INTO addresses
       (address_id,user_id,label,address_line1,address_line2,
        pincode,city,state,country,lat,lng,is_default,landmark,name,phone)
     VALUES (UUID(),?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, 
    [
      user_id,
      a.label,
      a.addressLine1,
      a.addressLine2,
      a.pincode,
      a.city,
      a.state,
      a.country,
      a.lat,
      a.lng,
      a.is_default ? 1 : 0,
      a.landmark || null, // make landmark optional
      a.name,
      a.phone,
    ]
  );}

/* ───── LIST ─────────────────────────────────────── */
export const listAddresses = (user_id) =>
  pool
    .query(
      `SELECT address_id  AS id,
              label,
              address_line1 AS addressLine1,
              address_line2 AS addressLine2,
              pincode,
              city, state, country,
              lat, lng,
              is_default    AS isDefault,
              created_at,   updated_at,landmark
         FROM addresses
        WHERE user_id=? AND is_active=1
     ORDER BY is_default DESC, created_at`,
      [user_id]
    )
    .then(([rows]) => rows);

/* ───── LIST WITH PAGINATION ─────────────────────── */
export const listAddressesPaginated = (user_id, limit, offset) =>
  pool
    .query(
      `SELECT address_id  AS id,
              name,
              phone,
              label,
              address_line1 AS addressLine1,
              address_line2 AS addressLine2,
              pincode,
              city, state, country,
              lat, lng,
              
              created_at,   updated_at,landmark
         FROM addresses
        WHERE user_id=? AND is_active=1
     ORDER BY is_default DESC, created_at
        LIMIT ? OFFSET ?`,
      [user_id, limit, offset]
    )
    .then(([rows]) => rows);

/* ───── COUNT ADDRESSES ─────────────────────────── */
export const getAddressCount = (user_id) =>
  pool
    .query(
      `SELECT COUNT(*) as count
         FROM addresses
        WHERE user_id=? AND is_active=1`,
      [user_id]
    )
    .then(([rows]) => rows[0].count);

/* ───── UPDATE (PATCH / PUT) ─────────────────────── */
export const updateAddress = async (user_id, id, fields) => {
  const map = {
    name: "name",
    phone: "phone",
    label: "label",
    addressLine1: "address_line1",
    addressLine2: "address_line2",
    pincode: "pincode",
    city: "city",
    state: "state",
    country: "country",
    lat: "lat",
    lng: "lng",
    landmark: "landmark",
    isDefault:"is_default",
  };
  if (fields.isDefault === 1) {
    // reset all other addresses of the user to non-default
    await pool.query(
      `UPDATE addresses SET is_default=0 WHERE user_id=? AND is_active=1`,
      [user_id]
    );
  }
  const sets = [];
  const vals = [];
  for (const k in fields)
    if (map[k] !== undefined) {
      sets.push(`${map[k]}=?`);
      vals.push(fields[k]);
    }
  if (!sets.length) return 0;
  vals.push(user_id, id);
  const [res] = await pool.query(
    `UPDATE addresses SET ${sets.join(", ")}
       WHERE user_id=? AND address_id=? AND is_active=1`,
    vals
  );
  return res.affectedRows;
};

/* ───── SOFT-DELETE ──────────────────────────────── */
export const deleteAddress = (user_id, id) =>
  pool.query(
    `UPDATE addresses
        SET is_active=0
      WHERE user_id=? AND address_id=?`,
    [user_id, id]
  );
