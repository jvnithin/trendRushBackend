import dotenv from 'dotenv';  
import { pool } from './src/models/db.js';   // <— add this
import app from './src/app.js';
import { logger } from './src/utils/logger.js';

// Global error handlers
process.on('uncaughtException', console.error); // catch any uncaught exceptions
process.on('unhandledRejection', console.error); // catch any unhandled promise rejections

// Load environment variables from .env file
dotenv.config();

try {
  // Simple ping query to test database connection
  await pool.query('SELECT 1');
  logger.info('✅ Database ping OK');
} catch (err) {
  logger.error('❌  Database connection failed', { err });
  process.exit(1);                   // quit with a clear reason
}

// 2️⃣  Only start HTTP server if DB is fine
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  logger.info(`🚀 TrendRush API server running on http://localhost:${PORT}`);
  logger.info(`📊 Environment: ${process.env.APP_ENV || 'development'}`);
  logger.info(`🗄️  Database: ${process.env.DB_NAME} on ${process.env.DB_HOST}`);
});
