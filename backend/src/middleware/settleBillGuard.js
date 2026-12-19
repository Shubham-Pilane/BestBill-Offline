const db = require('../db/db');

const isTruthyFlag = (val) => val === true || val === 1 || val === '1' || val === 'true';

/**
 * Enforces Captain Settle Bill Permission live against the database on every request.
 * Owners always pass; waiters/staff must have users.can_settle_bill enabled.
 */
const settleBillGuard = async (req, res, next) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (req.user.role === 'owner') {
      return next();
    }

    const result = await db.query(
      'SELECT id, role, can_settle_bill FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'User account not found' });
    }

    const userRow = result.rows[0];
    if (userRow.role === 'owner' || isTruthyFlag(userRow.can_settle_bill)) {
      return next();
    }

    return res.status(403).json({
      code: 'SETTLE_BILL_FORBIDDEN',
      message: 'Settle Bill permission is disabled for your account. Please contact the owner.'
    });
  } catch (err) {
    console.error('[SETTLE BILL GUARD ERROR]', err);
    return res.status(500).json({ message: 'Permission verification failed' });
  }
};

module.exports = settleBillGuard;
