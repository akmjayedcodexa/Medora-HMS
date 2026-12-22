import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { DOCTOR_PHOTO_DIR, DOCTOR_PHOTO_URL_PREFIX, ensureUploadDirs } from './config/uploads';
import { openApiSpec } from './config/swagger';
import { AppError } from './utils/AppError';
import { sendSuccess } from './utils/http';
import { apiLimiter } from './middleware/rateLimiters';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';

import authRoutes from './routes/authRoutes';
import profileRoutes from './routes/profileRoutes';
import dashboardRoutes from './routes/dashboardRoutes';
import notificationRoutes from './routes/notificationRoutes';
import searchRoutes from './routes/searchRoutes';
import userRoutes from './routes/userRoutes';
import departmentRoutes from './routes/departmentRoutes';
import doctorRoutes from './routes/doctorRoutes';
import patientRoutes from './routes/patientRoutes';
import appointmentRoutes from './routes/appointmentRoutes';
import cabinRoutes from './routes/cabinRoutes';
import admissionRoutes from './routes/admissionRoutes';
import operationRoutes from './routes/operationRoutes';
import invoiceRoutes from './routes/invoiceRoutes';
import activityLogRoutes from './routes/activityLogRoutes';
import consultationRoutes from './routes/consultationRoutes';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Honour X-Forwarded-For only when a trusted reverse proxy is explicitly configured.
  if (env.trustProxy !== false) app.set('trust proxy', env.trustProxy);

  // Security headers. CSP is disabled only because Swagger UI uses inline
  // bootstrap scripts; the API itself only serves JSON and static API docs.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );

  // Restricted CORS: only the configured frontend origins may send credentialed requests.
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.clientOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'This origin is not allowed to access the API.'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
      maxAge: 600,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Persistent doctor photos (served without auth so <img> tags work; filenames are random).
  // Only the managed doctors photo directory is exposed, never arbitrary upload paths.
  ensureUploadDirs();
  app.use(
    DOCTOR_PHOTO_URL_PREFIX.replace(/\/$/, ''),
    express.static(DOCTOR_PHOTO_DIR, {
      index: false,
      redirect: false,
      dotfiles: 'deny',
      fallthrough: true,
      maxAge: '1h',
      setHeaders: (response) => {
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Content-Security-Policy', "default-src 'none'");
        response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );

  // Interactive API documentation
  app.get('/api/docs.json', (_req, res) => {
    res.json(openApiSpec);
  });
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, {
      customSiteTitle: 'Medora HMS API Reference',
      swaggerOptions: { persistAuthorization: true, displayRequestDuration: true },
    }),
  );

  app.get('/api/health', (_req, res) => {
    sendSuccess(res, { status: 'ok', service: 'Medora HMS API', timestamp: new Date().toISOString() });
  });

  app.use('/api', apiLimiter);

  app.use('/api/auth', authRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/search', searchRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/departments', departmentRoutes);
  app.use('/api/doctors', doctorRoutes);
  app.use('/api/patients', patientRoutes);
  app.use('/api/appointments', appointmentRoutes);
  app.use('/api/cabins', cabinRoutes);
  app.use('/api/admissions', admissionRoutes);
  app.use('/api/operations', operationRoutes);
  app.use('/api/invoices', invoiceRoutes);
  app.use('/api/activity-logs', activityLogRoutes);
  app.use('/api/consultations', consultationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
