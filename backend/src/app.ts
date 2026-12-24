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

const DOCS_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  // Honour X-Forwarded-For only when a trusted reverse proxy is explicitly configured.
  if (env.trustProxy !== false) app.set('trust proxy', env.trustProxy);

  // Strict security headers for JSON APIs and managed media. Swagger UI (when
  // enabled outside production) gets a narrowly relaxed CSP on its own routes.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'none'"],
          frameAncestors: ["'none'"],
          formAction: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      hsts: env.isProduction ? { maxAge: 15552000, includeSubDomains: true } : false,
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

  // Persistent doctor photos (professional directory images). Only the managed
  // doctor directory is exposed; filenames are server-generated UUIDs. Patient
  // and staff photos are served exclusively through authenticated API endpoints.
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

  // Interactive API documentation is disabled in production unless explicitly
  // running a non-production environment. Development/test retain access.
  if (env.apiDocsEnabled) {
    app.use('/api/docs', (_req, res, next) => {
      res.setHeader('Content-Security-Policy', DOCS_CSP);
      next();
    });
    app.get('/api/docs.json', (req, res, next) => {
      if (req.path === '/api/docs.json') res.setHeader('Content-Security-Policy', DOCS_CSP);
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
  }

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, { status: 'ok', service: 'Medora HMS API', timestamp: new Date().toISOString() });
  });

  app.use('/api', apiLimiter);
  // Sensitive authenticated API responses must never be cached by browsers or proxies.
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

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
