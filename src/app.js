import express from 'express';
import dotenv  from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
// Import middlewares
import { errorHandler } from './middlewares/errorHandler.js'; // Global error handler
import { logger } from './utils/logger.js';  // Logging utility

// Import route handlers
import authRoutes   from './routes/authRoutes.js'; // Authentication & OTP routes
import userRoutes   from './routes/userRoutes.js'; // User profile routes
import addressRoutes from './routes/addressRoutes.js'; // Address CRUD routes
import searchRoutes from './routes/searchRoutes.js'; // Product/store search routes
import storesRoutes from './routes/storesRoute.js'; // Store CRUD routes
import productRoutes from './routes/productRoutes.js'; // Product CRUD routes
import categoryRoutes from './routes/categoryRoutes.js'; // Category CRUD routes
import cartRoutes from './routes/cartRoutes.js'; // Cart routes
import wishlistRoutes from './routes/wishlistRoutes.js'
import orderRoutes from './routes/orderRoutes.js'
import googlemapRoutes from './routes/googlemapsRoutes.js'
import bookmarkedStoresRoutes from './routes/bookmarkedStoresRoutes.js'
import brandsRoutes from './routes/brandsRoutes.js'
import invoiceRoutes from './routes/invoiceRoutes.js'
// import paymentRoutes from './routes/paymentRoutes.js'
// Load environment variables
dotenv.config();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// Log all incoming requests for debugging
app.use((req, _res, next) => { logger.debug(`${req.method} ${req.url}`); next(); });

// Health check endpoint
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.get("/",(req,res)=>{res.send("Server Running")})
// Route Mounting
app.use('/', authRoutes);
app.use('/', userRoutes);
app.use('/address', addressRoutes);  
app.use('/search', searchRoutes); 
app.use('/stores', storesRoutes);
app.use('/brands',brandsRoutes);
app.use('/bookmarks',bookmarkedStoresRoutes);
app.use('/categories', categoryRoutes);
app.use('/products', productRoutes);  
app.use('/cart',cartRoutes);
app.use('/wishlist',wishlistRoutes);
app.use("/orders", orderRoutes);
// app.use("/payments",paymentRoutes);
app.use('/googlemaps',googlemapRoutes);
app.use('/invoices', invoiceRoutes);
app.use('/uploads/invoices', express.static(path.join(process.cwd(), 'src', 'public', 'uploads', 'invoices')));

app.use(errorHandler);

export default app;
