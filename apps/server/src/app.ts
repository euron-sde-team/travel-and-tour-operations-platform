import express from 'express';
import { errorHandler, notFoundHandler, originGuard, requestId } from './http/middleware';
import { pool } from './db/pool';
import { authRouter } from './routes/auth';
import { catalogueRouter } from './routes/catalogue';
import { packagesRouter } from './routes/packages';
import { departuresRouter } from './routes/departures';
import { quotationsRouter } from './routes/quotations';
import { bookingsRouter } from './routes/bookings';
import { servicesRouter } from './routes/services';
import { paymentsRouter } from './routes/payments';
import { operationsRouter } from './routes/operations';
import { financeRouter } from './routes/finance';
import { travellerRouter } from './routes/traveller';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.use(requestId);
  app.use(originGuard);

  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', database: 'up' });
    } catch {
      res.status(503).json({ status: 'error', database: 'down' });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api', catalogueRouter);
  app.use('/api/packages', packagesRouter);
  app.use('/api/departures', departuresRouter);
  app.use('/api/quotations', quotationsRouter);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/booking-services', servicesRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/operations', operationsRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/traveller', travellerRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
