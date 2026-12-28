const { getIO } = require('../socket');
const printFormatter = require('./printFormatter');
const printerManager = require('./printerManager');
const configManager = require('../config/configManager');

/**
 * Service to generate print payloads and spool them directly to local printers and remote socket rooms.
 */
class PrintService {
  /**
   * Resolves per-printer paper size from config.json, falling back to payload or 80mm default.
   * @param {string} printerKey - 'billing' | 'kitchen'
   * @param {object} payload - the print job payload
   * @returns {string} '58mm' or '80mm'
   */
  _resolvePaperSize(printerKey, payload) {
    try {
      const config = configManager.getConfig();
      let printerCfg = config.printers?.[printerKey];
      if (printerKey === 'kitchen' && printerCfg?.sameAsBilling && !printerCfg?.paperSize) {
        printerCfg = config.printers?.billing;
      }
      if (printerCfg?.paperSize) return printerCfg.paperSize;
    } catch (e) { /* fallback */ }
    return payload.printerSize || '80mm';
  }

  /**
   * Resolves per-printer character limit from config.json, falling back to 42.
   */
  _resolveCharLimit(printerKey, payload, paperSize) {
    if (paperSize === '58mm') return 31;
    try {
      const config = configManager.getConfig();
      let printerCfg = config.printers?.[printerKey];
      if (printerKey === 'kitchen' && printerCfg?.sameAsBilling && !printerCfg?.charLimit) {
        printerCfg = config.printers?.billing;
      }
      if (printerCfg?.charLimit) return Number(printerCfg.charLimit);
    } catch (e) { /* fallback */ }
    return 42; // default
  }

  /**
   * Resolves centralized printer font size ('small' | 'medium' | 'large') from config.json.
   */
  _resolveFontSize(payload) {
    if (payload?.printFontSize) {
      const normalized = String(payload.printFontSize).toLowerCase();
      if (['small', 'medium', 'large'].includes(normalized)) return normalized;
    }
    try {
      const config = configManager.getConfig();
      const raw = String(config.printerFontSize || 'small').toLowerCase();
      if (['small', 'medium', 'large'].includes(raw)) return raw;
    } catch (e) { /* fallback */ }
    return 'small';
  }

  /**
   * Spools a print job to both the local physical printer queue and remote socket clients.
   * @param {number|string} hotelId 
   * @param {object} payload 
   * @returns {boolean}
   */
  emitPrintJob(hotelId, payload) {
    try {
      const printFontSize = this._resolveFontSize(payload);

      // 1. Broadcast over WebSockets (for secondary agents or network dashboards)
      const io = getIO();
      if (io) {
        const roomName = `hotel-${hotelId}`;
        console.log(`[PRINT SERVICE] Broadcasting print-job (${payload.type}) to socket room: ${roomName}`);
        io.to(roomName).emit('print-job', { ...payload, printFontSize });
      }

      // 2. Direct Offline Physical Printing
      // Bypasses network delays and prints instantly to the local thermal printer connected to the host PC!
      console.log(`[PRINT SERVICE] Spooling physical print job locally: [${payload.type}] (fontSize=${printFontSize})`);
      if (payload.type === 'KOT') {
        // Resolve per-printer paper size from config (kitchen printer)
        const paperSize = this._resolvePaperSize('kitchen', payload);
        const charLimit = this._resolveCharLimit('kitchen', payload, paperSize);
        const binaryBuffer = printFormatter.formatKOT({ ...payload, printerSize: paperSize, charLimit, printFontSize });
        printerManager.queueJob({ type: 'KOT', payload: binaryBuffer });
      } else if (payload.type === 'FINAL_BILL') {
        // Resolve per-printer paper size from config (billing printer)
        const paperSize = this._resolvePaperSize('billing', payload);
        const charLimit = this._resolveCharLimit('billing', payload, paperSize);
        const binaryBuffer = printFormatter.formatBill({ ...payload, printerSize: paperSize, charLimit, printFontSize });
        printerManager.queueJob({ type: 'FINAL_BILL', payload: binaryBuffer });
      } else if (payload.type === 'CANCEL_ORDER') {
        const paperSize = this._resolvePaperSize('billing', payload);
        const charLimit = this._resolveCharLimit('billing', payload, paperSize);
        const binaryBuffer = printFormatter.formatCancelOrder({ ...payload, printerSize: paperSize, charLimit, printFontSize });
        printerManager.queueJob({ type: 'CANCEL_ORDER', payload: binaryBuffer });
      }

      return true;
    } catch (err) {
      console.error(`[PRINT SERVICE] Offline printing failed:`, err.message);
      return false;
    }
  }

