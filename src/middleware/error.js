export function notFound(req, res) {
  res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.statusCode || (err.name === "ValidationError" ? 400 : 500);
  let message = err.message || "Internal server error";
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || "field";
    message = `${field} already exists`;
    return res.status(409).json({ message, field });
  }
  if (process.env.NODE_ENV !== "production" && status >= 500) {
    console.error(err);
  }
  res.status(status).json({ message });
}
