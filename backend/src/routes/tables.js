const express = require('express');
const db = require('../db/db');
const auth = require('../middleware/auth');
const router = express.Router();
const { notifyUpdate } = require('../socket');
const inventoryService = require('../services/inventoryService');
const { getCurrentBusinessDate, businessDateSql } = require('../utils/businessDay');

// Get section-to-menu assignments
router.get('/section-menus', auth, async (req, res) => {
  try {
    const result = await db.query(
      'SELECT section_name, menu_number FROM section_menus WHERE hotel_id = $1',
      [req.user.hotel_id]
    );
    const map = {};
    result.rows.forEach(r => {
      map[r.section_name] = r.menu_number || 1;
    });
    res.json(map);
  } catch (err) {
    console.error('Error fetching section menus:', err);
    res.status(500).json({ message: 'Error fetching section menus' });
  }
});

// Update section-to-menu assignment
router.post('/section-menus', auth, async (req, res) => {
  try {
    const { section_name, menu_number } = req.body;
    if (!section_name) return res.status(400).json({ message: 'Section name is required' });
    const menuNum = parseInt(menu_number, 10) || 1;
    const hotelId = req.user.hotel_id;

    const existing = await db.query(
      'SELECT * FROM section_menus WHERE hotel_id = $1 AND section_name = $2',
      [hotelId, section_name]
    );
    if (existing.rows.length > 0) {
      await db.query(
        'UPDATE section_menus SET menu_number = $1 WHERE hotel_id = $2 AND section_name = $3',
        [menuNum, hotelId, section_name]
      );
    } else {
      await db.query(
        'INSERT INTO section_menus (hotel_id, section_name, menu_number) VALUES ($1, $2, $3)',
        [hotelId, section_name, menuNum]
      );
    }

    // Update all tables in this section to keep table.menu_number in sync if column exists
    try {
      await db.query(
        'UPDATE tables SET menu_number = $1 WHERE hotel_id = $2 AND floor = $3',
        [menuNum, hotelId, section_name]
      );
    } catch (e) {
      // Ignore if table column not updated yet
    }

    notifyUpdate(hotelId, 'table-update');
    res.json({ success: true, section_name, menu_number: menuNum });
  } catch (err) {
    console.error('Error assigning section menu:', err);
    res.status(500).json({ message: 'Error assigning section menu' });
  }
});

async function ensureTableSection(hotelId, sectionName) {
  const cleanName = String(sectionName || '').trim();
  if (!hotelId || !cleanName || cleanName === 'Counter') return;
  try {
    const existing = await db.query(
      'SELECT id FROM table_sections WHERE hotel_id = $1 AND section_name = $2',
      [hotelId, cleanName]
    );
    if (existing.rows.length === 0) {
      const maxRes = await db.query(
        'SELECT COALESCE(MAX(COALESCE(sort_order, id)), 0) + 1 as next_order FROM table_sections WHERE hotel_id = $1',
        [hotelId]
      );
      const nextOrder = parseInt(maxRes.rows[0]?.next_order || 1, 10);
      await db.query(
        'INSERT INTO table_sections (hotel_id, section_name, sort_order) VALUES ($1, $2, $3)',
        [hotelId, cleanName, nextOrder]
      );
    }
  } catch (e) {
    console.warn('[TABLE SECTIONS] ensureTableSection note:', e.message);
  }
}

// Reorder Table Sections (move section up/down or set explicit order)
router.post('/sections/reorder', auth, async (req, res) => {
  const { sectionName, direction, swapWithSection, orderedSections } = req.body || {};
  const hotelId = req.user.hotel_id;

  try {
    const missingRes = await db.query(
      `SELECT COALESCE(NULLIF(floor, ''), 'Floor 1') as section_name
       FROM tables
       WHERE hotel_id = $1 AND COALESCE(NULLIF(floor, ''), 'Floor 1') != 'Counter'
       GROUP BY COALESCE(NULLIF(floor, ''), 'Floor 1')
       ORDER BY MIN(id) ASC`,
      [hotelId]
    );
    for (const row of missingRes.rows) {
      await ensureTableSection(hotelId, row.section_name);
    }

    const secRes = await db.query(
      'SELECT id, section_name, COALESCE(sort_order, id) as sort_order FROM table_sections WHERE hotel_id = $1 ORDER BY COALESCE(sort_order, id) ASC, id ASC',
      [hotelId]
    );
    let sections = [...secRes.rows];
    if (sections.length < 2) {
      return res.json({ success: true, sections: sections.map((s, idx) => ({ section_name: s.section_name, sort_order: idx + 1 })) });
    }

    if (Array.isArray(orderedSections) && orderedSections.length > 0) {
      const orderIdxMap = new Map(orderedSections.map((name, idx) => [String(name), idx]));
      sections.sort((a, b) => {
        const idxA = orderIdxMap.has(a.section_name) ? orderIdxMap.get(a.section_name) : Number.MAX_SAFE_INTEGER;
        const idxB = orderIdxMap.has(b.section_name) ? orderIdxMap.get(b.section_name) : Number.MAX_SAFE_INTEGER;
        if (idxA !== idxB) return idxA - idxB;
        return Number(a.sort_order) - Number(b.sort_order);
      });
    } else {
      const idx = sections.findIndex(s => s.section_name === sectionName);
      if (idx === -1) {
        return res.status(404).json({ message: 'Section not found' });
      }
      let targetIdx = -1;
      if (swapWithSection) {
        targetIdx = sections.findIndex(s => s.section_name === swapWithSection);
      } else if (direction === 'up' && idx > 0) {
        targetIdx = idx - 1;
      } else if (direction === 'down' && idx < sections.length - 1) {
        targetIdx = idx + 1;
      }

      if (targetIdx !== -1 && targetIdx !== idx) {
        const moved = sections[idx];
        sections[idx] = sections[targetIdx];
        sections[targetIdx] = moved;
      }
    }

    for (let i = 0; i < sections.length; i++) {
      await db.query(
        'UPDATE table_sections SET sort_order = $1 WHERE id = $2 AND hotel_id = $3',
        [i + 1, sections[i].id, hotelId]
      );
    }

    notifyUpdate(hotelId, 'table-update');
    res.json({
      success: true,
      sections: sections.map((s, idx) => ({ section_name: s.section_name, sort_order: idx + 1 }))
    });
  } catch (err) {
    console.error('[REORDER SECTIONS ERROR]', err);
    res.status(500).json({ message: 'Failed to reorder table sections' });
  }
});

// Get all tables for a hotel
router.get('/', auth, async (req, res) => {
  try {
    let tables;
    try {
      tables = await db.query(
        `SELECT t.*,
                COALESCE(sm.menu_number, 1) as menu_number,
                COALESCE(
                  ts.sort_order,
                  ts.id,
                  (SELECT MIN(t2.id) FROM tables t2 WHERE t2.hotel_id = t.hotel_id AND COALESCE(NULLIF(t2.floor, ''), 'Floor 1') = COALESCE(NULLIF(t.floor, ''), 'Floor 1')),
                  999999
                ) as section_order,
                o.id as active_order_id,
                o.created_at as order_created_at,
                CASE WHEN EXISTS (
                  SELECT 1 FROM bills b
                  WHERE b.order_id = o.id
                    AND (b.is_paid = 0 OR b.is_paid IS FALSE)
                    AND (b.is_printed = 1 OR b.is_printed IS TRUE)
                ) THEN 1 ELSE 0 END as is_pending_payment
         FROM tables t 
         LEFT JOIN section_menus sm ON sm.hotel_id = t.hotel_id AND sm.section_name = t.floor
         LEFT JOIN table_sections ts ON ts.hotel_id = t.hotel_id AND ts.section_name = t.floor
         LEFT JOIN orders o ON o.table_id = t.id AND o.status = 'active'
         WHERE t.hotel_id = $1 
         ORDER BY section_order ASC, LENGTH(t.table_number) ASC, t.table_number ASC`,
        [req.user.hotel_id]
      );
    } catch (joinErr) {
      tables = await db.query(
        `SELECT t.*,
                1 as menu_number,
                COALESCE(
                  (SELECT MIN(t2.id) FROM tables t2 WHERE t2.hotel_id = t.hotel_id AND COALESCE(NULLIF(t2.floor, ''), 'Floor 1') = COALESCE(NULLIF(t.floor, ''), 'Floor 1')),
                  999999
                ) as section_order,
                o.id as active_order_id,
                o.created_at as order_created_at,
                CASE WHEN EXISTS (
                  SELECT 1 FROM bills b
                  WHERE b.order_id = o.id
                    AND (b.is_paid = 0 OR b.is_paid IS FALSE)
                    AND (b.is_printed = 1 OR b.is_printed IS TRUE)
                ) THEN 1 ELSE 0 END as is_pending_payment
         FROM tables t 
         LEFT JOIN orders o ON o.table_id = t.id AND o.status = 'active'
         WHERE t.hotel_id = $1 
         ORDER BY section_order ASC, LENGTH(t.table_number) ASC, t.table_number ASC`,
        [req.user.hotel_id]
      );
    }
    res.json(tables.rows);
  } catch (err) {
    console.error('------- TABLES GET ERROR -------');
    console.error(err);
    console.error('--------------------------------');
    res.status(500).json({ message: 'Server error fetching tables', detail: err.message });
  }
});

