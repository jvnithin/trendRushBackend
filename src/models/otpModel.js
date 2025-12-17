import { v4 as uuid } from 'uuid';
import bcrypt         from 'bcryptjs';
import { pool }       from './db.js';

const WINDOW=30*60; // Rate limiting window: 30 minutes
const MAX=3; // Maximum OTP attempts per window

export const upsertOtp = async ({ email, phone, channel, code, ttl }) => {
  // Delete all previous OTPs for this email/phone and channel
  await pool.query(
    `DELETE FROM otps WHERE (email=? OR phone=?) AND channel=?`,
    [email, phone, channel]
  );
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  // Check for existing OTP within the current rate limiting window
  const [r]=await pool.query(
    `SELECT otp_id,attempts,window_end
       FROM otps WHERE (email=? OR phone=?) AND channel=? LIMIT 1`,
    [email,phone,channel]
  );

  // Case 1: No existing OTP or rate limiting window has expired
  if(!r.length||now>r[0].window_end){
    // Create new OTP with fresh rate limiting window
    await pool.query(
      `REPLACE INTO otps
         (otp_id,email,phone,channel,code_hash,attempts,window_end,expires_at)
       VALUES (?,?,?,?,?,1,
               DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND),
               DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))`,
      [uuid(),email,phone,channel,await bcrypt.hash(code,10),WINDOW,ttl]
    );
    return {ok:true,remaining:MAX-1};
  }

  // Case 2: Rate limit exceeded - block further attempts
  if(r[0].attempts>=MAX){
    const windowEnd = new Date(r[0].window_end + 'Z');
    const retryAfter = Math.max(0, Math.floor((windowEnd - new Date()) / 1000));
    return {ok:false,retryAfter};
  }

  // Case 3: Within rate limit - update existing OTP and increment attempts
  await pool.query(
    `UPDATE otps SET attempts=attempts+1,
                     code_hash=?,
                     expires_at=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND)
      WHERE otp_id=?`,
    [await bcrypt.hash(code,10),ttl,r[0].otp_id]
  );
  return {ok:true,remaining:MAX-(r[0].attempts+1)};
};

// Retrieve stored OTP for validation.
export const fetchOtp = async ({ email, phone, channel }) => {
  const [r] = await pool.query(
    `SELECT otp_id,code_hash,
            DATE_FORMAT(expires_at, '%Y-%m-%dT%H:%i:%sZ') as expires_at
       FROM otps WHERE (email=? OR phone=?) AND channel=? LIMIT 1`,
    [email,phone,channel]
  );
  return r[0]||null;
};

// Delete OTP after successful verification
export const deleteOtp = otp_id =>
  pool.query('DELETE FROM otps WHERE otp_id=?',[otp_id]);
