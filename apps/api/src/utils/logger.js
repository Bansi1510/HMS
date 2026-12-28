const pino = require('pino');
const config = require('../config');
module.exports = pino({
  level: config.env === 'test' ? 'silent' : 'info',
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', '*.otp', '*.refreshToken', '*.accessToken', '*.password'],
    censor: '[REDACTED]',
  },
});
