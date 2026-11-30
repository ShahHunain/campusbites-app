const { HttpError } = require('./errors');

// validate(schema, 'body' | 'query' | 'params') -> parsed values land in req.valid[source]
module.exports = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(new HttpError(400, 'Validation failed', details));
  }
  req.valid = { ...(req.valid || {}), [source]: result.data };
  return next();
};
