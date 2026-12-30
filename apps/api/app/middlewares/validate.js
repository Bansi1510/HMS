module.exports =
  (schema, part = 'body') =>
  (req, _res, next) => {
    const r = schema.safeParse(req[part]);
    if (!r.success) return next(r.error);
    req[part] = r.data;
    next();
  };
