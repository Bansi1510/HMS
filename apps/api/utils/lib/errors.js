class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = true;
  }
}
const badRequest = (m, d) => new AppError(400, 'VALIDATION_ERROR', m, d);
const unauthorized = (m = 'Authentication required') => new AppError(401, 'UNAUTHENTICATED', m);
const forbidden = (m = 'Forbidden') => new AppError(403, 'FORBIDDEN', m);
const notFound = (m = 'Not found') => new AppError(404, 'NOT_FOUND', m);
const conflict = (m, d) => new AppError(409, 'CONFLICT', m, d);
const unprocessable = (m, d) => new AppError(422, 'BUSINESS_RULE', m, d);
module.exports = {
  AppError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  unprocessable,
};
