const validateRequiredFields = (fields) => (req, res, next) => {
  if (!req.body) {
    return res.status(400).json({ error: "Request body is missing" });
  }

  for (const field of fields) {
    if (Array.isArray(field)) {
      if (!field.some((f) => req.body[f])) {
        return res
          .status(400)
          .json({ error: `Missing required field: ${field.join(" or ")}` });
      }
    } else {
      if (!req.body[field]) {
        return res
          .status(400)
          .json({ error: `Missing required field: ${field}` });
      }
    }
  }

  next();
};

module.exports = validateRequiredFields;
