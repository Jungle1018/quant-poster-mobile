import { renderPosterToCanvas, preloadPosterAssets } from './poster-renderer.js?v=6';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEPRECATED_MODELS = new Set(['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro']);

const STORAGE_KEYS = {
  apiKey: 'quant_poster_gemini_api_key',
  model: 'quant_poster_gemini_model',
  draft: 'quant_poster_draft_v1'
};

const SAMPLE_1224 = {
  title: '隔日衝籌碼追蹤',
  date: '1224',
  rows: [
    { name: '晶技', code: '3042', price: '118', buyAmount: '6882', buyRatio: '25.2%', buyLots: '571', limitUp: false },
    { name: '創見', code: '2451', price: '291.5', buyAmount: '75569', buyRatio: '22.8%', buyLots: '2606', limitUp: false },
    { name: '定穎投控', code: '3715', price: '151.5', buyAmount: '15123', buyRatio: '4.1%', buyLots: '974', limitUp: false },
    { name: '上銀', code: '2049', price: '379', buyAmount: '26184', buyRatio: '3.5%', buyLots: '676', limitUp: false },
    { name: '台塑化', code: '6505', price: '75', buyAmount: '11724', buyRatio: '3.4%', buyLots: '1503', limitUp: false },
    { name: '中華資安', code: '7765', price: '675', buyAmount: '23294', buyRatio: '2.3%', buyLots: '342', limitUp: true }
  ]
};

const OCR_PROMPT = `你是台灣股市隔日衝籌碼清單辨識專家。請精準擷取這張截圖中的所有股票清單資料，並嚴格只回傳純 JSON（不要 markdown 標記、不要多餘說明）。

輸出 JSON 格式：
{
  "title": "隔日衝籌碼追蹤",
  "date": "MMDD",
  "rows": [
    {
      "name": "股票名稱（繁體中文）",
      "code": "股票代號（4碼或ETF代號，如 3042）",
      "price": "股價（只取股價數字，不含漲跌幅，保留原本小數如 194.5 或 5870）",
      "buyAmount": "買超金額(萬)（純數字字串，不含單位與逗號）",
      "buyRatio": "買超比（保留 %，如 61.3%）",
      "buyLots": "買超張（整數字串，不含逗號）",
      "limitUp": false,
      "limitDown": false
    }
  ]
}

重要判讀規則：
1. 手機看盤軟體常見雙行排版：
   - 第一欄常為上方「股票名稱」、下方「股票代號」（有時股名後方會有星號 * 或下方有「今日漲停／今日跌停」小標籤），請分別拆成 name 與 code（name 不需包含「今日漲停／今日跌停」字樣）。
   - 第二欄常為上方「股價」、下方「▲/▼漲跌幅%」，price 只取上方股價數字。
   - 忽略截圖最上方的頁籤（如 買超金額Top15 / 賣超金額Top15）與最下方的統計區間列（如 1 5 20 60 120 240 天）。
2. date：若截圖有明確日期請轉成 4 碼 MMDD（例如 12/24 -> 1224）；若截圖沒有日期則回傳空字串 ""。
3. title：固定預設 "隔日衝籌碼追蹤"（不要用「買超金額Top15」取代）。
4. limitUp：只要該檔股票符合任一條件即設為 true：①股價數字有紅底/橘紅底色塊；②有「今日漲停」或「漲停」紅字標籤；③漲幅達漲停門檻（約 ▲9.8% ~ ▲10% 且標紅）。否則設為 false。
5. limitDown：只要該檔股票股價有綠底色塊、標註「今日跌停」或「跌停」、或跌幅達跌停門檻（約 ▼9.8% ~ ▼10% 且標綠），則設為 true；否則為 false。
6. 仔細核對「股價 × 買超張 ÷ 10」應約等於「買超金額(萬)」，避免多看或少看一個位數。
7. 完整保留每一列與原本由上到下的順序，不可遺漏。`;

const state = {
  title: SAMPLE_1224.title,
  date: SAMPLE_1224.date,
  layout: 'portrait',
  rows: structuredClone(SAMPLE_1224.rows),
  lastImageBase64: null,
  lastImageMime: 'image/jpeg',
  renderTimer: null
};

