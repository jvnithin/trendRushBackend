import jwt from 'jsonwebtoken';
import { pool } from '../models/db.js';
import { touch } from '../services/sessionService.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

const isDev = process.env.NODE_ENV !== 'production';

/**
 * Auth-guard for protected routes.
 * • Verifies JWT signature & expiry
 * • Confirms session row is still active *and* matches the token
 * • Updates last_seen for analytics / idle-purge
 */
export const authMiddleware = async (req, _res, next) => {
  logger.debug('All request headers:', req.headers); // Log all headers for debugging
  const authHeader = req.headers['authorization'];
  logger.debug('Authorization header:', authHeader);

  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  logger.debug('Extracted JWT token:', token);

  if (!token) {
    logger.error('Missing token in Authorization header');
    return next(new AppError('Missing token', 401));
  }

  try {
    // 1) signature & expiry
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    logger.debug('Decoded JWT payload:', payload);

    // 2) row must be active *and* store the same JWT
    const [rows] = await pool.query(
      `SELECT is_active FROM user_sessions
        WHERE session_id=? AND jwt=? LIMIT 1`,
      [payload.session_id, token]
    );
    logger.debug('Session DB query result:', rows);
    if (!rows.length || !rows[0].is_active) {
      logger.error('Session not found or inactive for session_id:', payload.session_id);
      throw new Error('inactive');
    }

    // 3) mark activity
    await touch(payload.session_id);          // updates last_seen = NOW()

    // 4) expose identity downstream
    req.user       = { user_id: payload.user_id };
    req.session_id = payload.session_id;
    next();
  } catch (err) {
    logger.error('JWT verification or session check failed:', err);
    next(new AppError('Invalid or expired token', 401));
  }
};
