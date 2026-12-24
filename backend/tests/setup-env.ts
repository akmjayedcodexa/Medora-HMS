/**
 * Test environment is applied before any application module is imported.
 * Tests always use an isolated database (medora_hms_test), never the dev DB.
 */
process.env.NODE_ENV = 'test';
process.env.PORT = '4999';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.DB_HOST = process.env.DB_HOST || '127.0.0.1';
process.env.DB_PORT = process.env.DB_PORT || '3306';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || '';
process.env.DB_NAME = 'medora_hms_test';
process.env.DB_TEST_NAME = 'medora_hms_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-4f8b2c1d9e7a6f5b3c2d1e0f9a8b7c6d';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d';
process.env.JWT_ACCESS_EXPIRES_MINUTES = '15';
process.env.JWT_REFRESH_EXPIRES_DAYS = '7';
process.env.BCRYPT_ROUNDS = '4';
process.env.COOKIE_SECURE = 'false';
process.env.APP_URL = 'http://localhost:5173';
process.env.REGISTRATION_ENABLED = 'true';
process.env.DEMO_CREDENTIALS_ENABLED = 'false';
process.env.MFA_REQUIRED_ROLES = '';
process.env.MFA_ENCRYPTION_KEY = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';
process.env.SMTP_HOST = '';
process.env.SMTP_FROM = '';
