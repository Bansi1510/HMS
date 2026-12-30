require('dotenv').config();

const env = process.env.NODE_ENV || 'development';
const required = (name) => {
  const v = process.env[name];
  if (!v && env === 'production') throw new Error(`Missing required env ${name}`);
  return v;
};

module.exports = {
  env,
  isProd: env === 'production',
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL,
  platformDatabaseUrl: process.env.PLATFORM_DATABASE_URL,
  migrationDatabaseUrl: process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || '',
  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET') || 'dev-access-secret-change-me',
    platformSecret: required('JWT_PLATFORM_SECRET') || 'dev-platform-secret-change-me',
    accessTtl: '15m',
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  otpSecret: required('OTP_HMAC_SECRET') || 'dev-otp-secret-change-me',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim()),
};