const el = {
  screenshotInput: document.getElementById('screenshotInput'),
  dropzone: document.getElementById('dropzone'),
  ocrStatusPill: document.getElementById('ocrStatusPill'),
  uploadPreviewWrap: document.getElementById('uploadPreviewWrap'),
  uploadPreviewImg: document.getElementById('uploadPreviewImg'),
  btnReRecognize: document.getElementById('btnReRecognize'),
  btnClearUpload: document.getElementById('btnClearUpload'),
  ocrLoading: document.getElementById('ocrLoading'),
  ocrFeedback: document.getElementById('ocrFeedback'),
  pasteTextarea: document.getElementById('pasteTextarea'),
  btnParseText: document.getElementById('btnParseText'),
  posterCanvas: document.getElementById('posterCanvas'),
  posterPreviewImg: document.getElementById('posterPreviewImg'),
  posterMeta: document.getElementById('posterMeta'),
  inputTitle: document.getElementById('inputTitle'),
  inputDate: document.getElementById('inputDate'),
  rowsList: document.getElementById('rowsList'),
  btnAddRow: document.getElementById('btnAddRow'),
  btnSample: document.getElementById('btnSample'),
  btnShare: document.getElementById('btnShare'),
  btnDownload: document.getElementById('btnDownload'),
  btnSettings: document.getElementById('btnSettings'),
  settingsModal: document.getElementById('settingsModal'),
  modalBackdrop: document.getElementById('modalBackdrop'),
  btnCloseSettings: document.getElementById('btnCloseSettings'),
  btnSaveSettings: document.getElementById('btnSaveSettings'),
  inputApiKey: document.getElementById('inputApiKey'),
  selectModel: document.getElementById('selectModel'),
  toast: document.getElementById('toast')
};

