// High-resolution HTML5 Canvas 2D Poster Renderer
// Matches the upgraded black-gold luxury portrait (4:5 + auto-extend) and 16:9 landscape design.
// Works identically across iOS Safari, Android Chrome, LINE in-app browser, and Desktop.

const ASSET_CACHE = {
  loaded: false,
  bg: null,
  qr: null,
  logo: null
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`無法載入素材圖片：${src}`));
    img.src = src;
  });
}

export async function preloadPosterAssets() {
  if (ASSET_CACHE.loaded) return ASSET_CACHE;
  const [bg, qr, logo] = await Promise.all([
    loadImage('./assets/bg-marble-portrait.jpg'),
    loadImage('./assets/line-qr.png'),
    loadImage('./assets/logo.png')
  ]);
  ASSET_CACHE.bg = bg;
  ASSET_CACHE.qr = qr;
  ASSET_CACHE.logo = logo;
  ASSET_CACHE.loaded = true;
  return ASSET_CACHE;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCover(ctx, img, x, y, w, h) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function fitFontSize(ctx, text, fontWeight, fontFamily, maxFontSize, minFontSize, maxWidth) {
  let size = maxFontSize;
  while (size > minFontSize) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 1;
  }
  return minFontSize;
}

function formatNumberWithCommas(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  const cleaned = str.replace(/,/g, '');
  if (!/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return str;
  const [intPart, decPart] = cleaned.split('.');
  const sign = (intPart.startsWith('-') || intPart.startsWith('+')) ? intPart[0] : '';
  const digits = sign ? intPart.slice(1) : intPart;
  const formattedInt = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined ? `${sign}${formattedInt}.${decPart}` : `${sign}${formattedInt}`;
}

export function computePosterGeometry(rowCount, layout = 'portrait') {
  const count = Math.max(1, rowCount);
  if (layout === 'landscape') {
    const width = 1920;
    const thFontSize = 44;
    let height = 1080;
    let nameFontSize = 50;
    let codeFontSize = 27;
    let rowFontSize = 48;
    if (count > 8) {
      height = 360 + count * 104;
      nameFontSize = 42;
      codeFontSize = 23;
      rowFontSize = 42;
    } else if (count > 6) {
      nameFontSize = 44;
      codeFontSize = 24;
      rowFontSize = 44;
    }
    return { width, height, thFontSize, nameFontSize, codeFontSize, rowFontSize };
  }

  // Portrait (default, mobile LINE optimized — 5 wider columns with bold large typography)
  const width = 1080;
  const thFontSize = 32;
  let height = 1350;
  let nameFontSize = 52;
  let codeFontSize = 28;
  let rowFontSize = 50;
  if (count <= 4) {
    height = 1080;
    nameFontSize = 52;
    codeFontSize = 28;
    rowFontSize = 50;
  } else if (count <= 6) {
    height = 1350;
    nameFontSize = 52;
    codeFontSize = 28;
    rowFontSize = 50;
  } else if (count <= 8) {
    height = 1350;
    nameFontSize = 44;
    codeFontSize = 24;
    rowFontSize = 44;
  } else {
    height = 440 + count * 124;
    nameFontSize = 45;
    codeFontSize = 25;
    rowFontSize = 45;
  }
  return { width, height, thFontSize, nameFontSize, codeFontSize, rowFontSize };
}

export async function renderPosterToCanvas(canvas, payload, options = {}) {
  const layout = options.layout === 'landscape' ? 'landscape' : 'portrait';
  const scale = options.scale || 2;

  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch (_) {
      // Continue cleanly with system CJK fonts
    }
  }

  const assets = await preloadPosterAssets();
  const title = (payload.title || '隔日衝籌碼追蹤').trim() || '隔日衝籌碼追蹤';
  const date = (payload.date || '').trim() || '0000';
  const rows = Array.isArray(payload.rows) && payload.rows.length > 0
    ? payload.rows
    : [{ name: '範例股', code: '0000', price: '-', buyAmount: '-', buyRatio: '-', buyLots: '-', limitUp: false }];

  const geom = computePosterGeometry(rows.length, layout);
  const { width, height, thFontSize, nameFontSize, codeFontSize, rowFontSize } = geom;

  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(scale, scale);

  const SERIF_FONT = '"Noto Serif TC", "DFKai-SB", "Songti TC", "PingFang TC", "Microsoft JhengHei", serif';
  const SANS_FONT = '"Noto Sans TC", "PingFang TC", "Segoe UI", "Microsoft JhengHei", sans-serif';

  // 1. Background image (cover)
  ctx.fillStyle = '#07080C';
  ctx.fillRect(0, 0, width, height);
  drawImageCover(ctx, assets.bg, 0, 0, width, height);

  // 2. Luxury dark vignette overlay
  const radial = ctx.createRadialGradient(
    width * 0.5, height * 0.48, width * 0.1,
    width * 0.5, height * 0.48, Math.max(width, height) * 0.72
  );
  radial.addColorStop(0, 'rgba(6, 8, 12, 0.14)');
  radial.addColorStop(1, 'rgba(4, 5, 8, 0.54)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);

  const vertScrim = ctx.createLinearGradient(0, 0, 0, height);
  vertScrim.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
  vertScrim.addColorStop(0.24, 'rgba(0, 0, 0, 0.08)');
  vertScrim.addColorStop(0.82, 'rgba(0, 0, 0, 0.12)');
  vertScrim.addColorStop(1, 'rgba(0, 0, 0, 0.48)');
  ctx.fillStyle = vertScrim;
  ctx.fillRect(0, 0, width, height);

  // 3. Inner fine gold hairline frame
  ctx.save();
  drawRoundedRectPath(ctx, 14, 14, width - 28, height - 28, 18);
  ctx.strokeStyle = 'rgba(242, 208, 134, 0.28)';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();

  // Layout paddings
  const padX = layout === 'landscape' ? 56 : 42;
  const padTop = layout === 'landscape' ? 30 : 36;
  const padBottom = layout === 'landscape' ? 28 : 34;
  const contentW = width - padX * 2;

  // 4. Header Right (QR + Enlarged Logo)
  const logoH = layout === 'landscape' ? 216 : 212;
  const logoW = Math.round(logoH * (173 / 212));
  const qrSize = layout === 'landscape' ? 186 : 174;
  const headerGap = 14;

  const logoX = width - padX - logoW;
  const qrX = logoX - headerGap - qrSize;
  const logoY = padTop;
  const qrY = padTop + Math.round((logoH - qrSize) / 2);

  // QR Card
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  drawRoundedRectPath(ctx, qrX, qrY, qrSize, qrSize, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, qrX, qrY, qrSize, qrSize, 14);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(assets.qr, qrX + 8, qrY + 8, qrSize - 16, qrSize - 16);
  ctx.imageSmoothingEnabled = true;
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, qrX, qrY, qrSize, qrSize, 14);
  ctx.strokeStyle = 'rgba(244, 212, 142, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Logo Card (Enlarged)
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRectPath(ctx, logoX, logoY, logoW, logoH, 16);
  ctx.fillStyle = '#041D37';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, logoX, logoY, logoW, logoH, 16);
  ctx.clip();
  drawImageCover(ctx, assets.logo, logoX, logoY, logoW, logoH);
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, logoX, logoY, logoW, logoH, 16);
  ctx.strokeStyle = 'rgba(244, 212, 142, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();

  // 5. Header Left (Enlarged Red Pill Title + Date + Count Badge)
  const maxTitleBoxW = qrX - padX - 20;
  const targetTitleSize = layout === 'landscape' ? 76 : 66;
  const pillPadX = layout === 'landscape' ? 40 : 32;
  const titleFontSize = fitFontSize(ctx, title, '900', SERIF_FONT, targetTitleSize, 34, maxTitleBoxW - pillPadX * 2 - 8);

  ctx.font = `900 ${titleFontSize}px ${SERIF_FONT}`;
  const titleMetrics = ctx.measureText(title);
  const pillH = Math.round(titleFontSize * 1.56);
  const pillW = Math.min(maxTitleBoxW, Math.ceil(titleMetrics.width + pillPadX * 2 + 12));
  const pillX = padX;
  const pillY = padTop + 8;

  // Red Pill Fill & Glow
  ctx.save();
  ctx.shadowColor = 'rgba(218, 30, 40, 0.45)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  const pillGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY + pillH);
  pillGrad.addColorStop(0, '#F43330');
  pillGrad.addColorStop(0.58, '#DA1E28');
  pillGrad.addColorStop(1, '#B5121D');
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = pillGrad;
  ctx.fill();
  ctx.restore();

  // Pill gold border + subtle top inner gleam
  ctx.save();
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.strokeStyle = 'rgba(255, 224, 158, 0.62)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  // Pill Title Text
  ctx.save();
  ctx.font = `900 ${titleFontSize}px ${SERIF_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(72, 4, 8, 0.55)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillText(title, pillX + pillW / 2, pillY + pillH / 2 + 1);
  ctx.restore();

  // Date Row
  const dateRowY = pillY + pillH + (layout === 'landscape' ? 20 : 24);
  const barX = padX + 10;
  const barH = 50;

  ctx.save();
  ctx.shadowColor = 'rgba(245, 208, 122, 0.55)';
  ctx.shadowBlur = 14;
  const barGrad = ctx.createLinearGradient(barX, dateRowY, barX, dateRowY + barH);
  barGrad.addColorStop(0, '#F8E2A6');
  barGrad.addColorStop(1, '#C99132');
  drawRoundedRectPath(ctx, barX, dateRowY, 6, barH, 3);
  ctx.fillStyle = barGrad;
  ctx.fill();
  ctx.restore();

  // Date Text
  ctx.save();
  ctx.font = `900 60px ${SANS_FONT}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  const dateX = barX + 22;
  const dateMidY = dateRowY + barH / 2 + 2;
  ctx.fillText(date, dateX, dateMidY);
  const dateWidth = ctx.measureText(date).width;
  ctx.restore();

  // Count Badge ("共 N 檔")
  const badgeText = `共 ${rows.length} 檔`;
  ctx.save();
  ctx.font = `700 23px ${SANS_FONT}`;
  const badgeTextW = ctx.measureText(badgeText).width;
  const badgeW = Math.ceil(badgeTextW + 34);
  const badgeH = 42;
  const badgeX = dateX + dateWidth + 18;
  const badgeY = dateRowY + (barH - badgeH) / 2;

  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, badgeH / 2);
  ctx.fillStyle = 'rgba(12, 14, 20, 0.74)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(242, 206, 128, 0.62)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#F7DFA0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);
  ctx.restore();

  // 6. Main Table Geometry
  const headerBottom = Math.max(logoY + logoH, dateRowY + barH);
  const tableTop = headerBottom + (layout === 'landscape' ? 20 : 24);
  const footerH = 38;
  const footerGap = layout === 'landscape' ? 16 : 20;
  const tableBottom = height - padBottom - footerH - footerGap;
  const tableX = padX;
  const tableW = contentW;
  const tableH = tableBottom - tableTop;
  const tableRadius = 16;

  const colRatios = [0.240, 0.175, 0.225, 0.180, 0.180];
  const colXs = [tableX];
  const colWs = colRatios.map((r) => tableW * r);
  for (let i = 0; i < colWs.length - 1; i++) {
    colXs.push(colXs[i] + colWs[i]);
  }

  const thHeight = layout === 'landscape' ? 88 : 94;
  const bodyH = tableH - thHeight;
  const rowH = bodyH / rows.length;

  // Table outer shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 18;
  drawRoundedRectPath(ctx, tableX, tableTop, tableW, tableH, tableRadius);
  ctx.fillStyle = 'rgba(8, 10, 14, 0.50)';
  ctx.fill();
  ctx.restore();

  // Clip interior of rounded table
  ctx.save();
  drawRoundedRectPath(ctx, tableX, tableTop, tableW, tableH, tableRadius);
  ctx.clip();

  // Table Header Background
  const thGrad = ctx.createLinearGradient(0, tableTop, 0, tableTop + thHeight);
  thGrad.addColorStop(0, 'rgba(66, 70, 78, 0.94)');
  thGrad.addColorStop(0.52, 'rgba(28, 30, 36, 0.96)');
  thGrad.addColorStop(1, 'rgba(14, 16, 20, 0.98)');
  ctx.fillStyle = thGrad;
  ctx.fillRect(tableX, tableTop, tableW, thHeight);

  // Table Header Labels (5 merged columns)
  const headers = ['股票 / 代號', '股價', '買超金額(萬)', '買超比', '買超張'];
  headers.forEach((label, idx) => {
    const cx = colXs[idx] + colWs[idx] / 2;
    const cy = tableTop + thHeight / 2 + 1;
    const fitSize = fitFontSize(ctx, label, '800', SERIF_FONT, thFontSize, 22, colWs[idx] - 14);
    ctx.save();
    ctx.font = `800 ${fitSize}px ${SERIF_FONT}`;
    ctx.fillStyle = '#FF754F';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.fillText(label, cx, cy);
    ctx.restore();
  });

  // Table Body Rows
  rows.forEach((row, rIdx) => {
    const ry = tableTop + thHeight + rIdx * rowH;
    const midY = ry + rowH / 2 + 1;

    // Col 1: Royal Blue Gradient (Merged Stock Name + Code)
    const blueGrad = ctx.createLinearGradient(colXs[0], ry, colXs[0] + colWs[0], ry);
    blueGrad.addColorStop(0, 'rgba(13, 21, 70, 0.95)');
    blueGrad.addColorStop(0.55, 'rgba(26, 40, 142, 0.95)');
    blueGrad.addColorStop(1, 'rgba(44, 62, 208, 0.95)');
    ctx.fillStyle = blueGrad;
    ctx.fillRect(colXs[0], ry, colWs[0], rowH);

    // Cols 2-5: Alternating Obsidian
    ctx.fillStyle = rIdx % 2 === 1 ? 'rgba(18, 21, 30, 0.74)' : 'rgba(8, 10, 15, 0.68)';
    ctx.fillRect(colXs[1], ry, tableW - colWs[0], rowH);

    // Limit-Up (Red-Orange) or Limit-Down (Green) Highlight on Price Cell (Col 2, index 1)
    if (row.limitUp) {
      const luGrad = ctx.createLinearGradient(colXs[1], ry, colXs[1] + colWs[1], ry + rowH);
      luGrad.addColorStop(0, '#FF1E2D');
      luGrad.addColorStop(0.54, '#FF5722');
      luGrad.addColorStop(1, '#FF8C32');
      ctx.fillStyle = luGrad;
      ctx.fillRect(colXs[1], ry, colWs[1], rowH);

      const glow = ctx.createRadialGradient(
        colXs[1] + colWs[1] / 2, ry + rowH / 2, 4,
        colXs[1] + colWs[1] / 2, ry + rowH / 2, colWs[1] * 0.72
      );
      glow.addColorStop(0, 'rgba(255, 232, 168, 0.22)');
      glow.addColorStop(1, 'rgba(255, 232, 168, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(colXs[1], ry, colWs[1], rowH);
    } else if (row.limitDown) {
      const ldGrad = ctx.createLinearGradient(colXs[1], ry, colXs[1] + colWs[1], ry + rowH);
      ldGrad.addColorStop(0, '#047857');
      ldGrad.addColorStop(0.54, '#16A34A');
      ldGrad.addColorStop(1, '#22C55E');
      ctx.fillStyle = ldGrad;
      ctx.fillRect(colXs[1], ry, colWs[1], rowH);

      const glow = ctx.createRadialGradient(
        colXs[1] + colWs[1] / 2, ry + rowH / 2, 4,
        colXs[1] + colWs[1] / 2, ry + rowH / 2, colWs[1] * 0.72
      );
      glow.addColorStop(0, 'rgba(187, 247, 208, 0.22)');
      glow.addColorStop(1, 'rgba(187, 247, 208, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(colXs[1], ry, colWs[1], rowH);
    }

    // Col 1 Text: Stacked Stock Name (top) + Stock Code (bottom)
    const stockName = String(row.name ?? '').trim();
    const stockCode = String(row.code ?? '').trim();
    const col1Cx = colXs[0] + colWs[0] / 2;

    if (stockCode) {
      const nSize = fitFontSize(ctx, stockName, '900', SERIF_FONT, nameFontSize, 22, colWs[0] - 18);
      const cSize = fitFontSize(ctx, stockCode, '700', SANS_FONT, codeFontSize, 18, colWs[0] - 18);
      const gap = Math.max(6, Math.round(rowH * 0.055));
      const totalStackH = nSize + gap + cSize;
      const nameY = ry + (rowH - totalStackH) / 2 + nSize * 0.52;
      const codeY = ry + (rowH - totalStackH) / 2 + nSize + gap + cSize * 0.52;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${nSize}px ${SERIF_FONT}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillText(stockName, col1Cx, nameY);

      ctx.font = `700 ${cSize}px ${SANS_FONT}`;
      ctx.fillStyle = 'rgba(214, 232, 255, 0.92)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetY = 1;
      ctx.fillText(stockCode, col1Cx, codeY);
      ctx.restore();
    } else {
      const nSize = fitFontSize(ctx, stockName, '900', SERIF_FONT, nameFontSize, 22, colWs[0] - 18);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${nSize}px ${SERIF_FONT}`;
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillText(stockName, col1Cx, midY);
      ctx.restore();
    }

    // Cols 2-5 Numeric Values with thousands commas: [price, buyAmount, buyRatio, buyLots]
    const numValues = [
      formatNumberWithCommas(row.price),
      formatNumberWithCommas(row.buyAmount),
      String(row.buyRatio ?? ''),
      formatNumberWithCommas(row.buyLots)
    ];

    numValues.forEach((val, nIdx) => {
      const cIdx = nIdx + 1;
      const cx = colXs[cIdx] + colWs[cIdx] / 2;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const isLimitUpPrice = cIdx === 1 && Boolean(row.limitUp);
      const isLimitDownPrice = cIdx === 1 && !row.limitUp && Boolean(row.limitDown);
      const isRatio = cIdx === 3;
      const weight = (isLimitUpPrice || isLimitDownPrice) ? '900' : (isRatio ? '800' : '700');
      const size = fitFontSize(ctx, val, weight, SANS_FONT, rowFontSize, 22, colWs[cIdx] - 16);
      ctx.font = `${weight} ${size}px ${SANS_FONT}`;

      if (isLimitUpPrice) {
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = 'rgba(96, 10, 0, 0.55)';
      } else if (isLimitDownPrice) {
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = 'rgba(2, 44, 24, 0.6)';
      } else if (isRatio) {
        ctx.fillStyle = '#FCE9B8';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
      } else {
        ctx.fillStyle = '#F8FAFC';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
      }
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2;
      ctx.fillText(val, cx, midY);
      ctx.restore();
    });

    // Horizontal grid line between rows
    if (rIdx > 0) {
      ctx.beginPath();
      ctx.moveTo(tableX, ry);
      ctx.lineTo(tableX + tableW, ry);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });

  // Vertical grid lines
  for (let i = 1; i < colXs.length; i++) {
    ctx.beginPath();
    ctx.moveTo(colXs[i], tableTop);
    ctx.lineTo(colXs[i], tableTop + tableH);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Gold separator below header row
  ctx.beginPath();
  ctx.moveTo(tableX, tableTop + thHeight);
  ctx.lineTo(tableX + tableW, tableTop + thHeight);
  ctx.strokeStyle = 'rgba(244, 212, 142, 0.82)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore(); // End table clip

  // Outer Champagne-Gold Table Border
  ctx.save();
  drawRoundedRectPath(ctx, tableX, tableTop, tableW, tableH, tableRadius);
  ctx.strokeStyle = 'rgba(244, 212, 142, 0.78)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // 7. Footer (Legend + Disclaimer)
  const footerMidY = tableBottom + footerGap + footerH / 2;
  const hasLimitDown = rows.some((r) => !r.limitUp && Boolean(r.limitDown));

  // Legend Swatch (Limit-Up)
  const swX = padX + 6;
  const swSize = 22;
  const swY = footerMidY - swSize / 2;
  ctx.save();
  const swGrad = ctx.createLinearGradient(swX, swY, swX + swSize, swY + swSize);
  swGrad.addColorStop(0, '#FF1E2D');
  swGrad.addColorStop(1, '#FF8C32');
  drawRoundedRectPath(ctx, swX, swY, swSize, swSize, 5);
  ctx.fillStyle = swGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  const upLabel = hasLimitDown ? '紅橘底漲停' : '紅橘底標示為當日漲停';
  ctx.save();
  ctx.font = `700 20px ${SANS_FONT}`;
  ctx.fillStyle = 'rgba(247, 223, 160, 0.94)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.fillText(upLabel, swX + swSize + 10, footerMidY + 1);
  const upLabelW = ctx.measureText(upLabel).width;
  ctx.restore();

  if (hasLimitDown) {
    const sw2X = swX + swSize + 10 + upLabelW + 18;
    ctx.save();
    const sw2Grad = ctx.createLinearGradient(sw2X, swY, sw2X + swSize, swY + swSize);
    sw2Grad.addColorStop(0, '#047857');
    sw2Grad.addColorStop(1, '#22C55E');
    drawRoundedRectPath(ctx, sw2X, swY, swSize, swSize, 5);
    ctx.fillStyle = sw2Grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = `700 20px ${SANS_FONT}`;
    ctx.fillStyle = 'rgba(187, 247, 208, 0.95)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.fillText('綠底跌停', sw2X + swSize + 10, footerMidY + 1);
    ctx.restore();
  }

  ctx.save();
  ctx.font = `500 19px ${SANS_FONT}`;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.76)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.fillText('※ 籌碼資料僅供追蹤筆記參考，非投資建議', width - padX - 6, footerMidY + 1);
  ctx.restore();

  ctx.restore(); // End scale

  return {
    width: canvas.width,
    height: canvas.height,
    logicalWidth: width,
    logicalHeight: height
  };
}
