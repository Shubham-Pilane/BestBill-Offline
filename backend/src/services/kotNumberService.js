const db = require('../db/db');

let kotLockPromise = Promise.resolve();

function getLocalDateString(d = new Date()) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Atomically generates and persists the next daily sequential KOT number (1..N)
 * for a given hotel and local date, resetting automatically each day.
 */
function generateNextKotNumber({ hotelId, orderId = null, tableName = '', waiterName = '', date = new Date() }) {
  const task = async () => {
    const kotDate = getLocalDateString(date);
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const numRes = await client.query(
        'SELECT COALESCE(MAX(kot_number), 0) + 1 AS next_kot_no FROM kot_logs WHERE hotel_id = $1 AND kot_date = $2',
        [hotelId, kotDate]
      );
      const nextKotNo = parseInt(numRes.rows[0]?.next_kot_no || 1, 10);

      await client.query(
        `INSERT INTO kot_logs (hotel_id, order_id, kot_number, kot_date, table_name, waiter_name)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [hotelId, orderId, nextKotNo, kotDate, String(tableName || ''), String(waiterName || '')]
      );

      await client.query('COMMIT');
      return nextKotNo;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}
      throw err;
    } finally {
      client.release();
    }
  };

  const result = kotLockPromise.then(task, task);
  kotLockPromise = result.catch(() => {});
  return result;
}

module.exports = {
  getLocalDateString,
  generateNextKotNumber
};
