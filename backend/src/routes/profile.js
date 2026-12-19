const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/db');
const jwt = require('jsonwebtoken');
const configManager = require('../config/configManager');
const router = express.Router();

// Auth verify middleware for any logged in user
const authenticateToken = (req, res, next) => {
  const authHeader = req.header('Authorization');
  if (!authHeader) return res.status(401).json({ message: 'Authorization required' });
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    res.status(401).json({ message: 'Invalid token' });
  }
};

// Get Profile info
router.get('/', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  try {
    const result = await db.query(
      'SELECT u.id, u.name, u.email, u.role, u.can_settle_bill, u.app_language, COALESCE(u.menu_language, u.app_language, \'en\') as menu_language, (u.menu_language IS NOT NULL) as has_custom_menu_language, u.print_lang_kot, u.print_lang_bill, COALESCE(h.id, h2.id) as hotel_id, COALESCE(h.name, h2.name) as hotel_name, COALESCE(h.upi_id, h2.upi_id) as upi_id, COALESCE(h.printer_size, h2.printer_size) as printer_size, COALESCE(h.fssai_number, h2.fssai_number) as fssai_number, COALESCE(h.location, h2.location) as hotel_location, COALESCE(h.phone, h2.phone) as hotel_phone, COALESCE(h.gst_percentage, h2.gst_percentage) as gst_percentage, COALESCE(h.cgst_percentage, h2.cgst_percentage) as cgst_percentage, COALESCE(h.sgst_percentage, h2.sgst_percentage) as sgst_percentage FROM users u LEFT JOIN hotels h ON u.hotel_id = h.id LEFT JOIN hotels h2 ON h2.owner_id = u.id WHERE u.id = $1 LIMIT 1',
      [userId]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'User not found' });
    const row = result.rows[0];
    const cfg = configManager.getConfig();
    const tableCardSize = cfg.tableCardSize || 'big';
    const canSettleBill = row.role === 'owner' ? true : (row.can_settle_bill === true || Number(row.can_settle_bill) === 1 || row.can_settle_bill === 'true');
    res.json({
      user: {
        ...row,
        can_settle_bill: canSettleBill,
        cancelOrdersEnabled: !!cfg.cancelOrdersEnabled,
        whatsAppBillingEnabled: !!cfg.whatsAppBillingEnabled,
        table_card_size: tableCardSize,
        tableCardSize
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Fetch profile failed' });
  }
});

// Update Profile
router.put('/', authenticateToken, async (req, res) => {
  const { name, email, password, upi_id, app_language, menu_language, print_lang_kot, print_lang_bill } = req.body;
  const userId = req.user.id;
  const hotelId = req.user.hotel_id;

  try {
    // Check email uniqueness if email changed
    if (email) {
      const emailRes = await db.query('SELECT id FROM users WHERE email = $1 AND id != $2', [email, userId]);
      if (emailRes.rows.length > 0) return res.status(400).json({ message: 'Email address already in use' });
    }

    // Update user info
    let userQuery = 'UPDATE users SET name = COALESCE($1, name), email = COALESCE($2, email), app_language = COALESCE($3, app_language), menu_language = COALESCE($4, menu_language), print_lang_kot = COALESCE($5, print_lang_kot), print_lang_bill = COALESCE($6, print_lang_bill)';
    const userParams = [name, email, app_language, menu_language, print_lang_kot, print_lang_bill];

    if (password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      userQuery += ', password = $7 WHERE id = $8';
      userParams.push(hashedPassword, userId);
    } else {
      userQuery += ' WHERE id = $7';
      userParams.push(userId);
    }

    await db.query(userQuery, userParams);

    // Update hotel upi_id if provided
    if (upi_id !== undefined && hotelId) {
      await db.query('UPDATE hotels SET upi_id = $1 WHERE id = $2', [upi_id, hotelId]);
    }
    
    const updated = await db.query(
      'SELECT u.id, u.name, u.email, u.role, u.can_settle_bill, u.app_language, COALESCE(u.menu_language, u.app_language, \'en\') as menu_language, (u.menu_language IS NOT NULL) as has_custom_menu_language, u.print_lang_kot, u.print_lang_bill, COALESCE(h.id, h2.id) as hotel_id, COALESCE(h.name, h2.name) as hotel_name, COALESCE(h.upi_id, h2.upi_id) as upi_id, COALESCE(h.printer_size, h2.printer_size) as printer_size, COALESCE(h.fssai_number, h2.fssai_number) as fssai_number, COALESCE(h.location, h2.location) as hotel_location, COALESCE(h.phone, h2.phone) as hotel_phone, COALESCE(h.subscription_valid_until, h2.subscription_valid_until) as subscription_valid_until, COALESCE(h.gst_percentage, h2.gst_percentage) as gst_percentage, COALESCE(h.cgst_percentage, h2.cgst_percentage) as cgst_percentage, COALESCE(h.sgst_percentage, h2.sgst_percentage) as sgst_percentage FROM users u LEFT JOIN hotels h ON u.hotel_id = h.id LEFT JOIN hotels h2 ON u.id = h2.owner_id WHERE u.id = $1 LIMIT 1',
      [userId]
    );
    const updatedRow = updated.rows[0];
    const cfg = configManager.getConfig();
    const canSettleBill = updatedRow.role === 'owner' ? true : (updatedRow.can_settle_bill === true || Number(updatedRow.can_settle_bill) === 1 || updatedRow.can_settle_bill === 'true');
    
    res.json({ 
      message: 'Profile updated successfully', 
      user: {
        ...updatedRow,
        can_settle_bill: canSettleBill,
        cancelOrdersEnabled: !!cfg.cancelOrdersEnabled,
        whatsAppBillingEnabled: !!cfg.whatsAppBillingEnabled
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Profile update failed' });
  }
});

module.exports = router;
