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
  const isLarge = String(options.printFontSize || 'medium').toLowerCase() === 'large';
  const defaultLargeSize = options.isEnglish ? (is58mm ? 26 : 30) : (is58mm ? 32 : 35);
  const fontSize = options.fontSize || parseInt(process.env.TEST_FONT_SIZE) || (isLarge ? defaultLargeSize : 28);
  const lineHeight = Math.ceil(fontSize * 1.4);

  const itemColWidth = is58mm ? 176 : 260;
  const qtyColWidth = is58mm ? 44 : 60;
  const rateColWidth = is58mm ? 80 : 128;
  const amtColWidth = is58mm ? 84 : 128;

  const itemX = 0;
  const qtyX = itemColWidth;
  const rateX = qtyX + qtyColWidth;
  const amtX = rateX + rateColWidth;

  const fontStack = `normal ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const tempCanvas = createCanvas(totalWidth, 100);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.font = fontStack;

  const noteSuffix = itemData.notes && String(itemData.notes).trim() ? ` (${String(itemData.notes).trim()})` : '';
  const fullName = String(itemData.name || '').trim() + noteSuffix;
  const words = fullName.split(/\s+/);
  const nameLines = [];
  let currentLine = '';

  words.forEach(word => {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const metrics = tempCtx.measureText(testLine);
    if (metrics.width <= itemColWidth - 4) {
      currentLine = testLine;
    } else {
      if (currentLine) nameLines.push(currentLine);
      currentLine = word;
    }
  });
  if (currentLine) nameLines.push(currentLine);
  if (nameLines.length === 0) nameLines.push('');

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
  const rateRaw = itemData.price !== undefined ? itemData.price : (itemData.rate || 0);
  const rateStr = String(options.roundNumbers ? Math.round(Number(rateRaw || 0)) : rateRaw);
  const amtRaw = itemData.amt !== undefined ? itemData.amt : (Number(qtyStr) * Number(rateRaw || 0));
  const amtStr = String(options.roundNumbers ? Math.round(Number(amtRaw || 0)) : amtRaw);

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
  const isLarge = String(options.printFontSize || 'medium').toLowerCase() === 'large';
  const defaultLargeSize = options.isEnglish ? (is58mm ? 26 : 30) : (is58mm ? 32 : 35);
  const fontSize = options.fontSize || (isLarge ? defaultLargeSize : 28);
  const lineHeight = Math.ceil(fontSize * 1.4);

  const qtyColWidth = is58mm ? 64 : 80;
  const itemColWidth = totalWidth - qtyColWidth;

  const fontStack = `normal ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const tempCanvas = createCanvas(totalWidth, 100);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.font = fontStack;

  const noteSuffix = itemData.notes && String(itemData.notes).trim() ? ` (${String(itemData.notes).trim()})` : '';
  const fullName = String(itemData.name || '').trim() + noteSuffix;
  const words = fullName.split(/\s+/);
  const nameLines = [];
  let currentLine = '';

  words.forEach(word => {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const metrics = tempCtx.measureText(testLine);
    if (metrics.width <= itemColWidth - 4) {
      currentLine = testLine;
    } else {
      if (currentLine) nameLines.push(currentLine);
      currentLine = word;
    }
  });
  if (currentLine) nameLines.push(currentLine);
  if (nameLines.length === 0) nameLines.push('');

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
  if (!createCanvas || !text) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const isLarge = String(options.printFontSize || 'medium').toLowerCase() === 'large';
  const defaultSize = options.isTitle ? (isLarge ? (is58mm ? 38 : 42) : 34) : (isLarge ? (is58mm ? 29 : 32) : 26);
  const envSize = options.isTitle ? parseInt(process.env.TEST_TITLE_FONT_SIZE) : parseInt(process.env.TEST_TEXT_FONT_SIZE);
  const fontSize = options.fontSize || envSize || defaultSize;
  const align = options.align || 'left';
  const isBold = options.bold !== false;
  const wrap = Boolean(options.wrap);

  const fontStack = `${isBold ? 'bold' : 'normal'} ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const lineHeight = Math.ceil(fontSize * 1.35);

  const tempCanvas = createCanvas(totalWidth, 100);
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.font = fontStack;

  const lines = [];
  if (wrap) {
    const rawLines = String(text).split('\n');
    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        lines.push('');
        continue;
      }
      const words = trimmed.split(/\s+/);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (tempCtx.measureText(candidate).width <= totalWidth - 8) {
          current = candidate;
        } else {
          if (current) lines.push(current);
          current = word;
        }
      }
      if (current) lines.push(current);
    }
  } else {
    lines.push(String(text));
  }
  if (lines.length === 0) lines.push('');

  const totalHeight = lines.length * lineHeight + 6;
  const canvas = createCanvas(totalWidth, totalHeight);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  ctx.fillStyle = '#000000';
  ctx.font = fontStack;
  ctx.textBaseline = 'middle';

  lines.forEach((lineStr, idx) => {
    const metrics = ctx.measureText(lineStr);
    let x = 4;
    if (align === 'center') {
      x = Math.max(0, (totalWidth - metrics.width) / 2);
    } else if (align === 'right') {
      x = Math.max(0, totalWidth - metrics.width - 4);
    }
    const cy = idx * lineHeight + lineHeight / 2 + 3;
    ctx.fillText(lineStr, x, cy);
  });

  return canvasToEscposRaster(canvas);
}

function renderKeyValueLineToRaster(leftText, rightText, options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const isLarge = String(options.printFontSize || 'medium').toLowerCase() === 'large';
  const fontSize = options.fontSize || (isLarge ? (is58mm ? 26 : 30) : 24);
  const isBold = options.bold !== false;
  const fontStack = `${isBold ? 'bold' : 'normal'} ${fontSize}px "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Devanagari", "Segoe UI", Arial, sans-serif`;

  const lineHeight = Math.ceil(fontSize * 1.35);
  const totalHeight = lineHeight + 6;
  const canvas = createCanvas(totalWidth, totalHeight);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  ctx.fillStyle = '#000000';
  ctx.font = fontStack;
  ctx.textBaseline = 'middle';

  const cy = totalHeight / 2;
  const rightStr = String(rightText ?? '');
  const leftStr = String(leftText ?? '');
  const rightMetrics = ctx.measureText(rightStr);
  const rightX = Math.max(4, totalWidth - rightMetrics.width - 4);

  if (options.rightCluster) {
    // Place label just before the right-aligned amount column (like Subtotal / GST lines)
    const amtColWidth = is58mm ? 96 : 136;
    const labelMetrics = ctx.measureText(leftStr);
    const labelX = Math.max(4, totalWidth - amtColWidth - labelMetrics.width - 8);
    ctx.fillText(leftStr, labelX, cy);
    ctx.fillText(rightStr, rightX, cy);
  } else {
    ctx.fillText(leftStr, 4, cy);
    ctx.fillText(rightStr, rightX, cy);
  }

  return canvasToEscposRaster(canvas);
}

function renderRuleLineToRaster(char = '-', options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const height = 10;
  const canvas = createCanvas(totalWidth, height);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, totalWidth, height);

  ctx.fillStyle = '#000000';
  if (char === '=') {
    ctx.fillRect(0, 2, totalWidth, 2);
    ctx.fillRect(0, 6, totalWidth, 2);
  } else {
    for (let x = 0; x < totalWidth; x += 10) {
      ctx.fillRect(x, 4, 6, 2);
    }
  }
  return canvasToEscposRaster(canvas);
}

function renderTableHeaderToRaster(options = {}) {
  if (!createCanvas) return Buffer.alloc(0);
  const paperSize = options.paperSize || '58mm';
  const is58mm = paperSize === '58mm';
  const totalWidth = is58mm ? 384 : 576;
  const isLarge = String(options.printFontSize || 'medium').toLowerCase() === 'large';
  const defaultLarge = options.labels ? (is58mm ? 26 : 30) : (is58mm ? 29 : 32);
  const fontSize = options.fontSize || parseInt(process.env.TEST_TEXT_FONT_SIZE) || (isLarge ? defaultLarge : 26);
  const lineHeight = Math.ceil(fontSize * 1.4);
  const isKOT = options.isKOT || false;
  const labels = options.labels || { item: 'पदार्थ', price: 'दर', qty: 'नग', total: 'एकूण' };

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
    ctx.fillText(labels.item, 4, centerY);
    const qtyMetrics = ctx.measureText(labels.qty);
    ctx.fillText(labels.qty, totalWidth - qtyMetrics.width - 4, centerY);
  } else {
    const itemColWidth = is58mm ? 176 : 260;
    const qtyColWidth = is58mm ? 44 : 60;
    const rateColWidth = is58mm ? 80 : 128;
    const amtColWidth = is58mm ? 84 : 128;

    const qtyX = itemColWidth;
    const rateX = qtyX + qtyColWidth;
    const amtX = rateX + rateColWidth;

    ctx.fillText(labels.item, 4, centerY);

    const rateMetrics = ctx.measureText(labels.price);
    ctx.fillText(labels.price, rateX + Math.max(0, rateColWidth - rateMetrics.width - 4), centerY);

    const qtyMetrics = ctx.measureText(labels.qty);
    ctx.fillText(labels.qty, qtyX + Math.max(0, (qtyColWidth - qtyMetrics.width) / 2), centerY);

    const amtMetrics = ctx.measureText(labels.total);
    ctx.fillText(labels.total, amtX + Math.max(0, amtColWidth - amtMetrics.width - 4), centerY);
  }

  return canvasToEscposRaster(canvas);
}

module.exports = {
  containsDevanagari,
  canvasToEscposRaster,
  renderItemRowToRaster,
  renderKOTItemRowToRaster,
  renderTextLineToRaster,
  renderKeyValueLineToRaster,
  renderRuleLineToRaster,
  renderTableHeaderToRaster
};