// Create tables (Batch create)
router.post('/batch', auth, async (req, res) => {
  const { tableNumbers, floor } = req.body;
  if (!tableNumbers || tableNumbers.length === 0) return res.status(400).json({ message: 'No tables provided' });
  
  try {
    const floorValue = String(floor || 'Floor 1').trim() || 'Floor 1';
    await ensureTableSection(req.user.hotel_id, floorValue);
    // Resolve menu assigned to this section (defaults to 1)
    let menuNum = 1;
    try {
      const smRes = await db.query(
        'SELECT menu_number FROM section_menus WHERE hotel_id = $1 AND section_name = $2',
        [req.user.hotel_id, floorValue]
      );
      menuNum = smRes.rows[0]?.menu_number || 1;
    } catch (e) {
      menuNum = 1;
    }

    for (const num of tableNumbers) {
       try {
         await db.query(
           'INSERT INTO tables (hotel_id, table_number, floor, menu_number) VALUES ($1, $2, $3, $4)', 
           [req.user.hotel_id, num, floorValue, menuNum]
         );
       } catch (insertErr) {
         if (insertErr.message && insertErr.message.includes('menu_number')) {
           await db.query(
             'INSERT INTO tables (hotel_id, table_number, floor) VALUES ($1, $2, $3)', 
             [req.user.hotel_id, num, floorValue]
           );
         } else {
           throw insertErr;
         }
       }
    }
    res.status(201).json({ message: 'Tables created securely' });
  } catch (err) {
    console.error(err);
    if (err.code === '23505' || (err.message && (err.message.includes('UNIQUE') || err.message.includes('unique')))) {
       const num = tableNumbers && tableNumbers[0];
       if (num && (num.includes('Parcel') || num.includes('Token'))) {
          return res.status(400).json({ message: `${num} already exists` });
       }
       return res.status(400).json({ message: 'Table already exists on this floor' });
    }
    res.status(500).json({ message: 'Error establishing table infrastructure' });
  }
});

// Update table details
router.put('/:id', auth, async (req, res) => {
  const { id } = req.params;
  const { table_number, capacity, floor } = req.body;
  try {
    const floorValue = String(floor || 'Floor 1').trim() || 'Floor 1';
    await ensureTableSection(req.user.hotel_id, floorValue);
    let menuNum = 1;
    try {
      const smRes = await db.query(
        'SELECT menu_number FROM section_menus WHERE hotel_id = $1 AND section_name = $2',
        [req.user.hotel_id, floorValue]
      );
      menuNum = smRes.rows[0]?.menu_number || 1;
    } catch (e) {
      menuNum = 1;
    }

    let result;
    try {
      result = await db.query(
        'UPDATE tables SET table_number = $1, capacity = $2, floor = $3, menu_number = $4 WHERE id = $5 AND hotel_id = $6 RETURNING *',
        [table_number, capacity, floorValue, menuNum, id, req.user.hotel_id]
      );
    } catch (updateErr) {
      if (updateErr.message && updateErr.message.includes('menu_number')) {
        result = await db.query(
          'UPDATE tables SET table_number = $1, capacity = $2, floor = $3 WHERE id = $4 AND hotel_id = $5 RETURNING *',
          [table_number, capacity, floorValue, id, req.user.hotel_id]
        );
      } else {
        throw updateErr;
      }
    }
    if (result.rows.length === 0) return res.status(404).json({ message: 'Table not found' });
    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
       return res.status(400).json({ message: 'Table with this configuration already exists on this floor.' });
    }
    console.error(err);
    res.status(500).json({ message: 'Swap Config protocol failed' });
  }
});

