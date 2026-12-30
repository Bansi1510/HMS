// SMS provider abstraction. Real providers (MSG91/Twilio...) plug in here; production refuses console.
const config = require('../../../config');
const logger = require('../../../utils/lib/logger');

const outbox = []; // used by tests only
const providers = {
  memory: async (mobile, text) => {
    outbox.push({ mobile, text });
  },
  console: async (mobile, text) => {
    if (config.isProd) throw new Error('SMS provider not configured for production');
    logger.warn({ mobile: mobile.slice(0, -4) + '****' }, `[DEV SMS] ${text}`);
  },
};
async function sendSms(mobile, text) {
  const name = config.env === 'test' ? 'memory' : process.env.SMS_PROVIDER || 'console';
  const fn = providers[name];
  if (!fn) throw new Error(`Unknown SMS provider ${name}`);
  return fn(mobile, text);
}
module.exports = { sendSms, outbox };
