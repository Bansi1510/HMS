const { createApp } = require('./app');
const config = require('./config');
const logger = require('./utils/logger');
createApp().listen(config.port, () => logger.info(`API listening on ${config.port}`));