// Get order for a table
router.get('/:tableId/order', auth, async (req, res) => {
  const { tableId } = req.params;
  try {
    const orderQuery = "SELECT * FROM orders WHERE table_id = $1 AND status = 'active'";
    const orderResult = await db.query(orderQuery, [tableId]);
    
    if (orderResult.rows.length === 0) {
      return res.json({ order: null, items: [], cancelledItems: [] });
    }

    const order = orderResult.rows[0];
    const itemsQuery = `
      SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
             COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
      FROM order_items oi
      LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
      WHERE oi.order_id = $1 AND oi.quantity > 0
      ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
    `;
    const [itemsResult, cancelledItems, activeBillRes] = await Promise.all([
      db.query(itemsQuery, [order.id]),
      getOrderCancelledItems(order.id),
      db.query(
        `SELECT * FROM bills WHERE order_id = $1 AND (is_paid = 0 OR is_paid IS FALSE) ORDER BY id DESC LIMIT 1`,
        [order.id]
      )
    ]);
    
    res.json({
      order,
      items: itemsResult.rows,
      cancelledItems,
      activeBill: activeBillRes.rows[0] || null
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error fetching order' });
  }
});

// Send KOT to Kitchen
router.post('/:tableId/order/kot', auth, async (req, res) => {
  const { tableId } = req.params;
  const { waiter, notes } = req.body;
  try {
    const [hotelRes, tableRes, orderRes, userRes] = await Promise.all([
      db.query('SELECT billing_method FROM hotels WHERE id = $1', [req.user.hotel_id]),
      db.query('SELECT table_number, floor FROM tables WHERE id = $1', [tableId]),
      db.query(`
        SELECT o.id as order_id, oi.quantity, oi.printed_quantity, oi.notes, COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name
        FROM orders o
        JOIN order_items oi ON oi.order_id = o.id
        LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
        WHERE o.table_id = $1 AND o.status = 'active' AND oi.quantity > 0
        ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
      `, [tableId]),
      db.query('SELECT app_language, print_lang_kot FROM users WHERE id = $1', [req.user.id])
    ]);

    if (orderRes.rows.length === 0) {
      return res.status(404).json({ message: 'No active order to print' });
    }

    let printLangKot = (userRes && userRes.rows.length > 0) ? userRes.rows[0].print_lang_kot : 'en';
    const appLang = (userRes && userRes.rows.length > 0) ? userRes.rows[0].app_language : 'en';
    
    if (appLang === 'en') printLangKot = 'en';
    if (appLang === 'mr') printLangKot = 'mr';

    // Filter items to calculate incremental items to print
    const printItems = orderRes.rows
      .filter(item => item.quantity > (item.printed_quantity || 0))
      .map(item => ({
        name: printLangKot === 'mr' ? (item.marathi_name || item.name) : item.name,
        quantity: item.quantity - (item.printed_quantity || 0),
        notes: item.notes || ''
      }));

    if (printItems.length === 0) {
      return res.json({ success: false, message: 'No new item added to cart' });
    }

    let tableNumber = tableRes.rows[0]?.table_number || tableId;
    let finalWaiter = waiter || req.user.name;

    if (req.user.role === 'owner') {
      if (String(tableNumber).toLowerCase().includes('parcel')) {
        finalWaiter = 'Parcel from Counter';
      } else {
        finalWaiter = 'Owner';
      }
    }

    await db.query(
      "UPDATE orders SET waiter_name = $1, guest_note = $2, is_prepared = false, kot_sent_at = CURRENT_TIMESTAMP WHERE id = $3", 
      [finalWaiter, notes || '', orderRes.rows[0].order_id]
    );

    await db.query(
      "UPDATE order_items SET printed_quantity = quantity WHERE order_id = $1",
      [orderRes.rows[0].order_id]
    );

    const printService = require('../services/printService');
    printService.sendKOT({
      hotelId: req.user.hotel_id,
      table: tableNumber,
      floor: tableRes.rows[0]?.floor || '',
      waiter: finalWaiter,
      items: printItems,
      notes: notes || '',
      lang: printLangKot
    });
    return res.json({ success: true, message: 'KOT printed successfully' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error printing KOT' });
  }
});

// Print Cancelled Items KOT for an active table order
router.post('/:tableId/order/cancelled-kot', auth, async (req, res) => {
  const { tableId } = req.params;
  const { waiter } = req.body || {};

  try {
    const orderRes = await db.query(
      "SELECT id, waiter_name, guest_note FROM orders WHERE table_id = $1 AND status = 'active'",
      [tableId]
    );
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ message: 'No active order found' });
    }

    const orderId = orderRes.rows[0].id;
    const allCancelled = await getOrderCancelledItems(orderId);
    if (allCancelled.length === 0) {
      return res.json({ success: false, message: 'No new cancelled item to print', cancelledItems: [] });
    }

    // Strict identical KOT validation: only unprinted cancelled quantities (eligible once)
    const itemsToPrint = allCancelled
      .map(row => {
        const printedQty = Number(row.kot_printed_quantity || 0);
        const totalCancelled = Number(row.cancelled_quantity || 0);
        const unprintedQty = printedQty > 0
          ? Math.max(0, totalCancelled - printedQty)
          : (Number(row.kot_printed_count || 0) > 0 ? 0 : totalCancelled);
        return { row, unprintedQty };
      })
      .filter(entry => entry.unprintedQty > 0);

    if (itemsToPrint.length === 0) {
      return res.json({
        success: false,
        message: 'No new cancelled item to print',
        cancelledItems: allCancelled
      });
    }

    const [tableRes, userRes] = await Promise.all([
      db.query('SELECT table_number, floor FROM tables WHERE id = $1', [tableId]),
      db.query('SELECT app_language, print_lang_kot FROM users WHERE id = $1', [req.user.id])
    ]);

    let printLangKot = (userRes && userRes.rows.length > 0) ? userRes.rows[0].print_lang_kot : 'en';
    const appLang = (userRes && userRes.rows.length > 0) ? userRes.rows[0].app_language : 'en';
    if (appLang === 'en') printLangKot = 'en';
    if (appLang === 'mr') printLangKot = 'mr';

    const groupedMap = new Map();
    for (const { row, unprintedQty } of itemsToPrint) {
      const displayName = printLangKot === 'mr' ? (row.marathi_name || row.item_name) : row.item_name;
      const key = `${row.item_number || ''}::${displayName}`;
      if (groupedMap.has(key)) {
        groupedMap.get(key).quantity += unprintedQty;
      } else {
        groupedMap.set(key, {
          name: displayName,
          quantity: unprintedQty,
          notes: ''
        });
      }
    }
    const printItems = Array.from(groupedMap.values());

    const tableNumber = tableRes.rows[0]?.table_number || tableId;
    let finalWaiter = waiter || orderRes.rows[0].waiter_name || req.user.name;
    if (req.user.role === 'owner') {
      finalWaiter = String(tableNumber).toLowerCase().includes('parcel') ? 'Parcel from Counter' : 'Owner';
    }

    const printService = require('../services/printService');
    const printed = printService.sendKOT({
      hotelId: req.user.hotel_id,
      table: tableNumber,
      floor: tableRes.rows[0]?.floor || '',
      waiter: finalWaiter,
      items: printItems,
      notes: '',
      lang: printLangKot,
      isCancelledKot: true
    });

    if (!printed) {
      return res.status(500).json({
        success: false,
        message: 'Failed to send Cancelled Items KOT to printer',
        cancelledItems: allCancelled
      });
    }

    // Mark printed ONLY after print operation succeeded
    for (const { row } of itemsToPrint) {
      await db.query(
        'UPDATE cancelled_order_items SET kot_printed_quantity = cancelled_quantity, kot_printed_count = COALESCE(kot_printed_count, 0) + 1, last_kot_printed_at = CURRENT_TIMESTAMP WHERE id = $1',
        [row.id]
      );
    }

    const updatedCancelled = await getOrderCancelledItems(orderId);
    return res.json({
      success: true,
      message: 'Cancelled Items KOT printed successfully',
      printedCount: itemsToPrint.length,
      cancelledItems: updatedCancelled
    });
  } catch (err) {
    console.error('[CANCELLED KOT PRINT ERROR]', err);
    res.status(500).json({ message: 'Error printing Cancelled Items KOT' });
  }
});

// Add item to order
router.post('/:tableId/order', auth, async (req, res) => {
  const { menuItemId, quantity } = req.body;
  const { tableId } = req.params;

  try {
    let orderRes = await db.query(`SELECT id FROM orders WHERE table_id = $1 AND status = 'active'`, [tableId]);
    let orderId;
    
    if (orderRes.rows.length === 0) {
      const insertOrder = await db.query(
        `INSERT INTO orders (table_id, status, source, created_at) VALUES ($1, 'active', 'admin', CURRENT_TIMESTAMP) RETURNING id`,
        [tableId]
      );
      orderId = insertOrder.rows[0].id;
    } else {
      orderId = orderRes.rows[0].id;
    }

    const existingItem = await db.query(
      `SELECT id, quantity, max_quantity FROM order_items WHERE order_id = $1 AND menu_item_id = $2 AND (is_manual IS NOT true)`,
      [orderId, menuItemId]
    );

    if (existingItem.rows.length > 0) {
      const prevQty = existingItem.rows[0].quantity || 0;
      const newQty = prevQty + quantity;
      const currentMax = existingItem.rows[0].max_quantity || 0;
      const newMax = Math.max(currentMax, newQty);
      await db.query(
        `UPDATE order_items
         SET quantity = $1,
             max_quantity = $2,
             custom_price = CASE WHEN $3 <= 0 THEN NULL ELSE custom_price END
         WHERE id = $4`,
        [newQty, newMax, prevQty, existingItem.rows[0].id]
      );
    } else {
      const seqRes = await db.query('SELECT COALESCE(MAX(sequence), 0) as max_seq FROM order_items WHERE order_id = $1', [orderId]);
      const nextSeq = (parseInt(seqRes.rows[0]?.max_seq, 10) || 0) + 1;
      await db.query(
        `INSERT INTO order_items (order_id, menu_item_id, quantity, max_quantity, sequence, notes) VALUES ($1, $2, $3, $3, $4, $5)`,
        [orderId, menuItemId, quantity, nextSeq, req.body.notes || '']
      );
    }

    const query2 = `
      SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
             COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
      FROM order_items oi 
      LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
      WHERE oi.order_id = $1 AND oi.quantity > 0
      ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
    `;
    const updatedItems = await db.query(query2, [orderId]);
    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json({ items: updatedItems.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error adding item' });
  }
});

// Add Manual / "Other" Item to order
router.post('/:tableId/order/manual-item', auth, async (req, res) => {
  const { tableId } = req.params;
  const { name = 'OTHER', price = 0 } = req.body || {};
  try {
    let orderRes = await db.query(`SELECT id FROM orders WHERE table_id = $1 AND status = 'active'`, [tableId]);
    let orderId;
    if (orderRes.rows.length === 0) {
      const insertOrder = await db.query(
        `INSERT INTO orders (table_id, status, source, created_at) VALUES ($1, 'active', 'admin', CURRENT_TIMESTAMP) RETURNING id`,
        [tableId]
      );
      orderId = insertOrder.rows[0].id;
    } else {
      orderId = orderRes.rows[0].id;
    }

    const seqRes = await db.query('SELECT COALESCE(MAX(sequence), 0) as max_seq FROM order_items WHERE order_id = $1', [orderId]);
    const nextSeq = (parseInt(seqRes.rows[0]?.max_seq, 10) || 0) + 1;

    await db.query(
      `INSERT INTO order_items (order_id, menu_item_id, quantity, max_quantity, is_manual, custom_name, custom_price, sequence, notes) VALUES ($1, NULL, 1, 1, true, $2, $3, $4, '')`,
      [orderId, (name || 'OTHER').trim().toUpperCase(), parseFloat(price) || 0, nextSeq]
    );

    const query2 = `
      SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
             COALESCE(oi.custom_name, mi.name, 'Other') as name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
      FROM order_items oi 
      LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
      WHERE oi.order_id = $1 AND oi.quantity > 0
      ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
    `;
    const updatedItems = await db.query(query2, [orderId]);
    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json({ items: updatedItems.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error adding manual item' });
  }
});

// Update item custom name and/or table-specific temporary price (never alters master menu_items.price)
router.put('/:tableId/order/items/:itemId/custom', auth, async (req, res) => {
  const { name, price } = req.body;
  const { itemId, tableId } = req.params;
  try {
    const itemQuery = await db.query(
      `SELECT oi.id, oi.order_id
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       JOIN tables t ON o.table_id = t.id
       WHERE oi.id = $1 AND o.table_id = $2 AND t.hotel_id = $3 AND o.status = 'active'`,
      [itemId, tableId, req.user.hotel_id]
    );
    if (itemQuery.rows.length === 0) return res.status(404).json({ message: 'Active order item not found' });
    const orderId = itemQuery.rows[0].order_id;

    const updates = [];
    const params = [];
    let idx = 1;
    if (name !== undefined) {
      updates.push(`custom_name = $${idx++}`);
      params.push((name || 'OTHER').trim().toUpperCase());
    }
    if (price !== undefined) {
      if (price === null || String(price).trim() === '') {
        updates.push(`custom_price = NULL`);
      } else {
        const parsedPrice = parseFloat(price);
        if (isNaN(parsedPrice) || parsedPrice < 0) {
          return res.status(400).json({ message: 'Price must be a valid non-negative number' });
        }
        updates.push(`custom_price = $${idx++}`);
        params.push(Number(parsedPrice.toFixed(2)));
      }
    }
    if (updates.length > 0) {
      params.push(itemId);
      await db.query(`UPDATE order_items SET ${updates.join(', ')} WHERE id = $${idx}`, params);
      notifyUpdate(req.user.hotel_id, 'table-update');
    }

    const query2 = `
      SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
             COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
      FROM order_items oi 
      LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
      WHERE oi.order_id = $1 AND oi.quantity > 0
      ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
    `;
    const updatedItems = await db.query(query2, [orderId]);
    res.json({ items: updatedItems.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update custom item' });
  }
});

async function getOrderCancelledItems(orderId) {
  if (!orderId) return [];
  try {
    const res = await db.query(
      'SELECT * FROM cancelled_order_items WHERE order_id = $1 ORDER BY created_at ASC, id ASC',
      [orderId]
    );
    return res.rows || [];
  } catch (err) {
    console.warn('[CANCELLED ORDER ITEMS] Fetch warning:', err.message);
    return [];
  }
}

async function recordCancelledOrderItem({
  hotelId,
  orderId,
  tableId,
  orderItemId = null,
  menuItemId = null,
  itemNumber = null,
  itemName,
  marathiName = null,
  cancelledQuantity,
  originalQuantity = 0,
  cancellationDetails = 'Item removed from order',
  kotWasPrinted = false,
  user
}) {
  if (!orderId || !cancelledQuantity || cancelledQuantity <= 0) return;
  try {
    const cancelledBy = user?.name || (user?.role === 'owner' ? 'Owner' : 'Staff');
    const cleanName = String(itemName || 'Other').trim();
    const cleanDetails = String(cancellationDetails || 'Item removed from order')
      .replace(/\s*\(?\b(?:qty|quantity)\b[^)]*\)?/gi, '')
      .trim() || 'Item removed from order';

    // Combine repeated cancellations of the same item within this order into one entry
    let existingRes;
    if (orderItemId) {
      existingRes = await db.query(
        'SELECT * FROM cancelled_order_items WHERE order_id = $1 AND order_item_id = $2 LIMIT 1',
        [orderId, orderItemId]
      );
    }
    if ((!existingRes || existingRes.rows.length === 0) && menuItemId) {
      existingRes = await db.query(
        'SELECT * FROM cancelled_order_items WHERE order_id = $1 AND menu_item_id = $2 LIMIT 1',
        [orderId, menuItemId]
      );
    }
    if (!existingRes || existingRes.rows.length === 0) {
      existingRes = await db.query(
        'SELECT * FROM cancelled_order_items WHERE order_id = $1 AND LOWER(item_name) = LOWER($2) LIMIT 1',
        [orderId, cleanName]
      );
    }

    if (existingRes && existingRes.rows.length > 0) {
      const existing = existingRes.rows[0];
      const mergedCancelledQty = Number(existing.cancelled_quantity || 0) + Number(cancelledQuantity);
      const mergedOriginalQty = Math.max(Number(existing.original_quantity || 0), Number(originalQuantity || 0));
      const existingPrintedQty = Number(existing.kot_printed_count || 0) > 0 && Number(existing.kot_printed_quantity || 0) === 0
        ? Number(existing.cancelled_quantity || 0)
        : Number(existing.kot_printed_quantity || 0);

      await db.query(
        `UPDATE cancelled_order_items
         SET cancelled_quantity = $1,
             original_quantity = $2,
             cancellation_details = $3,
             kot_was_printed = CASE WHEN $4 = 1 THEN 1 ELSE kot_was_printed END,
             kot_printed_quantity = $5,
             cancelled_by = $6
         WHERE id = $7`,
        [
          mergedCancelledQty,
          mergedOriginalQty,
          cleanDetails,
          kotWasPrinted ? 1 : 0,
          existingPrintedQty,
          cancelledBy,
          existing.id
        ]
      );
      return;
    }

    await db.query(
      `INSERT INTO cancelled_order_items
       (hotel_id, order_id, table_id, order_item_id, menu_item_id, item_number, item_name, marathi_name, cancelled_quantity, original_quantity, cancellation_details, kot_was_printed, kot_printed_quantity, cancelled_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $13)`,
      [
        hotelId,
        orderId,
        tableId,
        orderItemId,
        menuItemId,
        itemNumber || null,
        cleanName,
        marathiName || null,
        cancelledQuantity,
        originalQuantity,
        cleanDetails,
        kotWasPrinted ? 1 : 0,
        cancelledBy
      ]
    );
  } catch (err) {
    console.warn('[CANCELLED ORDER ITEMS] Record warning:', err.message);
  }
}

async function recordCancelledOrder({ hotelId, orderId, tableId, items, kotPrinted = false, reason = '', cancellationType = 'full_order', user }) {
  if (!items || items.length === 0) return;

  const [orderInfoRes, tableInfoRes] = await Promise.all([
    db.query('SELECT kot_sent_at FROM orders WHERE id = $1', [orderId]),
    db.query('SELECT table_number, floor FROM tables WHERE id = $1', [tableId])
  ]);

  const kotSentAt = orderInfoRes.rows[0]?.kot_sent_at;
  const kotStatus = (kotSentAt || kotPrinted) ? 'Printed' : 'Not Printed';
  const billingStatus = 'Not Settled';

  const normalizedItems = items.map(i => ({
    name: i.name || 'Other',
    price: parseFloat(i.price || 0),
    quantity: parseInt(i.quantity || i.qty || 1, 10)
  }));

  const tableNumber = tableInfoRes.rows[0]?.table_number || `Table ${tableId}`;
  const floor = tableInfoRes.rows[0]?.floor || 'Floor 1';
  const cancelledBy = user?.name || (user?.role === 'owner' ? 'Owner' : 'Staff');
  const orderNumber = `ORD-${orderId}`;

  // Combine multiple item cancellations on the same order into one record, merging quantities per item
  const existingCancelRes = await db.query(
    'SELECT * FROM cancelled_orders WHERE hotel_id = $1 AND order_number = $2 ORDER BY id DESC LIMIT 1',
    [hotelId, orderNumber]
  );

  if (existingCancelRes.rows.length > 0) {
    const existingRow = existingCancelRes.rows[0];
    let mergedItems = [];
    try {
      mergedItems = JSON.parse(existingRow.items_json || '[]');
    } catch (_) {}

    for (const incoming of normalizedItems) {
      const match = mergedItems.find(
        m => String(m.name || '').trim().toLowerCase() === String(incoming.name || '').trim().toLowerCase()
          && parseFloat(m.price || 0) === parseFloat(incoming.price || 0)
      );
      if (match) {
        match.quantity = parseInt(match.quantity || 0, 10) + incoming.quantity;
      } else {
        mergedItems.push({ ...incoming });
      }
    }

    const totalQty = mergedItems.reduce((sum, i) => sum + parseInt(i.quantity || 0, 10), 0);
    const totalAmount = mergedItems.reduce((sum, i) => sum + (parseFloat(i.price || 0) * parseInt(i.quantity || 0, 10)), 0);
    const nextKotStatus = (existingRow.kot_status === 'Printed' || kotStatus === 'Printed') ? 'Printed' : 'Not Printed';

    await db.query(
      `UPDATE cancelled_orders
       SET items_json = $1,
           total_quantity = $2,
           total_amount = $3,
           kot_status = $4,
           cancelled_by = $5,
           cancellation_type = $6,
           cancellation_reason = CASE WHEN $7 != '' THEN $7 ELSE cancellation_reason END,
           cancel_date = CURRENT_TIMESTAMP
       WHERE id = $8`,
      [JSON.stringify(mergedItems), totalQty, totalAmount, nextKotStatus, cancelledBy, cancellationType, reason || '', existingRow.id]
    );
    return;
  }

  const totalQty = normalizedItems.reduce((sum, i) => sum + i.quantity, 0);
  const totalAmount = normalizedItems.reduce((sum, i) => sum + (i.price * i.quantity), 0);

  await db.query(
    `INSERT INTO cancelled_orders 
     (hotel_id, order_number, table_id, table_number, floor, cancelled_by, items_json, total_quantity, total_amount, cancellation_reason, kot_status, billing_status, cancellation_type)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      hotelId,
      orderNumber,
      tableId,
      tableNumber,
      floor,
      cancelledBy,
      JSON.stringify(normalizedItems),
      totalQty,
      totalAmount,
      reason,
      kotStatus,
      billingStatus,
      cancellationType
    ]
  );
}

// Update item quantity
router.put('/:tableId/order/items/:itemId', auth, async (req, res) => {
  const { quantity } = req.body;
  const { itemId, tableId } = req.params;
  try {
    const itemQuery = await db.query(
      `SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity,
              COALESCE(oi.custom_name, mi.name, 'Other') as name,
              mi.marathi_name, mi.item_number,
              COALESCE(oi.custom_price, mi.price, 0) as price
       FROM order_items oi
       LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
       WHERE oi.id = $1`,
      [itemId]
    );
    if (itemQuery.rows.length === 0) return res.status(404).json({ message: 'Item not found' });
    
    const itemRow = itemQuery.rows[0];
    const orderId = itemRow.order_id;
    const oldQty = parseInt(itemRow.quantity || 0, 10);
    const newQty = Math.max(0, parseInt(quantity || 0, 10));
    const currentMax = itemRow.max_quantity || 0;
    const newMax = Math.max(currentMax, newQty);

    await db.query(
      `UPDATE order_items
       SET quantity = $1,
           max_quantity = $2,
           custom_price = CASE WHEN $1 = 0 THEN NULL ELSE custom_price END
       WHERE id = $3`,
      [newQty, newMax, itemId]
    );

    if (newQty < oldQty) {
      const removedQty = oldQty - newQty;
      const detailsText = 'Item removed from order';
      await Promise.all([
        recordCancelledOrder({
          hotelId: req.user.hotel_id,
          orderId,
          tableId,
          items: [{ name: itemRow.name, price: itemRow.price, quantity: removedQty }],
          kotPrinted: (itemRow.printed_quantity || 0) > 0,
          reason: 'Item removed from order',
          cancellationType: 'item_removal',
          user: req.user
        }),
        recordCancelledOrderItem({
          hotelId: req.user.hotel_id,
          orderId,
          tableId,
          orderItemId: itemRow.id,
          menuItemId: itemRow.menu_item_id,
          itemNumber: itemRow.item_number,
          itemName: itemRow.name,
          marathiName: itemRow.marathi_name,
          cancelledQuantity: removedQty,
          originalQuantity: Math.max(currentMax, oldQty),
          cancellationDetails: detailsText,
          kotWasPrinted: (itemRow.printed_quantity || 0) > 0,
          user: req.user
        })
      ]);
    }

    let orderDeleted = false;
    if (newQty === 0) {
      const remainingRes = await db.query('SELECT COALESCE(SUM(quantity), 0) as total_qty FROM order_items WHERE order_id = $1', [orderId]);
      const totalActiveQty = parseInt(remainingRes.rows[0].total_qty || 0, 10);
      if (totalActiveQty === 0) {
        await db.query("UPDATE orders SET status = 'cancelled' WHERE id = $1", [orderId]);
        orderDeleted = true;
      }
    }

    notifyUpdate(req.user.hotel_id, 'table-update');

    if (orderDeleted) {
      return res.json({ items: [], cancelledItems: [], order_deleted: true });
    }

    const query2 = `
      SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
             COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
      FROM order_items oi 
      LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
      WHERE oi.order_id = $1 AND oi.quantity > 0
      ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
    `;
    const [updatedItems, cancelledItems] = await Promise.all([
      db.query(query2, [orderId]),
      getOrderCancelledItems(orderId)
    ]);
    res.json({ items: updatedItems.rows, cancelledItems, order_deleted: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Update failed' });
  }
});

// Update item notes
router.put('/:tableId/order/items/:itemId/notes', auth, async (req, res) => {
  const { notes } = req.body;
  const { itemId, tableId } = req.params;
  try {
    const orderRes = await db.query(`SELECT id FROM orders WHERE table_id = $1 AND status = 'active'`, [tableId]);
    const activeOrderId = orderRes.rows[0]?.id;
    let itemQuery = await db.query(`SELECT id, order_id FROM order_items WHERE id = $1`, [itemId]);
    if (itemQuery.rows.length === 0 && activeOrderId) {
      itemQuery = await db.query(`SELECT id, order_id FROM order_items WHERE order_id = $1 AND (menu_item_id = $2 OR id = $2)`, [activeOrderId, itemId]);
    }
    if (itemQuery.rows.length === 0) return res.status(404).json({ message: 'Item not found' });
    const resolvedId = itemQuery.rows[0].id;
    const orderId = itemQuery.rows[0].order_id;

    await db.query(`UPDATE order_items SET notes = $1 WHERE id = $2`, [notes || '', resolvedId]);
    notifyUpdate(req.user.hotel_id, 'table-update');

    const query2 = `
      SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
             COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
      FROM order_items oi 
      LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
      WHERE oi.order_id = $1 AND oi.quantity > 0
      ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
    `;
    const updatedItems = await db.query(query2, [orderId]);
    res.json({ items: updatedItems.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update item notes' });
  }
});

// Update entire order items sequence
router.put('/:tableId/order/sequence', auth, async (req, res) => {
  const { itemIds } = req.body;
  const { tableId } = req.params;
  try {
    if (!Array.isArray(itemIds) || itemIds.length === 0) {
      return res.status(400).json({ message: 'Invalid item IDs array' });
    }
    for (let index = 0; index < itemIds.length; index++) {
      await db.query(`UPDATE order_items SET sequence = $1 WHERE id = $2`, [index + 1, itemIds[index]]);
    }
    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json({ success: true });
  } catch (err) {
    console.error('Sequence update error:', err);
    res.status(500).json({ message: 'Failed to update item sequence' });
  }
});

// Delete item
router.delete('/:tableId/order/items/:itemId', auth, async (req, res) => {
  const { itemId, tableId } = req.params;
  
  try {
    const itemCheck = await db.query(
      `SELECT oi.id, oi.order_id, oi.menu_item_id, oi.printed_quantity, oi.quantity, oi.max_quantity,
              COALESCE(oi.custom_name, mi.name, 'Other') as name,
              mi.marathi_name, mi.item_number,
              COALESCE(oi.custom_price, mi.price, 0) as price
       FROM order_items oi
       LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
       WHERE oi.id = $1`,
      [itemId]
    );
    
    if (itemCheck.rows.length === 0) {
      const orderCheck = await db.query('SELECT id FROM orders WHERE table_id = $1 AND status = $2', [tableId, 'active']);
      if (orderCheck.rows.length === 0) return res.json({ items: [], cancelledItems: [], order_deleted: true });
      
      const [currentItems, cancelledItems] = await Promise.all([
        db.query(`
          SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
                 COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
          FROM order_items oi 
          LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
          WHERE oi.order_id = $1 AND oi.quantity > 0 ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
        `, [orderCheck.rows[0].id]),
        getOrderCancelledItems(orderCheck.rows[0].id)
      ]);
      return res.json({ items: currentItems.rows, cancelledItems, order_deleted: false });
    }

    const itemRow = itemCheck.rows[0];
    const orderId = itemRow.order_id;
    const removedQty = parseInt(itemRow.quantity || 0, 10);

    await db.query('UPDATE order_items SET quantity = 0, custom_price = NULL WHERE id = $1', [itemId]);

    if (removedQty > 0) {
      await Promise.all([
        recordCancelledOrder({
          hotelId: req.user.hotel_id,
          orderId,
          tableId,
          items: [{ name: itemRow.name, price: itemRow.price, quantity: removedQty }],
          kotPrinted: (itemRow.printed_quantity || 0) > 0,
          reason: 'Item removed from order',
          cancellationType: 'item_removal',
          user: req.user
        }),
        recordCancelledOrderItem({
          hotelId: req.user.hotel_id,
          orderId,
          tableId,
          orderItemId: itemRow.id,
          menuItemId: itemRow.menu_item_id,
          itemNumber: itemRow.item_number,
          itemName: itemRow.name,
          marathiName: itemRow.marathi_name,
          cancelledQuantity: removedQty,
          originalQuantity: Math.max(parseInt(itemRow.max_quantity || 0, 10), removedQty),
          cancellationDetails: 'Item removed from order',
          kotWasPrinted: (itemRow.printed_quantity || 0) > 0,
          user: req.user
        })
      ]);
    }

    const remainingRes = await db.query('SELECT COALESCE(SUM(quantity), 0) as total_qty FROM order_items WHERE order_id = $1', [orderId]);
    const totalActiveQty = parseInt(remainingRes.rows[0].total_qty || 0, 10);

    let isOrderCleared = false;
    if (totalActiveQty === 0) {
      const updateOrderRes = await db.query("UPDATE orders SET status = 'cancelled' WHERE id = $1 RETURNING id", [orderId]);
      if (updateOrderRes.rows.length > 0) {
        isOrderCleared = true;
      }
    }
    
    if (isOrderCleared || totalActiveQty === 0) {
      notifyUpdate(req.user.hotel_id, 'table-update');
      return res.json({ items: [], cancelledItems: [], order_deleted: true });
    }

    const [updatedItems, cancelledItems] = await Promise.all([
      db.query(`
        SELECT oi.id, oi.order_id, oi.menu_item_id, oi.quantity, oi.printed_quantity, oi.max_quantity, oi.is_manual, oi.custom_name, oi.custom_price, oi.notes, oi.sequence,
               COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
        FROM order_items oi 
        LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
        WHERE oi.order_id = $1 AND oi.quantity > 0 ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
      `, [orderId]),
      getOrderCancelledItems(orderId)
    ]);

    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json({ items: updatedItems.rows, cancelledItems, order_deleted: false });

  } catch (err) {
    console.error('Delete error:', err);
    res.status(500).json({ message: 'Removal failed' });
  }
});

// Explicit Clear Table / Cancel Order endpoint
router.post('/:tableId/clear-order', auth, async (req, res) => {
  const { tableId } = req.params;
  const { reason } = req.body;

  try {
    const orderRes = await db.query(`SELECT id FROM orders WHERE table_id = $1 AND status = 'active'`, [tableId]);
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ message: 'No active order to clear' });
    }
    const orderId = orderRes.rows[0].id;

    const itemsRes = await db.query(`
      SELECT oi.quantity, oi.printed_quantity,
             COALESCE(oi.custom_name, mi.name, 'Other') as name, COALESCE(oi.custom_price, mi.price, 0) as price
      FROM order_items oi
      LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
      WHERE oi.order_id = $1 AND oi.quantity > 0
    `, [orderId]);

    if (itemsRes.rows.length > 0) {
      const hasPrintedItem = itemsRes.rows.some(i => (i.printed_quantity || 0) > 0);
      await recordCancelledOrder({
        hotelId: req.user.hotel_id,
        orderId,
        tableId,
        items: itemsRes.rows.map(i => ({ name: i.name, price: i.price, quantity: i.quantity })),
        kotPrinted: hasPrintedItem,
        reason: reason || 'Table Cleared by user',
        cancellationType: 'full_order',
        user: req.user
      });
    }

    await db.query("UPDATE orders SET status = 'cancelled' WHERE id = $1", [orderId]);
    notifyUpdate(req.user.hotel_id, 'table-update');

    res.json({ success: true, message: 'Table cleared and cancelled order recorded successfully' });
  } catch (err) {
    console.error('[CLEAR ORDER ROUTE ERROR]', err);
    res.status(500).json({ message: 'Failed to clear order', error: err.message });
  }
});

// Generate Bill
router.post('/:tableId/bill', auth, async (req, res) => {
  const { tableId } = req.params;
  const { discount_percentage, discount_type, discount_amount, discount_value, selected_discount_item_ids, notes, parcel_charges } = req.body;
  
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const [hotelRes, tableRes, orderRes] = await Promise.all([
      client.query('SELECT name, phone, location, gst_percentage, cgst_percentage, sgst_percentage, billing_method FROM hotels WHERE id = $1', [req.user.hotel_id]),
      client.query('SELECT table_number FROM tables WHERE id = $1', [tableId]),
      client.query(`
        SELECT o.id as order_id, oi.id, oi.id as oi_id, oi.menu_item_id, oi.quantity, oi.notes, oi.sequence,
               COALESCE(oi.custom_name, mi.name, 'Other') as name, mi.marathi_name, COALESCE(oi.custom_price, mi.price, 0) as price, mi.item_number
        FROM orders o
        JOIN order_items oi ON oi.order_id = o.id
        LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id
        WHERE o.table_id = $1 AND o.status = 'active' AND oi.quantity > 0
        ORDER BY COALESCE(oi.sequence, 0) ASC, oi.created_at ASC
      `, [tableId])
    ]);

    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'No active order' });
    }
    
    const orderId = orderRes.rows[0].order_id;
    const gstRate = parseFloat(hotelRes.rows[0].gst_percentage || 0);
    const cgstRate = parseFloat(hotelRes.rows[0].cgst_percentage || 0);
    const sgstRate = parseFloat(hotelRes.rows[0].sgst_percentage || 0);

    const subtotal = orderRes.rows.reduce((sum, item) => sum + (parseFloat(item.price) * parseInt(item.quantity)), 0);
    const gst = Number(((subtotal * gstRate) / 100).toFixed(2));
    const cgst = Number(((subtotal * cgstRate) / 100).toFixed(2));
    const sgst = Number(((subtotal * sgstRate) / 100).toFixed(2));
    const initialTotal = subtotal + gst + cgst + sgst;

    const discType = discount_type === 'amount' ? 'amount' : 'percentage';
    let discountAmount = 0;
    let discountPct = 0;

    let targetBaseTotal = initialTotal;
    if (Array.isArray(selected_discount_item_ids)) {
      if (selected_discount_item_ids.length > 0) {
        const selectedSet = new Set(selected_discount_item_ids.map(id => String(id)));
        const selectedSubtotal = orderRes.rows.reduce((sum, item) => {
          const idStr = String(item.id || item.oi_id || '');
          const menuIdStr = item.menu_item_id ? String(item.menu_item_id) : '';
          if (selectedSet.has(idStr) || (menuIdStr && selectedSet.has(menuIdStr))) {
            return sum + (parseFloat(item.price) * parseInt(item.quantity));
          }
          return sum;
        }, 0);
        targetBaseTotal = selectedSubtotal * (1 + (gstRate + cgstRate + sgstRate) / 100);
      } else {
        targetBaseTotal = 0;
      }
    }

    if (discType === 'amount') {
      const rawAmt = parseFloat(discount_amount !== undefined ? discount_amount : (discount_value !== undefined ? discount_value : 0)) || 0;
      discountAmount = Math.min(targetBaseTotal, Math.max(0, rawAmt));
      discountPct = targetBaseTotal > 0 ? Number(((discountAmount / targetBaseTotal) * 100).toFixed(2)) : 0;
    } else {
      discountPct = Math.max(0, Math.min(100, parseFloat(discount_percentage !== undefined ? discount_percentage : discount_value) || 0));
      discountAmount = Number((targetBaseTotal * (discountPct / 100)).toFixed(2));
    }

    // Reverse any prior inventory SALE transactions for this order if re-generating an unpaid bill
    const existingUnpaidBillRes = await client.query(
      `SELECT id, bill_number, parcel_charges FROM bills WHERE order_id = $1 AND (is_paid = 0 OR is_paid IS FALSE) ORDER BY id DESC LIMIT 1`,
      [orderId]
    );

    const isParcelTable = String(tableRes.rows[0]?.table_number || '').toLowerCase().includes('parcel');
    const existingParcelCharges = Number(existingUnpaidBillRes.rows[0]?.parcel_charges || 0);
    const parcelCharges = isParcelTable
      ? Math.max(0, Number((parseFloat(parcel_charges !== undefined ? parcel_charges : existingParcelCharges) || 0).toFixed(2)))
      : 0;

    const unroundedTotal = Math.max(0, Number((Math.max(0, initialTotal - discountAmount) + parcelCharges).toFixed(2)));
    const finalAmount = Math.ceil(unroundedTotal);
    let roundOff = Number((finalAmount - unroundedTotal).toFixed(2));
    if (roundOff < 0.001 || roundOff >= 1) {
      roundOff = 0;
    }

    if (existingUnpaidBillRes.rows.length > 0) {
      const oldSaleTxs = await client.query(
        `SELECT id, inventory_item_id, quantity
         FROM stock_transactions
         WHERE hotel_id = $1 AND reference_type = 'orders' AND reference_id = $2 AND transaction_type = 'SALE'`,
        [req.user.hotel_id, orderId]
      );
      if (oldSaleTxs.rows.length > 0) {
        const inventoryRepository = require('../repositories/inventoryRepository');
        for (const tx of oldSaleTxs.rows) {
          await inventoryRepository.updateStock(req.user.hotel_id, tx.inventory_item_id, -Number(tx.quantity), client);
        }
        await client.query(
          `DELETE FROM stock_transactions
           WHERE hotel_id = $1 AND reference_type = 'orders' AND reference_id = $2 AND transaction_type = 'SALE'`,
          [req.user.hotel_id, orderId]
        );
      }
    }

    // Deduct stock from inventory for standard menu items
    await inventoryService.deductStockForOrder(orderId, req.user.hotel_id, client);

    let billRes;
    if (existingUnpaidBillRes.rows.length > 0) {
      const existingBill = existingUnpaidBillRes.rows[0];
      billRes = await client.query(
        `UPDATE bills
         SET total_amount = $1, gst = $2, cgst = $3, sgst = $4, round_off = $5, parcel_charges = $6, final_amount = $7,
             discount_percentage = $8, discount_type = $9, discount_amount = $10, notes = $11
         WHERE id = $12 RETURNING *`,
        [subtotal, gst, cgst, sgst, roundOff, parcelCharges, finalAmount, discountPct, discType, discountAmount, notes || '', existingBill.id]
      );
    } else {
      // Calculate daily sequential bill number (1 to N) for this hotel and business date (2 AM reset)
      let nextBillNumber = 1;
      try {
        const businessDate = getCurrentBusinessDate();
        const numRes = await client.query(
          `SELECT COALESCE(MAX(b.bill_number), 0) + 1 AS next_bill_no
           FROM bills b
           JOIN orders o ON b.order_id = o.id
           LEFT JOIN tables t ON o.table_id = t.id
           LEFT JOIN rooms r ON o.room_id = r.id
           WHERE (t.hotel_id = $1 OR r.hotel_id = $1)
             AND ${businessDateSql('b.created_at')} = date($2)`,
          [req.user.hotel_id, businessDate]
        );
        if (numRes.rows.length > 0 && numRes.rows[0].next_bill_no) {
          nextBillNumber = parseInt(numRes.rows[0].next_bill_no, 10);
        }
      } catch (numErr) {
        console.warn('[TABLE BILL] Daily bill number calculation note:', numErr.message);
      }

      billRes = await client.query(
        `INSERT INTO bills (order_id, total_amount, gst, cgst, sgst, round_off, parcel_charges, final_amount, discount_percentage, discount_type, discount_amount, notes, bill_number) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
        [orderId, subtotal, gst, cgst, sgst, roundOff, parcelCharges, finalAmount, discountPct, discType, discountAmount, notes || '', nextBillNumber]
      );
    }

    // Keep orders.status = 'active' so table remains occupied until Payment Received is explicitly clicked
    await client.query('COMMIT');

    const responsePayload = {
      ...billRes.rows[0],
      discount_type: discType,
      discount_amount: discountAmount,
      discount_percentage: discountPct,
      subtotal: subtotal,
      parcel_charges: parcelCharges,
      total_amount: finalAmount,
      gst_percentage: gstRate,
      cgst_percentage: cgstRate,
      sgst_percentage: sgstRate,
      cgst: cgst,
      sgst: sgst,
      round_off: roundOff,
      items: orderRes.rows,
      notes: notes || '',
      hotel_name: hotelRes.rows[0].name,
      hotel_phone: hotelRes.rows[0].phone,
      hotel_location: hotelRes.rows[0].location
    };

    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json(responsePayload);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    if (err.message && err.message.includes('Insufficient stock')) {
      res.status(400).json({ message: `Ingredients added to this dish in inventory are not enough to make this dish. ${err.message}` });
    } else {
      res.status(500).json({ message: 'Billing error', error: err.message });
    }
  } finally {
    client.release();
  }
});

// Update Parcel Charges on an unpaid Parcel Counter bill
router.put('/:tableId/bill/:billId/parcel-charges', auth, async (req, res) => {
  const { tableId, billId } = req.params;
  const rawCharges = req.body?.parcel_charges;
  const parsedCharges = Number((Math.max(0, parseFloat(rawCharges || 0) || 0)).toFixed(2));

  try {
    const checkRes = await db.query(
      `SELECT b.*, t.table_number, t.hotel_id
       FROM bills b
       JOIN orders o ON b.order_id = o.id
       JOIN tables t ON o.table_id = t.id
       WHERE b.id = $1 AND t.id = $2 AND t.hotel_id = $3`,
      [billId, tableId, req.user.hotel_id]
    );
    if (checkRes.rows.length === 0) {
      return res.status(404).json({ message: 'Bill not found' });
    }
    const row = checkRes.rows[0];
    if (!String(row.table_number || '').toLowerCase().includes('parcel')) {
      return res.status(400).json({ message: 'Parcel charges are only available for Parcel Counter' });
    }
    if (row.is_paid) {
      return res.status(400).json({ message: 'Cannot update parcel charges on a paid bill' });
    }

    const subtotal = Number(row.total_amount || 0);
    const gst = Number(row.gst || 0);
    const cgst = Number(row.cgst || 0);
    const sgst = Number(row.sgst || 0);
    const discountAmount = Number(row.discount_amount || 0);
    const baseAfterDiscount = Math.max(0, Number(((subtotal + gst + cgst + sgst) - discountAmount).toFixed(2)));
    const unroundedTotal = Number((baseAfterDiscount + parsedCharges).toFixed(2));
    const finalAmount = Math.ceil(unroundedTotal);
    let roundOff = Number((finalAmount - unroundedTotal).toFixed(2));
    if (roundOff < 0.001 || roundOff >= 1) {
      roundOff = 0;
    }

    const updatedRes = await db.query(
      `UPDATE bills
       SET parcel_charges = $1, round_off = $2, final_amount = $3
       WHERE id = $4
       RETURNING *`,
      [parsedCharges, roundOff, finalAmount, billId]
    );

    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json({
      ...updatedRes.rows[0],
      subtotal,
      parcel_charges: parsedCharges,
      round_off: roundOff,
      final_amount: finalAmount,
      total_amount: finalAmount
    });
  } catch (err) {
    console.error('[PARCEL CHARGES UPDATE ERROR]', err);
    res.status(500).json({ message: 'Failed to update parcel charges' });
  }
});

// Rollback/Cancel Bill (Return to active order)
router.delete('/:tableId/bill/:billId', auth, async (req, res) => {
  const { billId } = req.params;
  try {
    const billCheck = await db.query('SELECT order_id FROM bills WHERE id = $1', [billId]);
    if (billCheck.rows.length === 0) return res.status(404).json({ message: 'Bill not found' });
    const orderId = billCheck.rows[0].order_id;

    // Revert any inventory SALE deductions made when this unpaid bill was generated
    try {
      const oldSaleTxs = await db.query(
        `SELECT id, inventory_item_id, quantity
         FROM stock_transactions
         WHERE hotel_id = $1 AND reference_type = 'orders' AND reference_id = $2 AND transaction_type = 'SALE'`,
        [req.user.hotel_id, orderId]
      );
      if (oldSaleTxs.rows.length > 0) {
        const inventoryRepository = require('../repositories/inventoryRepository');
        for (const tx of oldSaleTxs.rows) {
          await inventoryRepository.updateStock(req.user.hotel_id, tx.inventory_item_id, -Number(tx.quantity));
        }
        await db.query(
          `DELETE FROM stock_transactions
           WHERE hotel_id = $1 AND reference_type = 'orders' AND reference_id = $2 AND transaction_type = 'SALE'`,
          [req.user.hotel_id, orderId]
        );
      }
    } catch (invErr) {
      console.warn('[ROLLBACK BILL INVENTORY NOTE]:', invErr.message);
    }
    
    await db.query('DELETE FROM bills WHERE id = $1', [billId]);
    await db.query("UPDATE orders SET status = 'active' WHERE id = $1", [orderId]);
    notifyUpdate(req.user.hotel_id, 'table-update');
    
    res.json({ message: 'Bill rolled back, order is active again' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Rollback failed' });
  }
});

// Send notification
router.post('/:tableId/bill/send', auth, async (req, res) => {
  const { method, customerPhone, billId } = req.body;
  
  try {
     const hotelRes = await db.query('SELECT name FROM hotels WHERE id = $1', [req.user.hotel_id]);
     const hotelName = hotelRes.rows[0].name;

     const billRes = await db.query('SELECT * FROM bills WHERE id = $1', [billId]);
     const bill = billRes.rows[0];

     const itemsRes = await db.query(
        `SELECT COALESCE(oi.custom_name, mi.name, 'Other') as name, oi.quantity 
         FROM order_items oi 
         LEFT JOIN menu_items mi ON oi.menu_item_id = mi.id 
         WHERE oi.order_id = $1 AND oi.quantity > 0`,
        [bill.order_id]
     );
     const items = itemsRes.rows;

     let msg = `*--- ${hotelName.toUpperCase()} ---*\n`;
     msg += `Bill #${billId}\n`;
     items.forEach(i => msg += `${i.name} x ${i.quantity}\n`);
     msg += `Total: ₹${bill.final_amount}\n`;
     msg += `Thanks for visiting!`;

      if (method === 'whatsapp') {
         console.log(`[Notification] WhatsApp link generated for ${customerPhone}.`);
      }

      res.json({ success: true, message: `Invoice processed via ${method.toUpperCase()}` });
  } catch (err) {
     console.error(err);
     res.status(500).json({ message: 'Error dispatching invoice' });
  }
});

// Delete table
router.delete('/:id', auth, async (req, res) => {
  const { id } = req.params;
  try {
    const tblRes = await db.query('SELECT floor FROM tables WHERE id = $1 AND hotel_id = $2', [id, req.user.hotel_id]);
    const floorName = tblRes.rows[0]?.floor;

    await db.query('DELETE FROM tables WHERE id = $1 AND hotel_id = $2', [id, req.user.hotel_id]);

    if (floorName && floorName !== 'Counter') {
      const remRes = await db.query('SELECT COUNT(*) as cnt FROM tables WHERE hotel_id = $1 AND floor = $2', [req.user.hotel_id, floorName]);
      if (parseInt(remRes.rows[0]?.cnt || 0, 10) === 0) {
        await db.query('DELETE FROM table_sections WHERE hotel_id = $1 AND section_name = $2', [req.user.hotel_id, floorName]);
      }
    }
    res.json({ message: 'Table deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Delete failed' });
  }
});

// Mark bill as paid
router.put('/bill/:billId/pay', auth, async (req, res) => {
  const { billId } = req.params;
  const { method, cash_amount, online_amount } = req.body || {};
  try {
     let cashVal = parseFloat(cash_amount || 0);
     let onlineVal = parseFloat(online_amount || 0);
     if (method === 'cash') {
       const bRes = await db.query('SELECT final_amount FROM bills WHERE id = $1', [billId]);
       cashVal = parseFloat(bRes.rows[0]?.final_amount || 0);
       onlineVal = 0;
     } else if (method === 'upi' || method === 'online') {
       const bRes = await db.query('SELECT final_amount FROM bills WHERE id = $1', [billId]);
       onlineVal = parseFloat(bRes.rows[0]?.final_amount || 0);
       cashVal = 0;
     }

     const result = await db.query(
        'UPDATE bills SET is_paid = true, payment_method = $1, cash_amount = $2, online_amount = $3 WHERE id = $4 RETURNING *',
        [method || 'cash', cashVal, onlineVal, billId]
     );
     if (result.rows.length === 0) return res.status(404).json({ message: 'Bill record not found' });
     if (result.rows[0].order_id) {
       await db.query("UPDATE orders SET status = 'completed' WHERE id = $1", [result.rows[0].order_id]);
     }
     notifyUpdate(req.user.hotel_id, 'table-update');
     res.json({ success: true, bill: result.rows[0] });
  } catch (err) {
     console.error(err);
     res.status(500).json({ message: 'Error updating payment status' });
  }
});

// Swap table (Transfer active order)
router.post('/:tableId/swap', auth, async (req, res) => {
  const { tableId } = req.params;
  const { targetTableId } = req.body;
  
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    
    const sourceOrder = await client.query('SELECT id FROM orders WHERE table_id = $1 AND status = $2', [tableId, 'active']);
    if (sourceOrder.rows.length === 0) return res.status(400).json({ message: 'No active order to swap' });
    
    const targetOrder = await client.query('SELECT id FROM orders WHERE table_id = $1 AND status = $2', [targetTableId, 'active']);
    if (targetOrder.rows.length > 0) return res.status(400).json({ message: 'Target table is busy' });

    await client.query('UPDATE orders SET table_id = $1 WHERE id = $2', [targetTableId, sourceOrder.rows[0].id]);
    
    await client.query('COMMIT');
    notifyUpdate(req.user.hotel_id, 'table-update');
    res.json({ message: 'Table successfully swapped' });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ message: 'Swap failed' });
  } finally {
    client.release();
  }
});

module.exports = router;
