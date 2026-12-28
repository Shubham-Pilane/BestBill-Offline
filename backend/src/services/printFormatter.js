const {
  getFontScale,
  scaledFontSize,
  containsDevanagari,
  renderItemRowToRaster,
  renderKOTItemRowToRaster,
  renderTextLineToRaster,
  renderKeyValueLineToRaster,
  renderRuleLineToRaster,
  renderTableHeaderToRaster
} = require('./devanagariNodeRenderer');
const { formatDateDDMMYYYY, formatDateTimeDDMMYYYY } = require('../utils/dateFormat');

/**
 * Raw ESC/POS Command Constants
 */
const ESC = 0x1B;
const GS = 0x1D;

const CMD_INIT = Buffer.from([ESC, 0x40, ESC, 0x32, ESC, 0x45, 0x30, ESC, 0x47, 0x30]); // Initialize, Default Line Spacing, Emphasized OFF, Double-strike OFF
const CMD_ALIGN_LEFT = Buffer.from([ESC, 0x61, 0x00]);
const CMD_ALIGN_CENTER = Buffer.from([ESC, 0x61, 0x01]);
const CMD_ALIGN_RIGHT = Buffer.from([ESC, 0x61, 0x02]);

const CMD_TEXT_NORMAL = Buffer.from([GS, 0x21, 0x00]);
const CMD_TEXT_DOUBLE = Buffer.from([GS, 0x21, 0x11]); // Double width + double height
const CMD_TEXT_LARGE = Buffer.from([GS, 0x21, 0x01]); // Double height

const CMD_BOLD_ON = Buffer.from([ESC, 0x45, 0x31, ESC, 0x47, 0x31]); // Emphasized + Double-strike
const CMD_BOLD_OFF = Buffer.from([ESC, 0x45, 0x30, ESC, 0x47, 0x30]);

const CMD_CUT = Buffer.from([GS, 0x56, 0x41, 0x03]); // Full cut with feed

class EscposBuilder {
  constructor(is58mm = true, printFontSize = 'small') {
    this.bufferList = [CMD_INIT];
    this.is58mm = is58mm;
    const rawSize = String(printFontSize || 'small').toLowerCase();
    this.printFontSize = ['small', 'medium', 'large'].includes(rawSize) ? rawSize : 'small';
    this.scale = getFontScale(this.printFontSize);
    this.isScaledRaster = this.scale > 1;
    this.currentAlign = 'left';
    this.currentBold = false;
    this.currentFontStyle = 'normal';
    // Force Font A (standard 12x24 font) for both sizes to ensure consistent, readable text
    this.bufferList.push(Buffer.from([ESC, 0x4D, 0x00]));
    // Set custom compact line spacing: ESC 3 28 (28 dots)
    this.bufferList.push(Buffer.from([ESC, 0x33, 28]));
    // Use standard normal font to prevent aspect ratio distortion
    this.normalFont = CMD_TEXT_NORMAL;
  }

  _paperOpt() {
    return { paperSize: this.is58mm ? '58mm' : '80mm', printFontSize: this.printFontSize };
  }

  _scaledPx() {
    if (this.currentFontStyle === 'double') return scaledFontSize(34, this.printFontSize);
    if (this.currentFontStyle === 'large') return scaledFontSize(28, this.printFontSize);
    return scaledFontSize(22, this.printFontSize);
  }

  alignCenter() {
    this.currentAlign = 'center';
    this.bufferList.push(CMD_ALIGN_CENTER);
    return this;
  }

  alignLeft() {
    this.currentAlign = 'left';
    this.bufferList.push(CMD_ALIGN_LEFT);
    return this;
  }

  alignRight() {
    this.currentAlign = 'right';
    this.bufferList.push(CMD_ALIGN_RIGHT);
    return this;
  }

  bold(on = true) {
    this.currentBold = Boolean(on);
    this.bufferList.push(on ? CMD_BOLD_ON : CMD_BOLD_OFF);
    return this;
  }

  setFontNormal() {
    this.currentFontStyle = 'normal';
    this.bufferList.push(this.normalFont);
    return this;
  }

  setFontDouble() {
    this.currentFontStyle = 'double';
    if (!this.isScaledRaster) {
      this.bufferList.push(CMD_TEXT_DOUBLE);
    }
    return this;
  }

  setFontLarge() {
    this.currentFontStyle = 'large';
    if (!this.isScaledRaster) {
      this.bufferList.push(CMD_TEXT_LARGE);
    }
    return this;
  }

  text(str = '') {
    if (this.isScaledRaster) {
      const buf = renderTextLineToRaster(str, {
        ...this._paperOpt(),
        align: this.currentAlign,
        bold: this.currentBold,
        fontSize: this._scaledPx(),
        wrap: true
      });
      if (buf && buf.length > 0) {
        this.bufferList.push(CMD_ALIGN_LEFT, buf, Buffer.from([0x0A]));
        return this;
      }
    }
    this.bufferList.push(Buffer.from(str + '\n', 'utf8'));
    return this;
  }

  line(char = '-', length = 32) {
    if (this.isScaledRaster) {
      const buf = renderRuleLineToRaster(char, this._paperOpt());
      if (buf && buf.length > 0) {
        this.bufferList.push(CMD_ALIGN_LEFT, buf, Buffer.from([0x0A]));
        return this;
      }
    }
    this.bufferList.push(Buffer.from(char.repeat(length) + '\n', 'utf8'));
    return this;
  }

  keyValue(leftText, rightText, fallbackStr) {
    if (this.isScaledRaster) {
      const buf = renderKeyValueLineToRaster(leftText, rightText, {
        ...this._paperOpt(),
        bold: this.currentBold,
        fontSize: this._scaledPx()
      });
      if (buf && buf.length > 0) {
        this.bufferList.push(CMD_ALIGN_LEFT, buf, Buffer.from([0x0A]));
        return this;
      }
    }
    return this.text(fallbackStr);
  }

  feed(lines = 3) {
    this.bufferList.push(Buffer.from([ESC, 0x64, lines]));
    return this;
  }

  cut() {
    this.bufferList.push(CMD_CUT);
    return this;
  }

  build() {
    return Buffer.concat(this.bufferList);
  }
}

/**
 * Format KOT (Kitchen Order Ticket) ESC/POS payload
 * @param {Object} data - { table, waiter, items: [{ name, quantity }], notes, printerSize }
 * @returns {Buffer} raw binary ESC/POS payload
 */
