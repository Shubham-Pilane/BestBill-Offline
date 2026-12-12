const configManager = require('../config/configManager');

/**
 * Middleware that enforces the configured internal Delete Password (when set)
 * via the `x-delete-password` request header on protected DELETE endpoints.
 */
module.exports = function deletePasswordGuard(req, res, next) {
  try {
    const config = configManager.getConfig();
    const configured = config.deletePassword ? String(config.deletePassword).trim() : '';
    if (!configured) return next();

    const provided = req.header('x-delete-password') || '';
    if (String(provided) !== configured) {
      return res.status(400).json({
        message: provided ? 'Wrong Password' : 'Delete password required',
        requiresDeletePassword: true
      });
    }
    return next();
  } catch (err) {
    console.error('[DELETE PASSWORD GUARD ERROR]', err);
    return res.status(500).json({ message: 'Failed to verify delete password' });
  }
};
