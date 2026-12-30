const { ZodError } = require('zod');
const logger = require('../../utils/lib/logger');

// Never leak internals: unknown errors become a generic 500.
module.exports = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid input',
        details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
      requestId: req.id,
    });
  }
  if (err && err.expose) {
    return res
      .status(err.status)
      .json({
        success: false,
        error: { code: err.code, message: err.message, details: err.details },
        requestId: req.id,
      });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res
      .status(400)
      .json({
        success: false,
        error: { code: 'BAD_JSON', message: 'Malformed JSON' },
        requestId: req.id,
      });
  }
  logger.error({ err, requestId: req.id }, 'unhandled error');
  res
    .status(500)
    .json({
      success: false,
      error: { code: 'INTERNAL', message: 'Something went wrong' },
      requestId: req.id,
    });
};
