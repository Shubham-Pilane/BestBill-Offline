const fs = require('fs');
let createCanvas;
let GlobalFonts;
try {
  const canvasPkg = require('@napi-rs/canvas');
  createCanvas = canvasPkg.createCanvas;
  GlobalFonts = canvasPkg.GlobalFonts;

  // Register system Devanagari font (Nirmala UI / Mangal) on Windows for crisp Marathi printing
  if (GlobalFonts && process.platform === 'win32') {
    const fontPaths = [
      'C:/Windows/Fonts/Nirmala.ttc',
      'C:/Windows/Fonts/nirmala.ttf',
      'C:/Windows/Fonts/mangal.ttf'
    ];
    for (const p of fontPaths) {
      if (fs.existsSync(p)) {
        try {
          GlobalFonts.registerFromPath(p, 'Nirmala UI');
          console.log(`[DevanagariNodeRenderer] Registered font from ${p}`);
          break;
        } catch (e) {
          console.warn(`[DevanagariNodeRenderer] Failed to register font ${p}:`, e.message);
        }
      }
    }
  }
} catch (e) {
  console.warn('[DevanagariNodeRenderer] @napi-rs/canvas not available:', e.message);
  createCanvas = null;
}

// Resolve font scale factor: small = 1.0 (0%), medium = 1.15 (+15%), large = 1.30 (+30%)
function getFontScale(printFontSize) {
  const mode = String(printFontSize || 'small').toLowerCase();
  if (mode === 'medium') return 1.15;
  if (mode === 'large') return 1.30;
  return 1.0;
}

function scaledFontSize(baseSize, printFontSize) {
  return Math.round(baseSize * getFontScale(printFontSize));
}

function getBillColumnWidths(is58mm, scale = 1.0) {
  if (scale > 1) {
    const qtyColWidth = is58mm ? 48 : 68;
    const rateColWidth = is58mm ? 84 : 124;
    const amtColWidth = is58mm ? 92 : 132;
    const totalWidth = is58mm ? 384 : 576;
    const itemColWidth = totalWidth - qtyColWidth - rateColWidth - amtColWidth;
    return { itemColWidth, qtyColWidth, rateColWidth, amtColWidth };
  }
  return {
    itemColWidth: is58mm ? 160 : 260,
    qtyColWidth: is58mm ? 44 : 60,
    rateColWidth: is58mm ? 90 : 128,
    amtColWidth: is58mm ? 90 : 128
  };
}

function wrapTextToWidth(ctx, text, maxWidth) {
  const raw = String(text || '');
  if (!raw.trim()) return [''];
  const words = raw.trim().split(/\s+/);
  const lines = [];
  let currentLine = '';

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }
      if (ctx.measureText(word).width <= maxWidth) {
        currentLine = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        currentLine = chunk;
      }
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines.length > 0 ? lines : [''];
}

// Check if text contains Devanagari Unicode characters (\u0900-\u097F)
function containsDevanagari(text) {
  if (!text) return false;
  return /[\u0900-\u097F]/.test(String(text));
}

// Convert @napi-rs/canvas instance to ESC/POS GS v 0 1-bit raster graphic buffer
function canvasToEscposRaster(canvas) {
  if (!canvas || canvas.width === 0 || canvas.height === 0) {
    return Buffer.alloc(0);
  }

  const ctx = canvas.getContext('2d');
  const width = Math.floor(canvas.width / 8) * 8;
  const height = canvas.height;
  if (width === 0 || height === 0) return Buffer.alloc(0);

  const imgData = ctx.getImageData(0, 0, width, height);
  const pixels = imgData.data;

  const bw = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = pixels[i * 4];
    const g = pixels[i * 4 + 1];
    const b = pixels[i * 4 + 2];
    const a = pixels[i * 4 + 3] / 255;
    const blendedR = r * a + 255 * (1 - a);
    const blendedG = g * a + 255 * (1 - a);
    const blendedB = b * a + 255 * (1 - a);
    const gray = blendedR * 0.299 + blendedG * 0.587 + blendedB * 0.114;
    bw[i] = gray < 180 ? 1 : 0;
  }

  const bytesPerLine = width / 8;
  const xL = bytesPerLine % 256;
  const xH = Math.floor(bytesPerLine / 256);
  const yL = height % 256;
  const yH = Math.floor(height / 256);

  const bytes = [
    0x1D, 0x76, 0x30, 0x00, xL, xH, yL, yH
  ];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < bytesPerLine; x++) {
      let byte = 0;
      for (let b = 0; b < 8; b++) {
        const px = x * 8 + b;
        if (bw[y * width + px] === 1) {
          byte |= (1 << (7 - b));
        }
      }
      bytes.push(byte);
    }
  }

  return Buffer.from(bytes);
}

