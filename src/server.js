import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { config } from './config.js';
import { seedUsers } from './seed.js';
import authRoutes from './routes/auth.js';
import entryRoutes from './routes/entries.js';
import reportRoutes from './routes/reports.js';
import requestRoutes from './routes/requests.js';
import managementRoutes from './routes/management.js';
import invoiceRoutes from './routes/invoices.js';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.get('/health', (req, res) => {
  res.json({ ok: true, app: 'nylex-worklog' });
});

app.use('/auth', authRoutes);
app.use('/entries', entryRoutes);
app.use('/reports', reportRoutes);
app.use('/requests', requestRoutes);
app.use('/management', managementRoutes);
app.use('/invoices', invoiceRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'NOT_FOUND' });
});

// Central JSON error handler
app.use((err, req, res, _next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'FILE_TOO_LARGE' });
    }
    return res.status(400).json({ error: 'TOO_MANY_FILES' });
  }
  if (err?.code === 11000) {
    return res.status(409).json({ error: 'ALREADY_SUBMITTED' });
  }
  if (err?.name === 'ValidationError' || err?.name === 'CastError') {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'INVALID_INPUT' });
  }
  if (err?.status && err.status >= 400 && err.status < 600) {
    return res.status(err.status).json({ error: err.message || 'REQUEST_FAILED' });
  }
  console.error('Unhandled server error:', err);
  return res.status(500).json({ error: 'INTERNAL_ERROR' });
});

async function start() {
  await mongoose.connect(config.MONGODB_URI);
  console.log('Connected to MongoDB');
  await seedUsers();
  app.listen(config.PORT, () => {
    console.log(`NYLEX Work Log API listening on port ${config.PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
