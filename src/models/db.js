import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

export const pool = mysql.createPool({
  // Database connection parameters
  host: process.env.DB_HOST,  // Database server (localhost or AWS RDS endpoint)
  user: process.env.DB_USER,  // Database username (admin)
  password: process.env.DB_PASS,  // Database password
  database: process.env.DB_NAME,  // Target database name (userdb)
  
  // Connection pool configuration
  waitForConnections: true, // Queue requests when all connections are busy
  connectionLimit: 4,   // Max concurrent connections
  
  // Timezone set
  timezone: 'Z'  // Use UTC timezone for consistency
});
