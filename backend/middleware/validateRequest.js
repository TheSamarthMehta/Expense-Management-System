/**
 * @param {import('zod').ZodType} schema
 * @param {'body' | 'query' | 'params'} source
 */
function validateRequest(schema, source = "body") {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      }));
      return res.status(400).json({ message: "Validation failed", issues });
    }
    req.validated = req.validated || {};
    req.validated[source] = parsed.data;
    next();
  };
}

module.exports = { validateRequest };