function formatKOT(data) {
  const is58mm = data.printerSize === '58mm';
  // Use character limit from settings if provided, otherwise default to 31 (58mm) or 42 (80mm)
  const LINE_WIDTH = data.charLimit ? Number(data.charLimit) : (is58mm ? 31 : 42);
  const mg = '';

  const isMarathi = data.lang === 'mr' || data.isMarathi || (data.items && data.items.some(i => containsDevanagari(i.name)));
  const builder = new EscposBuilder(is58mm, data.printFontSize);
  const paperOpt = { paperSize: is58mm ? '58mm' : '80mm', printFontSize: builder.printFontSize };
  const dateStr = formatDateTimeDDMMYYYY(new Date(), { includeSeconds: true, includeComma: false });

  let tStr = String(data.table);
  if (!tStr.toLowerCase().includes('room') && !tStr.toLowerCase().includes('parcel') && !tStr.includes('टेबल')) {
    tStr = isMarathi ? `टेबल: ${tStr}` : `Table ${tStr}`;
  }
  if (data.floor && !tStr.toLowerCase().includes('parcel')) {
    tStr += ` - ${data.floor}`;
  }

  const kotTitleEn = data.isCancelledKot ? 'CANCELLED ITEMS KOT' : 'KITCHEN ORDER';
  const kotTitleMr = data.isCancelledKot ? 'रद्द केलेले पदार्थ KOT' : 'किचन ऑर्डर';

  if (isMarathi) {
    const titleBuf = renderTextLineToRaster(kotTitleMr, { ...paperOpt, isTitle: true, align: 'center' });
    if (titleBuf.length > 0) {
      builder.alignCenter();
      builder.bufferList.push(titleBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.alignCenter().setFontDouble().bold().text(mg + kotTitleEn);
    }
  } else {
    builder.alignCenter().setFontDouble().bold().text(mg + kotTitleEn);
  }

  builder.setFontNormal().bold(false).line('=', LINE_WIDTH);

  if (data.kotNumber !== undefined && data.kotNumber !== null && data.kotNumber !== '') {
    const kotNoLabel = isMarathi ? `केओटी क्र.: ${data.kotNumber}` : `KOT No: ${data.kotNumber}`;
    if (isMarathi) {
      const kotNoBuf = renderTextLineToRaster(kotNoLabel, { ...paperOpt, align: 'center', bold: true });
      if (kotNoBuf.length > 0) {
        builder.alignCenter();
        builder.bufferList.push(kotNoBuf);
        builder.bufferList.push(Buffer.from([0x0A]));
      } else {
        builder.alignCenter().setFontLarge().bold().text(mg + kotNoLabel).setFontNormal().bold(false);
      }
    } else {
      builder.alignCenter().setFontLarge().bold().text(mg + kotNoLabel).setFontNormal().bold(false);
    }
    builder.alignLeft().line('-', LINE_WIDTH);
  }

  if (isMarathi) {
    const tableBuf = renderTextLineToRaster(tStr, { ...paperOpt, align: 'left', bold: true });
    if (tableBuf.length > 0) {
      builder.alignLeft();
      builder.bufferList.push(tableBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.alignLeft().bold().text(mg + tStr);
    }
  } else {
    builder.alignLeft().bold().text(mg + tStr);
  }

  if (data.waiter && data.waiter.toLowerCase() !== 'owner') {
    if (isMarathi) {
      const waiterBuf = renderTextLineToRaster(`वेटर: ${data.waiter}`, { ...paperOpt, align: 'left' });
      if (waiterBuf.length > 0) {
        builder.bufferList.push(waiterBuf);
        builder.bufferList.push(Buffer.from([0x0A]));
      } else {
        builder.text(mg + `WAITER: ${data.waiter}`);
      }
    } else {
      builder.text(mg + `WAITER: ${data.waiter}`);
    }
  }

  if (isMarathi) {
    const dateBuf = renderTextLineToRaster(`दिनांक: ${dateStr}`, { ...paperOpt, align: 'left' });
    if (dateBuf.length > 0) {
      builder.bufferList.push(dateBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.text(mg + `DATE: ${dateStr}`);
    }
  } else {
    builder.text(mg + `DATE: ${dateStr}`);
  }

  builder.line('-', LINE_WIDTH).setFontNormal();

  // Print items
  const qtyLen = is58mm ? 4 : 6;
  const itemLen = LINE_WIDTH - qtyLen - 1;

  if (isMarathi) {
    const headerBuf = renderTableHeaderToRaster({ ...paperOpt, isKOT: true });
    if (headerBuf.length > 0) {
      builder.bufferList.push(headerBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.bold(true).text(mg + padText('ITEM', itemLen) + ' ' + padText('QTY', qtyLen, 'right')).bold(false);
    }
  } else if (builder.isScaledRaster) {
    const headerBuf = renderTableHeaderToRaster({ ...paperOpt, isKOT: true, isAscii: true });
    if (headerBuf.length > 0) {
      builder.bufferList.push(headerBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.bold(true).text(mg + padText('ITEM', itemLen) + ' ' + padText('QTY', qtyLen, 'right')).bold(false);
    }
  } else {
    builder.bold(true).text(mg + padText('ITEM', itemLen) + ' ' + padText('QTY', qtyLen, 'right')).bold(false);
  }
  builder.line('-', LINE_WIDTH);

  data.items.forEach(item => {
    if (item.rasterBase64) {
      builder.bufferList.push(Buffer.from(item.rasterBase64, 'base64'));
      builder.bufferList.push(Buffer.from([0x0A]));
      return;
    }
    if (builder.isScaledRaster || containsDevanagari(item.name) || containsDevanagari(item.notes)) {
      try {
        const rasterBuf = renderKOTItemRowToRaster(item, paperOpt);
        if (rasterBuf && rasterBuf.length > 0) {
          builder.bufferList.push(rasterBuf);
          builder.bufferList.push(Buffer.from([0x0A]));
          return;
        }
      } catch (e) {
        console.error('[DEVANAGARI KOT RENDER ERROR]', e);
      }
    }
    const qty = item.quantity || item.qty || 1;
    const noteSuffix = item.notes && String(item.notes).trim() ? ` (${String(item.notes).trim()})` : '';
    const nameStr = toTitleCase(String(item.name)) + noteSuffix;
    const firstChunk = nameStr.substring(0, itemLen);
    let remainingStr = nameStr.substring(itemLen);

    builder.text(mg + padText(firstChunk, itemLen) + ' ' + padText(qty, qtyLen, 'right'));

    const SUB_CHUNK_LEN = itemLen - 2;
    while (remainingStr.length > 0) {
      const subChunk = remainingStr.substring(0, SUB_CHUNK_LEN);
      builder.text(mg + "  " + padText(subChunk, LINE_WIDTH - 2));
      remainingStr = remainingStr.substring(SUB_CHUNK_LEN);
    }
  });

  builder.setFontNormal()
    .bold(false)
    .line('-', LINE_WIDTH);

  if (data.notes) {
    builder.bold()
      .text(mg + 'NOTES:')
      .text(mg + data.notes)
      .bold(false)
      .line('-', LINE_WIDTH);
  }

  // Add ESC/POS Bitmap Raster Branding Footer ("⚡ Powered by BestBill™")
  const brandBuffer = getBrandingRasterBuffer(is58mm);
  if (brandBuffer && brandBuffer.length > 0) {
    builder.alignCenter();
    builder.bufferList.push(brandBuffer);
    builder.bufferList.push(Buffer.from([0x0A]));
  }

  builder.feed(3)
    .cut();

  return builder.build();
}

const padText = (text, length, align = 'left') => {
  text = String(text !== undefined && text !== null ? text : '');
  if (text.length > length) {
    return text.substring(0, length);
  }
  if (align === 'right') return text.padStart(length, ' ');
  if (align === 'center') {
    const pad = Math.floor((length - text.length) / 2);
    return ' '.repeat(pad) + text + ' '.repeat(length - text.length - pad);
  }
  return text.padEnd(length, ' ');
};

const toTitleCase = (str) => {
  return str.split(' ').map(word => word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : '').join(' ');
};

const wrapTextByWords = (text, maxLen) => {
  if (!text || typeof text !== 'string') return [];
  const words = text.trim().split(/\s+/);
  const lines = [];
  let currentLine = '';

  for (const word of words) {
    if (!currentLine) {
      currentLine = word;
    } else if ((currentLine + ' ' + word).length <= maxLen) {
      currentLine += ' ' + word;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines;
};

function getQRCodeBuffer(dataStr, is58mm = true) {
  try {
    const qrcode = require('qrcode');
    const qr = qrcode.create(dataStr, { errorCorrectionLevel: 'L' });
    const size = qr.modules.size;
    const data = qr.modules.data;

    const printerWidthDots = is58mm ? 384 : 576;

    // Scale so the QR occupies about 60% of the paper width for 58mm, and 42% for 80mm (to keep it compact and elegant)
    const targetSize = printerWidthDots * (is58mm ? 0.6 : 0.42);
    const scale = Math.floor(targetSize / size) || 1;

    const qrSizeDots = size * scale;
    const leftMarginDots = Math.max(0, Math.floor((printerWidthDots - qrSizeDots) / 2));

    const widthBytes = Math.ceil(printerWidthDots / 8);
    const height = qrSizeDots;

    const buffer = Buffer.alloc(widthBytes * height, 0);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[y * size + x]) {
          for (let sy = 0; sy < scale; sy++) {
            for (let sx = 0; sx < scale; sx++) {
              const destX = leftMarginDots + x * scale + sx;
              const destY = y * scale + sy;
              if (destX < printerWidthDots) {
                const byteIdx = destY * widthBytes + Math.floor(destX / 8);
                const bitIdx = 7 - (destX % 8);
                buffer[byteIdx] |= (1 << bitIdx);
              }
            }
          }
        }
      }
    }

    const header = Buffer.from([
      0x1D, 0x76, 0x30, 0x00,
      widthBytes & 0xFF, (widthBytes >> 8) & 0xFF,
      height & 0xFF, (height >> 8) & 0xFF
    ]);

    return Buffer.concat([header, buffer]);
  } catch (err) {
    console.error('QR code generation failed:', err);
    return Buffer.from([]);
  }
}

/**
 * Generates high-resolution monochrome ESC/POS raster graphic buffer for "⚡ Powered by BestBill™"
 * @param {boolean} is58mm - true for 58mm (384 dots), false for 80mm (576 dots)
 * @returns {Buffer} Raw GS v 0 0 ESC/POS raster graphic buffer
 */
function getBrandingRasterBuffer(is58mm = true) {
  try {
    const printerWidthDots = is58mm ? 384 : 576;
    const widthBytes = Math.ceil(printerWidthDots / 8);
    const height = 36;
    const buffer = Buffer.alloc(widthBytes * height, 0);

    const setPixel = (x, y) => {
      if (x >= 0 && x < printerWidthDots && y >= 0 && y < height) {
        const byteIdx = y * widthBytes + Math.floor(x / 8);
        const bitIdx = 7 - (x % 8);
        buffer[byteIdx] |= (1 << bitIdx);
      }
    };

    // 5x7 Font Glyphs for Crisp Bitmap Rendering
    const fontData = {
      'P': [0x7F, 0x09, 0x09, 0x09, 0x06],
      'O': [0x3E, 0x41, 0x41, 0x41, 0x3E],
      'W': [0x7F, 0x20, 0x18, 0x20, 0x7F],
      'E': [0x7F, 0x49, 0x49, 0x49, 0x41],
      'R': [0x7F, 0x09, 0x19, 0x29, 0x46],
      'D': [0x7F, 0x41, 0x41, 0x22, 0x1C],
      ' ': [0x00, 0x00, 0x00, 0x00, 0x00],
      'B': [0x7F, 0x49, 0x49, 0x49, 0x36],
      'Y': [0x07, 0x08, 0x70, 0x08, 0x07],
      'S': [0x26, 0x49, 0x49, 0x49, 0x32],
      'T': [0x01, 0x01, 0x7F, 0x01, 0x01],
      'I': [0x41, 0x41, 0x7F, 0x41, 0x41],
      'L': [0x7F, 0x40, 0x40, 0x40, 0x40]
    };

    const textStr = "POWERED BY BESTBILL";
    const charWidth = 7;
    const charHeight = 7;
    const scale = 2;

    // Draw Vector Lightning Bolt Icon
    const boltSize = 22;
    const textWidth = (textStr.length * charWidth * scale);
    const totalWidth = boltSize + 10 + textWidth;
    const startX = Math.floor((printerWidthDots - totalWidth) / 2);
    const startY = 8;

    // Filled Vector Lightning Bolt
    for (let py = 0; py < boltSize; py++) {
      for (let px = 0; px < boltSize; px++) {
        const nx = px / boltSize;
        const ny = py / boltSize;
        let inBolt = false;
        if (ny <= 0.55 && nx >= (0.45 - ny * 0.6) && nx <= (0.85 - ny * 0.5)) inBolt = true;
        if (ny >= 0.45 && nx >= (0.15 + (1 - ny) * 0.4) && nx <= (0.55 + (1 - ny) * 0.5)) inBolt = true;
        if (inBolt) {
          setPixel(startX + px, startY + py);
        }
      }
    }

    // Render BOLD Text Glyphs (extra pixel stroke sx < scale + 1)
    let currentX = startX + boltSize + 10;
    for (let c = 0; c < textStr.length; c++) {
      const char = textStr[c];
      const glyph = fontData[char] || fontData[' '];
      for (let col = 0; col < glyph.length; col++) {
        const colVal = glyph[col];
        for (let row = 0; row < charHeight; row++) {
          if (colVal & (1 << row)) {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale + 1; sx++) {
                setPixel(currentX + (col * scale) + sx, startY + (row * scale) + sy);
              }
            }
          }
        }
      }
      currentX += charWidth * scale;
    }

    // GS v 0 0 Header
    const xL = widthBytes % 256;
    const xH = Math.floor(widthBytes / 256);
    const yL = height % 256;
    const yH = Math.floor(height / 256);

    const header = Buffer.from([0x1D, 0x76, 0x30, 0x00, xL, xH, yL, yH]);
    return Buffer.concat([header, buffer]);
  } catch (err) {
    console.error('Branding raster generation error:', err);
    return Buffer.from([]);
  }
}

/**
 * Format Final Bill ESC/POS payload
 * @param {Object} data - { hotelName, hotelPhone, hotelLocation, billId, table, items: [{ name, quantity, price }], subtotal, gst, total, discount, printerSize }
 * @returns {Buffer} raw binary ESC/POS payload
 */
function formatBill(data) {
  const hName = data.hotelName || 'BESTBILL HOTEL';
  const hLocation = data.hotelLocation || '';
  const hPhone = data.hotelPhone || '';

  const is58mm = data.printerSize === '58mm';
  // Use character limit from settings if provided, otherwise default to 31 (58mm) or 42 (80mm)
  const LINE_WIDTH = data.charLimit ? Number(data.charLimit) : (is58mm ? 31 : 42);
  const mg = '';

  const builder = new EscposBuilder(is58mm, data.printFontSize);
  const paperOpt = { paperSize: is58mm ? '58mm' : '80mm', printFontSize: builder.printFontSize };

  const ACTUAL_ITEM_LEN = is58mm ? 15 : (LINE_WIDTH === 48 ? 25 : 19);
  const PRC_LEN = is58mm ? 5 : 8;
  const QTY_LEN = is58mm ? 3 : 4;
  const TOT_LEN = is58mm ? 5 : 8;

  const isToken = String(data.table || '').toLowerCase().includes('token');

  if (isToken) {
    builder.alignLeft();
    builder.bold(true);
    if (builder.isScaledRaster) {
      const hdrBuf = renderTableHeaderToRaster({ ...paperOpt, isKOT: false, isAscii: true, priceFirst: true });
      if (hdrBuf.length > 0) {
        builder.bufferList.push(hdrBuf, Buffer.from([0x0A]));
      } else {
        builder.text(
          mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
          padText('PRICE', PRC_LEN, 'right') + ' ' +
          padText('QTY', QTY_LEN, 'right') + ' ' +
          padText('TOTAL', TOT_LEN, 'right')
        );
      }
    } else {
      builder.text(
        mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
        padText('PRICE', PRC_LEN, 'right') + ' ' +
        padText('QTY', QTY_LEN, 'right') + ' ' +
        padText('TOTAL', TOT_LEN, 'right')
      );
    }
    builder.line('-', LINE_WIDTH);
    builder.bold(false);

    (data.items || []).forEach(i => {
      const qty = Number(i.quantity !== undefined ? i.quantity : (i.qty !== undefined ? i.qty : 0));
      if (qty <= 0) return;

      if (i.rasterBase64) {
        builder.bufferList.push(Buffer.from(i.rasterBase64, 'base64'));
        builder.bufferList.push(Buffer.from([0x0A]));
        return;
      }
      if (builder.isScaledRaster || containsDevanagari(i.name) || containsDevanagari(i.notes)) {
        try {
          const isAsciiRow = !containsDevanagari(i.name) && !containsDevanagari(i.notes);
          const rowPayload = isAsciiRow ? { ...i, qty, price: Math.round(i.price), amt: Math.round(i.price * qty) } : i;
          const rasterBuf = renderItemRowToRaster(rowPayload, { ...paperOpt, priceFirst: isAsciiRow });
          if (rasterBuf && rasterBuf.length > 0) {
            builder.bufferList.push(rasterBuf);
            builder.bufferList.push(Buffer.from([0x0A]));
            return;
          }
        } catch (e) {
          console.error('[DEVANAGARI BILL RENDER ERROR]', e);
        }
      }
      const noteSuffix = i.notes && String(i.notes).trim() ? ` (${String(i.notes).trim()})` : '';
      const nameStr = toTitleCase(String(i.name)) + noteSuffix;
      const firstChunk = nameStr.substring(0, ACTUAL_ITEM_LEN);
      let remainingStr = nameStr.substring(ACTUAL_ITEM_LEN);

      builder.text(
        mg + padText(firstChunk, ACTUAL_ITEM_LEN) + ' ' +
        padText(Math.round(i.price), PRC_LEN, 'right') + ' ' +
        padText(qty, QTY_LEN, 'right') + ' ' +
        padText(Math.round(i.price * qty), TOT_LEN, 'right')
      );

      const SUB_CHUNK_LEN = ACTUAL_ITEM_LEN - 2;
      while (remainingStr.length > 0) {
        const subChunk = remainingStr.substring(0, SUB_CHUNK_LEN);
        builder.text(mg + "  " + padText(subChunk, LINE_WIDTH - 2));
        remainingStr = remainingStr.substring(SUB_CHUNK_LEN);
      }
    });

    builder.line('-', LINE_WIDTH);

    const subtotalVal = parseFloat(data.subtotal || 0);
    const gstVal = parseFloat(data.gst || 0);
    const cgstVal = parseFloat(data.cgst || 0);
    const sgstVal = parseFloat(data.sgst || 0);
    const roundOffVal = parseFloat(data.roundOff !== undefined ? data.roundOff : (data.round_off || 0));
    const finalAmount = parseFloat(data.finalAmount || data.total || 0);

    let addedSubItems = false;
    if (subtotalVal > 0 && (gstVal > 0 || cgstVal > 0 || sgstVal > 0 || data.discountPercentage > 0 || roundOffVal > 0)) {
      builder.keyValue('Subtotal:', subtotalVal.toFixed(2), mg + padText(`Subtotal:`, LINE_WIDTH - TOT_LEN, 'right') + padText(subtotalVal.toFixed(2), TOT_LEN, 'right'));
      addedSubItems = true;
    }

    if (gstVal > 0) {
      const gstLbl = `GST (${data.gst_percentage || 0}%):`;
      builder.keyValue(gstLbl, gstVal.toFixed(2), mg + padText(gstLbl, LINE_WIDTH - TOT_LEN, 'right') + padText(gstVal.toFixed(2), TOT_LEN, 'right'));
      addedSubItems = true;
    }

    if (cgstVal > 0) {
      const cgstLbl = `CGST (${data.cgst_percentage || 0}%):`;
      builder.keyValue(cgstLbl, cgstVal.toFixed(2), mg + padText(cgstLbl, LINE_WIDTH - TOT_LEN, 'right') + padText(cgstVal.toFixed(2), TOT_LEN, 'right'));
      addedSubItems = true;
    }

    if (sgstVal > 0) {
      const sgstLbl = `SGST (${data.sgst_percentage || 0}%):`;
      builder.keyValue(sgstLbl, sgstVal.toFixed(2), mg + padText(sgstLbl, LINE_WIDTH - TOT_LEN, 'right') + padText(sgstVal.toFixed(2), TOT_LEN, 'right'));
      addedSubItems = true;
    }

    const isAmountDisc = data.discountType === 'amount' || data.discount_type === 'amount';
    const discAmt = (data.discountAmount !== undefined && data.discountAmount !== null)
      ? parseFloat(data.discountAmount)
      : ((data.discount_amount !== undefined && data.discount_amount !== null) ? parseFloat(data.discount_amount) : ((subtotalVal + gstVal + cgstVal + sgstVal) - (finalAmount - roundOffVal)));
    if (isAmountDisc && discAmt > 0) {
      builder.keyValue('Disc (Fixed):', '-' + discAmt.toFixed(2), mg + padText(`Disc (Fixed):`, LINE_WIDTH - TOT_LEN, 'right') + padText('-' + discAmt.toFixed(2), TOT_LEN, 'right'));
      addedSubItems = true;
    } else if (data.discountPercentage > 0 && discAmt > 0) {
      const discLbl = `Disc (${data.discountPercentage}%):`;
      builder.keyValue(discLbl, '-' + discAmt.toFixed(2), mg + padText(discLbl, LINE_WIDTH - TOT_LEN, 'right') + padText('-' + discAmt.toFixed(2), TOT_LEN, 'right'));
      addedSubItems = true;
    }

    if (roundOffVal > 0) {
      builder.keyValue('Round Off:', '+' + roundOffVal.toFixed(2), mg + padText(`Round Off:`, LINE_WIDTH - TOT_LEN, 'right') + padText('+' + roundOffVal.toFixed(2), TOT_LEN, 'right'));
      addedSubItems = true;
    }

    if (addedSubItems) {
      builder.line('-', LINE_WIDTH);
    }

    const totalText = 'TOTAL: Rs ' + Math.round(finalAmount);
    builder.alignRight().bold(true).text(builder.isScaledRaster ? totalText : mg + padText(totalText, LINE_WIDTH, 'right')).bold(false).alignLeft();
    builder.line('-', LINE_WIDTH);

    // Add ESC/POS Bitmap Raster Branding Footer ("⚡ Powered by BestBill™")
    const brandBuffer = getBrandingRasterBuffer(is58mm);
    if (brandBuffer && brandBuffer.length > 0) {
      builder.alignCenter();
      builder.bufferList.push(brandBuffer);
      builder.bufferList.push(Buffer.from([0x0A]));
    }

    builder.feed(3).cut();
    return builder.build();
  }

  // Header - Wrap hotel name at word boundaries for clean thermal printing
  const headerMaxLen = Math.max(10, Math.floor(LINE_WIDTH / 2));
  const wrappedHotelName = wrapTextByWords(hName.toUpperCase(), headerMaxLen);

  builder.alignCenter()
    .bold(true)
    .setFontDouble();

  wrappedHotelName.forEach(line => {
    builder.text(line);
  });

  builder.setFontNormal();

  if (hLocation) {
    builder.text(hLocation);
  }
  if (hPhone) {
    builder.text('Ph: ' + hPhone);
  }
  if (data.hotelEmail) {
    builder.text('Email: ' + data.hotelEmail);
  }
  if (data.hotelFssai) {
    builder.text('FSSI No: ' + data.hotelFssai);
  }

  builder.alignLeft();
  const isMarathi = data.lang === 'mr' || data.isMarathi || (data.items && data.items.some(i => containsDevanagari(i.name)));

  builder.alignLeft();
  builder.bold(true);
  builder.line('-', LINE_WIDTH);

  if (isMarathi) {
    const titleBuf = renderTextLineToRaster('ग्राहक बिल', { ...paperOpt, isTitle: true, align: 'center' });
    if (titleBuf.length > 0) {
      builder.alignCenter();
      builder.bufferList.push(titleBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.alignCenter().setFontLarge().text('INVOICE').setFontNormal();
    }
  } else {
    builder.alignCenter().setFontLarge().text('INVOICE').setFontNormal();
  }
  builder.alignLeft();
  builder.line('-', LINE_WIDTH);

  if (data.table) {
    let tStr = '';
    const tableStr = String(data.table);
    if (tableStr.toLowerCase().includes('room') || tableStr.toLowerCase().includes('parcel')) {
      tStr = tableStr;
    } else {
      tStr = isMarathi ? `टेबल: ${tableStr}` : `Table: ${tableStr}`;
    }

    if (isMarathi) {
      const tableBuf = renderTextLineToRaster(tStr, { ...paperOpt, align: 'left' });
      if (tableBuf.length > 0) {
        builder.bufferList.push(tableBuf);
        builder.bufferList.push(Buffer.from([0x0A]));
      } else {
        builder.text(mg + padText(tStr, LINE_WIDTH));
      }
    } else {
      builder.text(mg + padText(tStr, LINE_WIDTH));
    }
  }

  const displayBillNo = data.billNumber || data.bill_number || data.billId || '';
  if (isMarathi) {
    const billNoBuf = renderTextLineToRaster(`बिल क्र.: #${displayBillNo}`, { ...paperOpt, align: 'left' });
    if (billNoBuf.length > 0) {
      builder.bufferList.push(billNoBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.text(mg + padText(`Bill No: #${displayBillNo}`, LINE_WIDTH));
    }
  } else {
    builder.text(mg + padText(`Bill No: #${displayBillNo}`, LINE_WIDTH));
  }

  const d = new Date();
  const dateStr = formatDateTimeDDMMYYYY(d, { includeComma: false });

  if (isMarathi) {
    const dateBuf = renderTextLineToRaster(`दिनांक: ${dateStr}`, { ...paperOpt, align: 'left' });
    if (dateBuf.length > 0) {
      builder.bufferList.push(dateBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.text(mg + padText(`Date: ${dateStr}`, LINE_WIDTH));
    }
  } else {
    builder.text(mg + padText(`Date: ${dateStr}`, LINE_WIDTH));
  }

  if (data.guestName) {
    builder.text(mg + padText(`Guest: ${data.guestName.toUpperCase()}`, LINE_WIDTH));
  }
  if (data.checkInDate) {
    const checkInDateObj = new Date(data.checkInDate);
    const checkOutDateObj = new Date(checkInDateObj.getTime() + (data.booking_days || 1) * 86400000);
    const checkInStr = formatDateDDMMYYYY(checkInDateObj);
    const checkOutStr = formatDateDDMMYYYY(checkOutDateObj);

    builder.text(mg + padText(`Check-In: ${checkInStr}`, LINE_WIDTH));
    builder.text(mg + padText(`Check-Out: ${checkOutStr}`, LINE_WIDTH));
  }

  builder.line('-', LINE_WIDTH);

  if (isMarathi) {
    const headerBuf = renderTableHeaderToRaster({ ...paperOpt, isKOT: false });
    if (headerBuf.length > 0) {
      builder.bufferList.push(headerBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.text(
        mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
        padText('PRICE', PRC_LEN, 'right') + ' ' +
        padText('QTY', QTY_LEN, 'right') + ' ' +
        padText('TOTAL', TOT_LEN, 'right')
      );
    }
  } else if (builder.isScaledRaster) {
    const headerBuf = renderTableHeaderToRaster({ ...paperOpt, isKOT: false, isAscii: true, priceFirst: true });
    if (headerBuf.length > 0) {
      builder.bufferList.push(headerBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.text(
        mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
        padText('PRICE', PRC_LEN, 'right') + ' ' +
        padText('QTY', QTY_LEN, 'right') + ' ' +
        padText('TOTAL', TOT_LEN, 'right')
      );
    }
  } else {
    builder.text(
      mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
      padText('PRICE', PRC_LEN, 'right') + ' ' +
      padText('QTY', QTY_LEN, 'right') + ' ' +
      padText('TOTAL', TOT_LEN, 'right')
    );
  }
  builder.bold(false);
  builder.line('-', LINE_WIDTH);

  if (data.room_charge > 0) {
    const rDays = data.booking_days || 1;
    if (builder.isScaledRaster) {
      const roomBuf = renderItemRowToRaster(
        { name: 'Room Charge', price: Math.round(data.room_charge / rDays), qty: rDays, amt: Math.round(data.room_charge) },
        { ...paperOpt, priceFirst: true }
      );
      if (roomBuf && roomBuf.length > 0) {
        builder.bufferList.push(roomBuf, Buffer.from([0x0A]));
      }
    } else {
      builder.text(
        mg + padText('Room Charge', ACTUAL_ITEM_LEN) + ' ' +
        padText(Math.round(data.room_charge / rDays), PRC_LEN, 'right') + ' ' +
        padText(rDays, QTY_LEN, 'right') + ' ' +
        padText(Math.round(data.room_charge), TOT_LEN, 'right')
      );
    }
  }

  (data.items || []).forEach(i => {
    const qty = Number(i.quantity !== undefined ? i.quantity : (i.qty !== undefined ? i.qty : 0));
    if (qty <= 0) return;

    if (i.rasterBase64) {
      builder.bufferList.push(Buffer.from(i.rasterBase64, 'base64'));
      builder.bufferList.push(Buffer.from([0x0A]));
      return;
    }
    if (builder.isScaledRaster || containsDevanagari(i.name) || containsDevanagari(i.notes)) {
      try {
        const isAsciiRow = !containsDevanagari(i.name) && !containsDevanagari(i.notes);
        const rowPayload = isAsciiRow ? { ...i, qty, price: Math.round(i.price), amt: Math.round(i.price * qty) } : i;
        const rasterBuf = renderItemRowToRaster(rowPayload, { ...paperOpt, priceFirst: isAsciiRow });
        if (rasterBuf && rasterBuf.length > 0) {
          builder.bufferList.push(rasterBuf);
          builder.bufferList.push(Buffer.from([0x0A]));
          return;
        }
      } catch (e) {
        console.error('[DEVANAGARI BILL RENDER ERROR]', e);
      }
    }
    const noteSuffix = i.notes && String(i.notes).trim() ? ` (${String(i.notes).trim()})` : '';
    const nameStr = toTitleCase(String(i.name)) + noteSuffix;
    const firstChunk = nameStr.substring(0, ACTUAL_ITEM_LEN);
    let remainingStr = nameStr.substring(ACTUAL_ITEM_LEN);

    builder.text(
      mg + padText(firstChunk, ACTUAL_ITEM_LEN) + ' ' +
      padText(Math.round(i.price), PRC_LEN, 'right') + ' ' +
      padText(qty, QTY_LEN, 'right') + ' ' +
      padText(Math.round(i.price * qty), TOT_LEN, 'right')
    );

    const SUB_CHUNK_LEN = ACTUAL_ITEM_LEN - 2;
    while (remainingStr.length > 0) {
      const subChunk = remainingStr.substring(0, SUB_CHUNK_LEN);
      builder.text(mg + "  " + padText(subChunk, LINE_WIDTH - 2));
      remainingStr = remainingStr.substring(SUB_CHUNK_LEN);
    }
  });

  builder.line('-', LINE_WIDTH);

  const subtotalVal = parseFloat(data.subtotal || 0);
  const gstVal = parseFloat(data.gst || 0);
  const cgstVal = parseFloat(data.cgst || 0);
  const sgstVal = parseFloat(data.sgst || 0);
  const roundOffVal = parseFloat(data.roundOff !== undefined ? data.roundOff : (data.round_off || 0));
  const finalAmount = parseFloat(data.finalAmount || data.total || 0);

  let addedSubItems = false;
  if (subtotalVal > 0 && (gstVal > 0 || cgstVal > 0 || sgstVal > 0 || data.discountPercentage > 0 || roundOffVal > 0)) {
    const subtotalLabel = isMarathi ? `उपएकूण:` : `Subtotal:`;
    builder.keyValue(subtotalLabel, subtotalVal.toFixed(2), mg + padText(subtotalLabel, LINE_WIDTH - TOT_LEN, 'right') + padText(subtotalVal.toFixed(2), TOT_LEN, 'right'));
    addedSubItems = true;
  }

  if (gstVal > 0) {
    const gstLabel = isMarathi ? `जीएसटी (${data.gst_percentage || 0}%):` : `GST (${data.gst_percentage || 0}%):`;
    builder.keyValue(gstLabel, gstVal.toFixed(2), mg + padText(gstLabel, LINE_WIDTH - TOT_LEN, 'right') + padText(gstVal.toFixed(2), TOT_LEN, 'right'));
    addedSubItems = true;
  }

  if (cgstVal > 0) {
    const cgstLabel = isMarathi ? `सीजीएसटी (${data.cgst_percentage || 0}%):` : `CGST (${data.cgst_percentage || 0}%):`;
    builder.keyValue(cgstLabel, cgstVal.toFixed(2), mg + padText(cgstLabel, LINE_WIDTH - TOT_LEN, 'right') + padText(cgstVal.toFixed(2), TOT_LEN, 'right'));
    addedSubItems = true;
  }

  if (sgstVal > 0) {
    const sgstLabel = isMarathi ? `एसजीएसटी (${data.sgst_percentage || 0}%):` : `SGST (${data.sgst_percentage || 0}%):`;
    builder.keyValue(sgstLabel, sgstVal.toFixed(2), mg + padText(sgstLabel, LINE_WIDTH - TOT_LEN, 'right') + padText(sgstVal.toFixed(2), TOT_LEN, 'right'));
    addedSubItems = true;
  }

  const isAmountDisc = data.discountType === 'amount' || data.discount_type === 'amount';
  const discAmt = (data.discountAmount !== undefined && data.discountAmount !== null)
    ? parseFloat(data.discountAmount)
    : ((data.discount_amount !== undefined && data.discount_amount !== null) ? parseFloat(data.discount_amount) : ((subtotalVal + gstVal + cgstVal + sgstVal) - (finalAmount - roundOffVal)));
  if (isAmountDisc && discAmt > 0) {
    const discLabel = isMarathi ? `सूट (निश्चित):` : `Disc (Fixed):`;
    builder.keyValue(discLabel, '-' + discAmt.toFixed(2), mg + padText(discLabel, LINE_WIDTH - TOT_LEN, 'right') + padText('-' + discAmt.toFixed(2), TOT_LEN, 'right'));
    addedSubItems = true;
  } else if (data.discountPercentage > 0 && discAmt > 0) {
    const discLabel = isMarathi ? `सूट (${data.discountPercentage}%):` : `Disc (${data.discountPercentage}%):`;
    builder.keyValue(discLabel, '-' + discAmt.toFixed(2), mg + padText(discLabel, LINE_WIDTH - TOT_LEN, 'right') + padText('-' + discAmt.toFixed(2), TOT_LEN, 'right'));
    addedSubItems = true;
  }

  if (roundOffVal > 0) {
    const roundOffLabel = isMarathi ? `राउंड ऑफ:` : `Round Off:`;
    builder.keyValue(roundOffLabel, '+' + roundOffVal.toFixed(2), mg + padText(roundOffLabel, LINE_WIDTH - TOT_LEN, 'right') + padText('+' + roundOffVal.toFixed(2), TOT_LEN, 'right'));
    addedSubItems = true;
  }

  if (addedSubItems) {
    builder.line('-', LINE_WIDTH);
  }

  const totalText = isMarathi ? `एकूण रक्कम: ₹ ${Math.round(finalAmount)}` : `TOTAL: Rs ${Math.round(finalAmount)}`;
  if (isMarathi) {
    const totalBuf = renderTextLineToRaster(totalText, { ...paperOpt, align: 'right', bold: true });
    if (totalBuf.length > 0) {
      builder.bufferList.push(totalBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.bold(true).text(mg + padText(totalText, LINE_WIDTH, 'right')).bold(false);
    }
  } else {
    builder.alignRight().bold(true).text(builder.isScaledRaster ? totalText : mg + padText(totalText, LINE_WIDTH, 'right')).bold(false).alignLeft();
  }
  builder.line('-', LINE_WIDTH);

  if (data.isCreditSettlement) {
    const payNow = Number(data.settlementAmount || 0);
    const totalPaidVal = Number(data.creditPaidAmount || payNow);
    const remVal = Number(data.creditRemainingAmount || 0);
    const payModeLabel = String(data.settlementPaymentMethod || data.paymentMethod || 'CASH').toUpperCase();
    const CREDIT_VAL_LEN = 12;

    builder.alignCenter().bold(true).text(builder.isScaledRaster ? 'CREDIT SETTLEMENT SUMMARY' : mg + padText('CREDIT SETTLEMENT SUMMARY', LINE_WIDTH, 'center')).bold(false).alignLeft();
    if (payNow > 0) {
      builder.keyValue(`Paid Now (${payModeLabel}):`, `Rs ${payNow.toFixed(2)}`, mg + padText(`Paid Now (${payModeLabel}):`, LINE_WIDTH - CREDIT_VAL_LEN, 'left') + padText(`Rs ${payNow.toFixed(2)}`, CREDIT_VAL_LEN, 'right'));
    }
    builder.keyValue('Total Paid:', `Rs ${totalPaidVal.toFixed(2)}`, mg + padText('Total Paid:', LINE_WIDTH - CREDIT_VAL_LEN, 'left') + padText(`Rs ${totalPaidVal.toFixed(2)}`, CREDIT_VAL_LEN, 'right'));
    if (remVal > 0.005) {
      builder.bold(true).keyValue('Balance Remaining:', `Rs ${remVal.toFixed(2)}`, mg + padText('Balance Remaining:', LINE_WIDTH - CREDIT_VAL_LEN, 'left') + padText(`Rs ${remVal.toFixed(2)}`, CREDIT_VAL_LEN, 'right')).bold(false);
    } else {
      builder.alignCenter().bold(true).text(builder.isScaledRaster ? 'STATUS: CREDIT SETTLED IN FULL' : mg + padText('STATUS: CREDIT SETTLED IN FULL', LINE_WIDTH, 'center')).bold(false).alignLeft();
    }
    builder.line('-', LINE_WIDTH);
  }

  if (data.notes && String(data.notes).trim()) {
    const billNoteLines = wrapTextByWords('NOTE: ' + String(data.notes).trim(), LINE_WIDTH);
    billNoteLines.forEach(bnl => {
      builder.bold(true).text(mg + bnl).bold(false);
    });
    builder.line('-', LINE_WIDTH);
  }

  if (isMarathi) {
    const thanksBuf = renderTextLineToRaster('धन्यवाद! पुन्हा भेट द्या!', { ...paperOpt, align: 'center', bold: true });
    if (thanksBuf.length > 0) {
      builder.bufferList.push(thanksBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.alignLeft().text(mg + padText('Thank You! Visit Again!', LINE_WIDTH, 'center'));
    }
  } else {
    builder.alignCenter().text(builder.isScaledRaster ? 'Thank You! Visit Again!' : mg + padText('Thank You! Visit Again!', LINE_WIDTH, 'center')).alignLeft();
  }
  builder.bold(false);

  // Add ESC/POS Bitmap Raster Branding Footer ("⚡ Powered by BestBill™")
  const brandBuffer = getBrandingRasterBuffer(is58mm);
  if (brandBuffer && brandBuffer.length > 0) {
    builder.alignCenter();
    builder.bufferList.push(brandBuffer);
    builder.bufferList.push(Buffer.from([0x0A]));
  }

  if (!data.isPaid && data.upiId) {
    if (isMarathi) {
      const upiBuf = renderTextLineToRaster('[युपीआय द्वारे पेमेंट करा]', { ...paperOpt, align: 'center' });
      if (upiBuf.length > 0) {
        builder.bufferList.push(upiBuf);
        builder.bufferList.push(Buffer.from([0x0A]));
      } else {
        builder.text(mg + padText('[Scan to Pay via UPI]', LINE_WIDTH, 'center'));
      }
    } else {
      builder.text(mg + padText('[Scan to Pay via UPI]', LINE_WIDTH, 'center'));
    }
    builder.alignCenter();
    const qrAmount = (data.isCreditSettlement && Number(data.creditRemainingAmount || 0) > 0)
      ? Number(data.creditRemainingAmount)
      : finalAmount;
    const upiLink = `upi://pay?pa=${data.upiId}&pn=${encodeURIComponent(hName)}&am=${Math.round(qrAmount)}&cu=INR`;
    const qrBuffer = getQRCodeBuffer(upiLink, is58mm);
    builder.bufferList.push(qrBuffer);
  }

  builder.feed(3)
    .cut();

  return builder.build();
}

/**
 * Formats a Cancelled Order Ticket / Slip into an ESC/POS Buffer.
 */
function formatCancelOrder(data) {
  const is58mm = (data.printerSize === '58mm');
  const builder = new EscposBuilder(is58mm, data.printFontSize);
  const LINE_WIDTH = data.charLimit || (is58mm ? 31 : 42);

  let sidePad = 0;
  if (!is58mm && LINE_WIDTH >= 42) {
    sidePad = Math.floor((LINE_WIDTH - 42) / 2);
  }
  const mg = builder.isScaledRaster ? '' : ' '.repeat(sidePad);

  builder.alignCenter().setFontDouble().bold(true).text('*** CANCELLED ORDER ***').bold(false).setFontNormal();
  builder.line('=', LINE_WIDTH);

  const rawOrderNum = String(data.orderNumber || data.id || 'N/A').trim();
  const displayOrd = rawOrderNum.toUpperCase().startsWith('ORD-') ? rawOrderNum : `#${rawOrderNum}`;
  builder.alignLeft().bold(true).keyValue(
    `TABLE NO: ${data.table || 'N/A'}`,
    `ORD NO: ${displayOrd}`,
    mg + padText(`TABLE NO: ${data.table || 'N/A'}`, LINE_WIDTH - 15) + padText(`ORD NO: ${displayOrd}`, 15, 'right')
  ).bold(false);

  const cDate = data.cancelDate ? new Date(data.cancelDate) : new Date();
  builder.text(mg + `DATE: ${formatDateTimeDDMMYYYY(cDate, { includeComma: false })}`);
  builder.text(mg + `By: ${data.cancelledBy || 'Staff'}`);
  if (data.cancellationReason) {
    builder.text(mg + `Reason: ${data.cancellationReason}`);
  }

  builder.line('-', LINE_WIDTH);

  const PRC_LEN = is58mm ? 6 : 8;
  const QTY_LEN = is58mm ? 3 : 4;
  const TOT_LEN = is58mm ? 7 : 8;
  const ACTUAL_ITEM_LEN = LINE_WIDTH - (PRC_LEN + QTY_LEN + TOT_LEN + 3);

  const isMarathi = data.items && data.items.some(i => containsDevanagari(i.name));
  const paperOpt = { paperSize: is58mm ? '58mm' : '80mm', printFontSize: builder.printFontSize };

  if (isMarathi) {
    const headerBuf = renderTableHeaderToRaster({ ...paperOpt, isKOT: false });
    if (headerBuf.length > 0) {
      builder.bufferList.push(headerBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.bold(true).text(
        mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
        padText('PRICE', PRC_LEN, 'right') + ' ' +
        padText('QTY', QTY_LEN, 'right') + ' ' +
        padText('TOTAL', TOT_LEN, 'right')
      ).bold(false);
    }
  } else if (builder.isScaledRaster) {
    const headerBuf = renderTableHeaderToRaster({ ...paperOpt, isKOT: false, isAscii: true, priceFirst: true });
    if (headerBuf.length > 0) {
      builder.bufferList.push(headerBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.bold(true).text(
        mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
        padText('PRICE', PRC_LEN, 'right') + ' ' +
        padText('QTY', QTY_LEN, 'right') + ' ' +
        padText('TOTAL', TOT_LEN, 'right')
      ).bold(false);
    }
  } else {
    builder.bold(true).text(
      mg + padText('ITEM', ACTUAL_ITEM_LEN) + ' ' +
      padText('PRICE', PRC_LEN, 'right') + ' ' +
      padText('QTY', QTY_LEN, 'right') + ' ' +
      padText('TOTAL', TOT_LEN, 'right')
    ).bold(false);
  }

  builder.line('-', LINE_WIDTH);

  (data.items || []).forEach(i => {
    const qty = i.quantity || i.qty || 1;
    const price = parseFloat(i.price || 0);
    const amt = price * qty;

    if (builder.isScaledRaster || containsDevanagari(i.name) || containsDevanagari(i.notes)) {
      try {
        const isAsciiRow = !containsDevanagari(i.name) && !containsDevanagari(i.notes);
        const rowPayload = isAsciiRow ? { ...i, qty, amt: Math.round(amt), price: Math.round(price) } : { ...i, qty, amt, price };
        const rasterBuf = renderItemRowToRaster(rowPayload, { ...paperOpt, priceFirst: isAsciiRow });
        if (rasterBuf && rasterBuf.length > 0) {
          builder.bufferList.push(rasterBuf);
          builder.bufferList.push(Buffer.from([0x0A]));
          return;
        }
      } catch (e) {
        console.error('[DEVANAGARI CANCEL ORDER RENDER ERROR]', e);
      }
    }

    const nameStr = toTitleCase(String(i.name || 'Item'));
    const firstChunk = nameStr.substring(0, ACTUAL_ITEM_LEN);

    builder.text(
      mg + padText(firstChunk, ACTUAL_ITEM_LEN) + ' ' +
      padText(Math.round(price), PRC_LEN, 'right') + ' ' +
      padText(qty, QTY_LEN, 'right') + ' ' +
      padText(Math.round(amt), TOT_LEN, 'right')
    );
  });

  builder.line('-', LINE_WIDTH);
  const totalVal = parseFloat(data.totalAmount || 0);
  const totalText = isMarathi ? `रद्द एकूण रक्कम: ₹ ${Math.round(totalVal)}` : `CANCEL TOTAL: Rs ${Math.round(totalVal)}`;

  if (isMarathi) {
    const totalBuf = renderTextLineToRaster(totalText, { ...paperOpt, align: 'right', bold: true });
    if (totalBuf.length > 0) {
      builder.bufferList.push(totalBuf);
      builder.bufferList.push(Buffer.from([0x0A]));
    } else {
      builder.bold(true).text(mg + padText(totalText, LINE_WIDTH, 'right')).bold(false);
    }
  } else {
    builder.alignRight().bold(true).text(builder.isScaledRaster ? totalText : mg + padText(totalText, LINE_WIDTH, 'right')).bold(false).alignLeft();
  }

  builder.line('=', LINE_WIDTH);

  // Add ESC/POS Bitmap Raster Branding Footer ("⚡ Powered by BestBill™")
  const brandBuffer = getBrandingRasterBuffer(is58mm);
  if (brandBuffer && brandBuffer.length > 0) {
    builder.alignCenter();
    builder.bufferList.push(brandBuffer);
    builder.bufferList.push(Buffer.from([0x0A]));
  }

  builder.feed(3).cut();
  return builder.build();
}

module.exports = {
  formatKOT,
  formatBill,
  formatCancelOrder
};

