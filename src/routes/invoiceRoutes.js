
import express from 'express';
import { generateAndSendInvoice } from '../controllers/invoiceController.js';
const router = express.Router();

router.get('/generate/:orderId', generateAndSendInvoice); 
router.post('/generate', generateAndSendInvoice); 

export default router;
