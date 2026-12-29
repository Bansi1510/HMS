const { createApp } = require('./app/app');
const config = require('./config');
const logger = require('./utils/lib/logger');
createApp().listen(config.port, () => logger.info(`API listening on ${config.port}`));