function renderItemRowToRaster(itemData, options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const scale = getFontScale(options.printFontSize);
  const fontSize = options.fontSize || parseInt(process.env.TEST_FONT_SIZE) || scaledFontSize(28, options.printFontSize);
  const lineHeight = Math.ceil(fontSize * 1.4);

  const { itemColWidth, qtyColWidth, rateColWidth, amtColWidth } = getBillColumnWidths(is58mm, scale);
  const priceFirst = Boolean(options.priceFirst);

  const itemX = 0;
  const rateX = priceFirst ? itemColWidth : (itemColWidth + qtyColWidth);
  const qtyX = priceFirst ? (itemColWidth + rateColWidth) : itemColWidth;
  const amtX = itemColWidth + qtyColWidth + rateColWidth;

  const fontStack = `normal ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const tempCanvas = createCanvas(totalWidth, 100);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.font = fontStack;

  const noteSuffix = itemData.notes && String(itemData.notes).trim() ? ` (${String(itemData.notes).trim()})` : '';
  const fullName = String(itemData.name || '').trim() + noteSuffix;
  const nameLines = wrapTextToWidth(tempCtx, fullName, itemColWidth - 6);

  const totalHeight = nameLines.length * lineHeight + 6;
  const canvas = createCanvas(totalWidth, totalHeight);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  ctx.fillStyle = '#000000';
  ctx.font = fontStack;
  ctx.textBaseline = 'top';

  nameLines.forEach((lineText, idx) => {
    const y = idx * lineHeight + 3;
    ctx.fillText(lineText, itemX + 2, y);
  });

  const primaryY = 3;
  const qtyStr = String(itemData.qty || itemData.quantity || '1');
  const rateStr = String(itemData.price !== undefined ? itemData.price : (itemData.rate !== undefined ? itemData.rate : '0'));
  const amtStr = String(itemData.amt !== undefined ? itemData.amt : ((Number(qtyStr) * Number(rateStr)) || '0'));

  const qtyMetrics = ctx.measureText(qtyStr);
  const qtyDrawX = qtyX + Math.max(0, (qtyColWidth - qtyMetrics.width) / 2);
  ctx.fillText(qtyStr, qtyDrawX, primaryY);

  const rateMetrics = ctx.measureText(rateStr);
  const rateDrawX = rateX + Math.max(0, rateColWidth - rateMetrics.width - 2);
  ctx.fillText(rateStr, rateDrawX, primaryY);

  const amtMetrics = ctx.measureText(amtStr);
  const amtDrawX = amtX + Math.max(0, amtColWidth - amtMetrics.width - 2);
  ctx.fillText(amtStr, amtDrawX, primaryY);

  return canvasToEscposRaster(canvas);
}

function renderKOTItemRowToRaster(itemData, options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const scale = getFontScale(options.printFontSize);
  const fontSize = options.fontSize || scaledFontSize(28, options.printFontSize);
  const lineHeight = Math.ceil(fontSize * 1.4);

  const qtyColWidth = scale > 1 ? (is58mm ? 74 : 96) : (is58mm ? 64 : 80);
  const itemColWidth = totalWidth - qtyColWidth;

  const fontStack = `normal ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const tempCanvas = createCanvas(totalWidth, 100);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.font = fontStack;

  const noteSuffix = itemData.notes && String(itemData.notes).trim() ? ` (${String(itemData.notes).trim()})` : '';
  const fullName = String(itemData.name || '').trim() + noteSuffix;
  const nameLines = wrapTextToWidth(tempCtx, fullName, itemColWidth - 6);

  const totalHeight = nameLines.length * lineHeight + 6;
  const canvas = createCanvas(totalWidth, totalHeight);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  ctx.fillStyle = '#000000';
  ctx.font = fontStack;
  ctx.textBaseline = 'top';

  nameLines.forEach((lineText, idx) => {
    const y = idx * lineHeight + 3;
    ctx.fillText(lineText, 2, y);
  });

  const qtyStr = String(itemData.qty || itemData.quantity || '1');
  const qtyMetrics = ctx.measureText(qtyStr);
  const qtyDrawX = itemColWidth + Math.max(0, qtyColWidth - qtyMetrics.width - 4);
  ctx.fillText(qtyStr, qtyDrawX, 3);

  return canvasToEscposRaster(canvas);
}

