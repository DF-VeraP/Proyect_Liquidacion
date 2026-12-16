import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './routes/auth';
import { productsRouter } from './routes/products';
import { liquidationsRouter } from './routes/liquidations';
import { goalsRouter } from './routes/goals';
import { adminRouter } from './routes/admin';

const app = express();

// Necesario en VPS detrás de Nginx / reverse proxy para leer la IP real (X-Forwarded-For)
app.set('trust proxy', true);

app.use(helmet());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/products', productsRouter);
app.use('/api/liquidations', liquidationsRouter);
app.use('/api/goals', goalsRouter);
app.use('/api/admin', adminRouter);

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`Backend Liquidación Diaria escuchando en http://localhost:${port}`);
});
