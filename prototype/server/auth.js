'use strict';
/**
 * X-Device-Key auth for hardware endpoints.
 *
 * The expected key lives in the ULIFT_DEVICE_KEY environment variable — never
 * hardcoded, never committed. If the env var is set, a missing or wrong header
 * returns 401. If unset (local dev), the check is skipped.
 */
const DEVICE_KEY = process.env.ULIFT_DEVICE_KEY || '';

function deviceAuth(req, res, next) {
  if (!DEVICE_KEY) return next(); // dev mode: no key configured
  const key = req.get('X-Device-Key');
  if (!key || key !== DEVICE_KEY) {
    return res.status(401).json({ error: 'bad device key' });
  }
  next();
}

module.exports = { deviceAuth, DEVICE_KEY };