function renderTextLineToRaster(text, options = {}) {
  if (!createCanvas || text === undefined || text === null) return Buffer.alloc(0);
  const rawText = String(text);
  if (!rawText) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const baseSize = options.isTitle ? 34 : 26;
  const envSize = options.isTitle ? parseInt(process.env.TEST_TITLE_FONT_SIZE) : parseInt(process.env.TEST_TEXT_FONT_SIZE);
  const fontSize = options.fontSize || envSize || scaledFontSize(baseSize, options.printFontSize);
  const align = options.align || 'left';
  const isBold = options.bold !== false;

  const fontStack = `${isBold ? 'bold' : 'normal'} ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const lineHeight = Math.ceil(fontSize * 1.4);
  const tempCanvas = createCanvas(totalWidth, 100);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.font = fontStack;

  const lines = options.wrap ? wrapTextToWidth(tempCtx, rawText, totalWidth - 8) : [rawText];
  const totalHeight = lines.length * lineHeight + 8;

  const canvas = createCanvas(totalWidth, totalHeight);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  ctx.fillStyle = '#000000';
  ctx.font = fontStack;
  ctx.textBaseline = 'middle';

  lines.forEach((lineText, idx) => {
    const metrics = ctx.measureText(lineText);
    let x = 4;
    if (align === 'center') {
      x = Math.max(0, (totalWidth - metrics.width) / 2);
    } else if (align === 'right') {
      x = Math.max(0, totalWidth - metrics.width - 4);
    }
    const y = idx * lineHeight + lineHeight / 2 + 4;
    ctx.fillText(lineText, x, y);
  });

  return canvasToEscposRaster(canvas);
}

function renderKeyValueLineToRaster(leftText, rightText, options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const fontSize = options.fontSize || scaledFontSize(26, options.printFontSize);
  const isBold = Boolean(options.bold);
  const fontStack = `${isBold ? 'bold' : 'normal'} ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const tempCanvas = createCanvas(totalWidth, 100);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.font = fontStack;

  const rightStr = String(rightText || '');
  const leftStr = String(leftText || '');
  const rightWidth = tempCtx.measureText(rightStr).width;
  const maxLeftWidth = Math.max(80, totalWidth - rightWidth - 16);
  const leftLines = wrapTextToWidth(tempCtx, leftStr, maxLeftWidth);

  const lineHeight = Math.ceil(fontSize * 1.4);
  const totalHeight = leftLines.length * lineHeight + 6;
  const canvas = createCanvas(totalWidth, totalHeight);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, totalHeight);
  ctx.fillStyle = '#000000';
  ctx.font = fontStack;
  ctx.textBaseline = 'top';

  leftLines.forEach((lineText, idx) => {
    ctx.fillText(lineText, 4, idx * lineHeight + 3);
  });
  ctx.fillText(rightStr, Math.max(4, totalWidth - rightWidth - 4), 3);

  return canvasToEscposRaster(canvas);
}

function renderRuleLineToRaster(char = '-', options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const isDouble = char === '=';
  const height = isDouble ? 12 : 10;

  const canvas = createCanvas(totalWidth, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, height);
  ctx.fillStyle = '#000000';

  if (isDouble) {
    ctx.fillRect(2, 3, totalWidth - 4, 2);
    ctx.fillRect(2, 7, totalWidth - 4, 2);
  } else {
    ctx.fillRect(2, 4, totalWidth - 4, 2);
  }

  return canvasToEscposRaster(canvas);
}

function renderTableHeaderToRaster(options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const scale = getFontScale(options.printFontSize);
  const fontSize = options.fontSize || parseInt(process.env.TEST_TEXT_FONT_SIZE) || scaledFontSize(26, options.printFontSize);
  const lineHeight = Math.ceil(fontSize * 1.4);
  const isKOT = options.isKOT || false;
  const isAscii = Boolean(options.isAscii);

  const fontStack = `bold ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const canvas = createCanvas(totalWidth, lineHeight + 8);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, lineHeight + 8);

  ctx.fillStyle = '#000000';
  ctx.font = fontStack;
  ctx.textBaseline = 'middle';

  const centerY = (lineHeight + 8) / 2;

  if (isKOT) {
    ctx.fillText(isAscii ? 'ITEM' : 'पदार्थ', 4, centerY);
    const qtyLabel = isAscii ? 'QTY' : 'नग';
    const qtyMetrics = ctx.measureText(qtyLabel);
    ctx.fillText(qtyLabel, totalWidth - qtyMetrics.width - 4, centerY);
  } else {
    const { itemColWidth, qtyColWidth, rateColWidth, amtColWidth } = getBillColumnWidths(is58mm, scale);
    const priceFirst = Boolean(options.priceFirst);

    const rateX = priceFirst ? itemColWidth : (itemColWidth + qtyColWidth);
    const qtyX = priceFirst ? (itemColWidth + rateColWidth) : itemColWidth;
    const amtX = itemColWidth + qtyColWidth + rateColWidth;

    const itemLabel = isAscii ? 'ITEM' : 'पदार्थ';
    const rateLabel = isAscii ? 'PRICE' : 'दर';
    const qtyLabel = isAscii ? 'QTY' : 'नग';
    const amtLabel = isAscii ? 'TOTAL' : 'एकूण';

    ctx.fillText(itemLabel, 4, centerY);

    const rateMetrics = ctx.measureText(rateLabel);
    ctx.fillText(rateLabel, rateX + Math.max(0, rateColWidth - rateMetrics.width - 4), centerY);

    const qtyMetrics = ctx.measureText(qtyLabel);
    ctx.fillText(qtyLabel, qtyX + Math.max(0, (qtyColWidth - qtyMetrics.width) / 2), centerY);

    const amtMetrics = ctx.measureText(amtLabel);
    ctx.fillText(amtLabel, amtX + Math.max(0, amtColWidth - amtMetrics.width - 4), centerY);
  }

  return canvasToEscposRaster(canvas);
}

module.exports = {
  getFontScale,
  scaledFontSize,
  containsDevanagari,
  canvasToEscposRaster,
  renderItemRowToRaster,
  renderKOTItemRowToRaster,
  renderTextLineToRaster,
  renderKeyValueLineToRaster,
  renderRuleLineToRaster,
  renderTableHeaderToRaster
};
