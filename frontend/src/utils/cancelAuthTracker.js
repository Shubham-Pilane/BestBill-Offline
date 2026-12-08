// Tracks per-table Cancel Order password unlock state until the table is cleared.
// Keyed by String(tableId) -> { orderId: number | null }

const unlockedTables = new Map();

export function isTableCancelUnlocked(tableId, activeOrderId = null) {
  if (tableId === undefined || tableId === null) return false;
  const key = String(tableId);
  const entry = unlockedTables.get(key);
  if (!entry) return false;

  if (entry.orderId && activeOrderId && Number(entry.orderId) !== Number(activeOrderId)) {
    unlockedTables.delete(key);
    return false;
  }

  return true;
}

export function unlockTableCancelAuth(tableId, orderId = null) {
  if (tableId === undefined || tableId === null) return;
  const key = String(tableId);
  unlockedTables.set(key, { orderId: orderId ? Number(orderId) : null });
}

export function clearTableCancelAuth(tableId) {
  if (tableId === undefined || tableId === null) return;
  unlockedTables.delete(String(tableId));
}

export function syncTablesCancelAuth(tables) {
  if (!Array.isArray(tables)) return;
  for (const t of tables) {
    if (!t || t.id === undefined || t.id === null) continue;
    const key = String(t.id);
    const entry = unlockedTables.get(key);
    if (!entry) continue;

    if (!t.active_order_id) {
      unlockedTables.delete(key);
    } else if (!entry.orderId) {
      entry.orderId = Number(t.active_order_id);
    } else if (Number(entry.orderId) !== Number(t.active_order_id)) {
      unlockedTables.delete(key);
    }
  }
}

export function clearAllCancelAuth() {
  unlockedTables.clear();
}