function todayMMDD() {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${mm}${dd}`;
}

function showToast(msg, duration = 2400) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.toast.classList.add('hidden'), duration);
}

function showFeedback(type, msg) {
  el.ocrFeedback.className = `feedback ${type}`;
  el.ocrFeedback.textContent = msg;
  el.ocrFeedback.classList.remove('hidden');
}

function hideFeedback() {
  el.ocrFeedback.classList.add('hidden');
}

function getSettings() {
  let savedModel = (localStorage.getItem(STORAGE_KEYS.model) || '').trim();
  if (!savedModel || DEPRECATED_MODELS.has(savedModel)) {
    savedModel = DEFAULT_MODEL;
    localStorage.setItem(STORAGE_KEYS.model, savedModel);
  }
  return {
    apiKey: (localStorage.getItem(STORAGE_KEYS.apiKey) || '').trim(),
    model: savedModel
  };
}

function updateOcrStatusBadge() {
  const { apiKey, model } = getSettings();
  if (apiKey) {
    el.ocrStatusPill.textContent = `✅ Gemini AI 截圖辨識已就緒（${model}）`;
    el.ocrStatusPill.className = 'ocr-pill ready';
  } else {
    el.ocrStatusPill.textContent = '⚙️ 首次使用截圖辨識請點右上角填入免費 Gemini API Key';
    el.ocrStatusPill.className = 'ocr-pill warn';
  }
}

function saveDraft() {
  try {
    localStorage.setItem(
      STORAGE_KEYS.draft,
      JSON.stringify({
        title: state.title,
        date: state.date,
        layout: state.layout,
        rows: state.rows
      })
    );
  } catch (_) {
    // Ignore storage quota errors
  }
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.draft);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
      state.title = parsed.title || '隔日衝籌碼追蹤';
      state.date = parsed.date || todayMMDD();
      state.layout = parsed.layout === 'landscape' ? 'landscape' : 'portrait';
      state.rows = parsed.rows;
    }
  } catch (_) {
    // Fallback to sample
  }
}

function parseNumeric(str) {
  const cleaned = String(str ?? '').replace(/[,%\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function checkRowSanity(row) {
  const price = parseNumeric(row.price);
  const lots = parseNumeric(row.buyLots);
  const amount = parseNumeric(row.buyAmount);
  if (price > 0 && lots > 0 && amount > 0) {
    const est = (price * lots) / 10; // 萬
    const diffRatio = Math.abs(est - amount) / Math.max(est, amount);
    if (diffRatio > 0.22) {
      return `⚠ 估算約 ${Math.round(est).toLocaleString()} 萬，建議核對股價／金額／張數`;
    }
  }
  return '';
}

function renderRowsEditor() {
  el.inputTitle.value = state.title;
  el.inputDate.value = state.date;

  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layout === state.layout);
  });

  el.rowsList.innerHTML = '';
  state.rows.forEach((row, idx) => {
    const card = document.createElement('div');
    const limitClass = row.limitUp ? ' is-limit-up' : (row.limitDown ? ' is-limit-down' : '');
    card.className = `row-card${limitClass}`;

    const warnMsg = checkRowSanity(row);
    card.innerHTML = `
      <div class="row-card-top">
        <span class="row-index">${idx + 1}</span>
        <button type="button" class="limit-toggle ${row.limitUp ? 'active' : ''}" data-action="limitUp">
          ${row.limitUp ? '🔥 當日漲停' : '設為漲停'}
        </button>
        <button type="button" class="limit-down-toggle ${row.limitDown ? 'active' : ''}" data-action="limitDown">
          ${row.limitDown ? '❄️ 當日跌停' : '設為跌停'}
        </button>
        <button type="button" class="mini-btn" data-action="up" title="上移">↑</button>
        <button type="button" class="mini-btn" data-action="down" title="下移">↓</button>
        <button type="button" class="mini-btn danger" data-action="delete" title="刪除">✕</button>
      </div>
      <div class="row-inputs-top">
        <div class="cell-field">
          <label>股票名稱</label>
          <input type="text" data-field="name" value="${escapeAttr(row.name)}" placeholder="晶技" />
        </div>
        <div class="cell-field">
          <label>股票代號</label>
          <input type="text" inputmode="numeric" data-field="code" value="${escapeAttr(row.code)}" placeholder="3042" />
        </div>
      </div>
      <div class="row-inputs-bottom">
        <div class="cell-field">
          <label>股價</label>
          <input type="text" inputmode="decimal" data-field="price" value="${escapeAttr(row.price)}" />
        </div>
        <div class="cell-field">
          <label>買超金額(萬)</label>
          <input type="text" inputmode="numeric" data-field="buyAmount" value="${escapeAttr(row.buyAmount)}" />
        </div>
        <div class="cell-field">
          <label>買超比</label>
          <input type="text" data-field="buyRatio" value="${escapeAttr(row.buyRatio)}" />
        </div>
        <div class="cell-field">
          <label>買超張</label>
          <input type="text" inputmode="numeric" data-field="buyLots" value="${escapeAttr(row.buyLots)}" />
        </div>
      </div>
      ${warnMsg ? `<div class="sanity-warn">${warnMsg}</div>` : ''}
    `;

    card.querySelectorAll('input[data-field]').forEach((input) => {
      input.addEventListener('input', (e) => {
        row[e.target.dataset.field] = e.target.value;
        saveDraft();
        schedulePosterRender();
      });
      input.addEventListener('blur', () => {
        if (input.dataset.field === 'buyRatio' && row.buyRatio && !row.buyRatio.includes('%')) {
          row.buyRatio = `${row.buyRatio.trim()}%`;
          input.value = row.buyRatio;
        }
        renderRowsEditor();
        schedulePosterRender(true);
      });
    });

    card.querySelectorAll('button[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.action;
        if (act === 'limitUp') {
          row.limitUp = !row.limitUp;
          if (row.limitUp) row.limitDown = false;
        } else if (act === 'limitDown') {
          row.limitDown = !row.limitDown;
          if (row.limitDown) row.limitUp = false;
        } else if (act === 'up' && idx > 0) {
          [state.rows[idx - 1], state.rows[idx]] = [state.rows[idx], state.rows[idx - 1]];
        } else if (act === 'down' && idx < state.rows.length - 1) {
          [state.rows[idx + 1], state.rows[idx]] = [state.rows[idx], state.rows[idx + 1]];
        } else if (act === 'delete') {
          if (state.rows.length <= 1) {
            showToast('至少需保留 1 檔股票');
            return;
          }
          state.rows.splice(idx, 1);
        }
        saveDraft();
        renderRowsEditor();
        schedulePosterRender(true);
      });
    });

    el.rowsList.appendChild(card);
  });
}

function escapeAttr(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function schedulePosterRender(immediate = false) {
  clearTimeout(state.renderTimer);
  if (immediate) {
    renderPosterNow();
  } else {
    state.renderTimer = setTimeout(renderPosterNow, 120);
  }
}

async function renderPosterNow() {
  try {
    const info = await renderPosterToCanvas(
      el.posterCanvas,
      {
        title: state.title,
        date: state.date,
        rows: state.rows
      },
      { layout: state.layout, scale: 2 }
    );
    el.posterMeta.textContent = `${info.width}×${info.height}`;
    el.posterPreviewImg.src = el.posterCanvas.toDataURL('image/png');
  } catch (err) {
    console.error(err);
    showToast(`渲染失敗：${err.message}`);
  }
}

function compressImageFile(file, maxDim = 1600, quality = 0.90) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式無法解析'));
      img.onload = () => {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/jpeg', quality);
        resolve({
          dataUrl,
          base64: dataUrl.split(',')[1],
          mimeType: 'image/jpeg'
        });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('請選擇圖片檔案');
    return;
  }
  hideFeedback();
  try {
    const compressed = await compressImageFile(file);
    state.lastImageBase64 = compressed.base64;
    state.lastImageMime = compressed.mimeType;
    el.uploadPreviewImg.src = compressed.dataUrl;
    el.uploadPreviewWrap.classList.remove('hidden');
    await runOcr();
  } catch (err) {
    showFeedback('error', err.message);
  }
}

async function callGeminiVision(apiKey, model, imageBase64, mimeType) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: OCR_PROMPT },
            {
              inlineData: {
                mimeType,
                data: imageBase64
              }
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

async function runOcr() {
  if (!state.lastImageBase64) return;
  const { apiKey, model } = getSettings();

  if (!apiKey) {
    openSettingsModal();
    showFeedback('error', '請先在設定中填入您的免費 Google Gemini API Key，填完後點「重新辨識」即可！');
    return;
  }

  hideFeedback();
  el.ocrLoading.classList.remove('hidden');

  try {
    let activeModel = model;
    let result = await callGeminiVision(apiKey, activeModel, state.lastImageBase64, state.lastImageMime);

    // If Google deprecates a model and suggests a replacement in the error message, auto-retry once
    if (!result.ok) {
      const errMsg = result.data?.error?.message || '';
      const suggested = errMsg.match(/models\/(gemini-[a-z0-9.\-]+)/i);
      const fallbackModel = suggested && suggested[1] !== activeModel ? suggested[1] : null;
      if (fallbackModel) {
        activeModel = fallbackModel;
        localStorage.setItem(STORAGE_KEYS.model, activeModel);
        updateOcrStatusBadge();
        result = await callGeminiVision(apiKey, activeModel, state.lastImageBase64, state.lastImageMime);
      }
    }

    if (!result.ok) {
      throw new Error(result.data?.error?.message || `Gemini API 錯誤 (${result.status})`);
    }

    const rawText = result.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);

    if (!parsed || !Array.isArray(parsed.rows) || parsed.rows.length === 0) {
      throw new Error('截圖中找不到股票表格資料，請換一張清晰的清單截圖重試。');
    }

    state.title = parsed.title || '隔日衝籌碼追蹤';
    const hasDate = Boolean(parsed.date && String(parsed.date).trim());
    state.date = hasDate ? String(parsed.date).trim() : todayMMDD();
    state.rows = parsed.rows.map((r) => ({
      name: String(r.name ?? '').trim(),
      code: String(r.code ?? '').trim(),
      price: String(r.price ?? '').trim(),
      buyAmount: String(r.buyAmount ?? '').replace(/,/g, '').trim(),
      buyRatio: formatRatio(r.buyRatio),
      buyLots: String(r.buyLots ?? '').replace(/,/g, '').trim(),
      limitUp: Boolean(r.limitUp),
      limitDown: !r.limitUp && Boolean(r.limitDown)
    }));

    saveDraft();
    renderRowsEditor();
    await renderPosterNow();

    const luCount = state.rows.filter((r) => r.limitUp).length;
    const dateNote = hasDate ? '' : `（截圖無日期，已自動帶入今日 ${state.date}）`;
    showFeedback(
      'success',
      `✅ 辨識完成！共擷取 ${state.rows.length} 檔股票、偵測到 ${luCount} 檔漲停${dateNote}。海報已自動更新！`
    );
    showToast('海報已自動生成，可直接分享到 LINE！');
  } catch (err) {
    console.error(err);
    showFeedback('error', `辨識失敗：${err.message}`);
  } finally {
    el.ocrLoading.classList.add('hidden');
  }
}

function formatRatio(val) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  return s.includes('%') ? s : `${s}%`;
}

function parsePastedText(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsedRows = [];
  for (const line of lines) {
    if (/股票名稱|股票代號/.test(line)) continue;
    const cols = line.split(/[\t,，]+|\s+/).filter(Boolean);
    if (cols.length < 6) continue;
    const limitUp = cols.slice(6).some((t) => /漲停|true|yes|1|紅/i.test(t));
    const limitDown = !limitUp && cols.slice(6).some((t) => /跌停|綠/i.test(t));
    parsedRows.push({
      name: cols[0],
      code: cols[1],
      price: cols[2],
      buyAmount: cols[3],
      buyRatio: formatRatio(cols[4]),
      buyLots: cols[5],
      limitUp,
      limitDown
    });
  }
  return parsedRows;
}

function getOutputFilename() {
  const safeDate = (state.date || todayMMDD()).replace(/[^\w\-]/g, '');
  const suffix = state.layout === 'landscape' ? '_橫式' : '';
  return `隔日衝${safeDate}${suffix}.png`;
}

function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}

async function sharePoster() {
  await renderPosterNow();
  const blob = await canvasToBlob(el.posterCanvas);
  if (!blob) {
    showToast('圖片尚未就緒');
    return;
  }
  const filename = getOutputFilename();
  const file = new File([blob], filename, { type: 'image/png' });

  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: `${state.title} ${state.date}`
      });
      showToast('已開啟系統分享選單');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  downloadBlob(blob, filename);
  showToast('已下載海報圖片（手機也可長按海報存相簿）', 3200);
}

async function downloadPoster() {
  await renderPosterNow();
  const blob = await canvasToBlob(el.posterCanvas);
  if (!blob) return;
  downloadBlob(blob, getOutputFilename());
  showToast(`已下載 ${getOutputFilename()}`);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function openSettingsModal() {
  const { apiKey, model } = getSettings();
  el.inputApiKey.value = apiKey;
  if (![...el.selectModel.options].some((o) => o.value === model)) {
    const opt = document.createElement('option');
    opt.value = model;
    opt.textContent = `${model}（自動套用）`;
    el.selectModel.appendChild(opt);
  }
  el.selectModel.value = model;
  el.settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
  el.settingsModal.classList.add('hidden');
}

el.screenshotInput.addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  if (file) handleImageFile(file);
  e.target.value = '';
});

el.dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  el.dropzone.classList.add('dragover');
});

el.dropzone.addEventListener('dragleave', () => {
  el.dropzone.classList.remove('dragover');
});

el.dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  el.dropzone.classList.remove('dragover');
  const file = e.dataTransfer?.files?.[0];
  if (file) handleImageFile(file);
});

window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        handleImageFile(file);
        break;
      }
    }
  }
});

el.btnReRecognize.addEventListener('click', () => runOcr());
el.btnClearUpload.addEventListener('click', () => {
  state.lastImageBase64 = null;
  el.uploadPreviewWrap.classList.add('hidden');
  hideFeedback();
});

el.btnParseText.addEventListener('click', () => {
  const rows = parsePastedText(el.pasteTextarea.value);
  if (rows.length === 0) {
    showToast('格式無法解析，每行需有 6 個欄位');
    return;
  }
  state.rows = rows;
  saveDraft();
  renderRowsEditor();
  schedulePosterRender(true);
  showToast(`已匯入 ${rows.length} 檔股票`);
});

el.inputTitle.addEventListener('input', (e) => {
  state.title = e.target.value;
  saveDraft();
  schedulePosterRender();
});

el.inputDate.addEventListener('input', (e) => {
  state.date = e.target.value;
  saveDraft();
  schedulePosterRender();
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.layout = btn.dataset.layout;
    saveDraft();
    renderRowsEditor();
    schedulePosterRender(true);
  });
});

el.btnAddRow.addEventListener('click', () => {
  state.rows.push({
    name: '',
    code: '',
    price: '',
    buyAmount: '',
    buyRatio: '',
    buyLots: '',
    limitUp: false,
    limitDown: false
  });
  saveDraft();
  renderRowsEditor();
  schedulePosterRender(true);
});

el.btnSample.addEventListener('click', () => {
  state.title = SAMPLE_1224.title;
  state.date = SAMPLE_1224.date;
  state.rows = structuredClone(SAMPLE_1224.rows);
  saveDraft();
  renderRowsEditor();
  schedulePosterRender(true);
  showToast('已載入 1224 範例清單');
});

el.btnShare.addEventListener('click', sharePoster);
el.btnDownload.addEventListener('click', downloadPoster);

el.btnSettings.addEventListener('click', openSettingsModal);
el.btnCloseSettings.addEventListener('click', closeSettingsModal);
el.modalBackdrop.addEventListener('click', closeSettingsModal);
el.btnSaveSettings.addEventListener('click', () => {
  localStorage.setItem(STORAGE_KEYS.apiKey, el.inputApiKey.value.trim());
  localStorage.setItem(STORAGE_KEYS.model, el.selectModel.value);
  updateOcrStatusBadge();
  closeSettingsModal();
  showToast('設定已儲存於本機');
});

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

async function init() {
  loadDraft();
  renderRowsEditor();
  updateOcrStatusBadge();
  await preloadPosterAssets();
  await renderPosterNow();
}

init();