  /**
   * Generates and spools a KOT (Kitchen Order Ticket) payload.
   */
  sendKOT({ hotelId, table, floor, waiter, items, notes, kotNumber, lang, isReprint, isCancelledKot = false }) {
    const payload = {
      type: 'KOT',
      printer: 'kitchen',
      hotelId: Number(hotelId),
      table: String(table),
      floor: String(floor || ''),
      waiter: waiter || 'Staff',
      kotNumber: kotNumber ? Number(kotNumber) : undefined,
      lang,
      isReprint: !!isReprint,
      isCancelledKot: Boolean(isCancelledKot),
      items: items.map(item => ({
        name: item.name,
        qty: Number(item.quantity || item.qty || 1),
        rasterBase64: item.rasterBase64,
        notes: item.notes || ''
      })),
      notes: notes || ''
    };

    return this.emitPrintJob(hotelId, payload);
  }

  /**
   * Generates and spools a FINAL_BILL payload.
   */
  sendFinalBill({ hotelId, billId, billNumber, table, subtotal, gst, cgst, sgst, roundOff, finalAmount, discountPercentage, items, hotelName, hotelPhone, hotelLocation, upiId, isPaid, room_charge, booking_days, printerSize, gst_percentage, cgst_percentage, sgst_percentage }) {
    const payload = {
      type: 'FINAL_BILL',
      printer: 'billing',
      hotelId: Number(hotelId),
      billId: Number(billNumber || billId),
      billNumber: Number(billNumber || billId),
      rawBillId: Number(billId),
      table: String(table),
      subtotal: Number(subtotal),
      gst: Number(gst),
      cgst: Number(cgst || 0),
      sgst: Number(sgst || 0),
      roundOff: Number(roundOff || 0),
      finalAmount: Number(finalAmount),
      discountPercentage: Number(discountPercentage || 0),
      items: items.filter(item => Number(item.quantity !== undefined ? item.quantity : (item.qty !== undefined ? item.qty : 0)) > 0).map(item => ({
        name: item.name,
        price: Number(item.price),
        qty: Number(item.quantity !== undefined ? item.quantity : (item.qty !== undefined ? item.qty : 1)),
        rasterBase64: item.rasterBase64,
        notes: item.notes || ''
      })),
      hotelName: hotelName || '',
      hotelPhone: hotelPhone || '',
      hotelLocation: hotelLocation || '',
      upiId: upiId || '',
      isPaid: Boolean(isPaid),
      room_charge: Number(room_charge || 0),
      booking_days: Number(booking_days || 1),
      printerSize: printerSize || '80mm',
      gst_percentage: Number(gst_percentage || 0),
      cgst_percentage: Number(cgst_percentage || 0),
      sgst_percentage: Number(sgst_percentage || 0)
    };

    return this.emitPrintJob(hotelId, payload);
  }

  /**
   * Generates and spools a CANCEL_ORDER payload.
   */
  sendCancelOrder({ hotelId, orderNumber, table, floor, cancelledBy, items, totalAmount, kotStatus, billingStatus, cancellationReason, cancelDate }) {
    const payload = {
      type: 'CANCEL_ORDER',
      printer: 'billing',
      hotelId: Number(hotelId),
      orderNumber: String(orderNumber || ''),
      table: String(table || ''),
      floor: String(floor || ''),
      cancelledBy: String(cancelledBy || 'Staff'),
      items: (items || []).map(i => ({
        name: i.name,
        price: Number(i.price || 0),
        qty: Number(i.quantity || i.qty || 1)
      })),
      totalAmount: Number(totalAmount || 0),
      kotStatus: kotStatus || 'Not Printed',
      billingStatus: billingStatus || 'Not Settled',
      cancellationReason: cancellationReason || '',
      cancelDate: cancelDate || new Date().toISOString()
    };

    return this.emitPrintJob(hotelId, payload);
  }
}

module.exports = new PrintService();
