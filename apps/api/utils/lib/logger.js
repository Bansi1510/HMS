const pino = require('pino');
const config = require('../../config');
module.exports = pino({
  level: process.env.LOG_TEST ? 'error' : config.env === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      '*.otp',
      '*.refreshToken',
      '*.accessToken',
      '*.password',
    ],
    censor: '[REDACTED]',
  },
});
