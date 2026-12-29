# 量化玩家｜隔日衝海報手機版（GitHub Pages 上架指南）

本資料夾（`mobile-app/`）是**完全免費、純靜態、免編譯**的手機網頁 App（PWA），可直接部署到 **GitHub Pages**，手機開啟後「加入主畫面」就像原生 App 一樣使用。

---

## 一、發佈到 GitHub Pages 步驟

1. 在 GitHub 建立一個公開儲存庫（例如 `quant-poster-mobile`）。
2. 將本資料夾（`mobile-app/`）內的所有檔案上傳至該儲存庫根目錄（包含 `index.html`、`app.js`、`styles.css`、`poster-renderer.js`、`manifest.json`、`sw.js`、`.nojekyll` 與 `assets/`）。
3. 進入該儲存庫的 **Settings → Pages**：
   - **Source** 選 `Deploy from a branch`
   - **Branch** 選 `main`、資料夾選 `/ (root)` → 點 **Save**。
4. 等待約 1 分鐘即可取得永久免費 HTTPS 網址：
   `https://<您的GitHub帳號>.github.io/quant-poster-mobile/`

---

## 二、首次使用：填入免費 Google Gemini API Key

1. 前往 [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey) 免費建立一組 API Key。
2. 用手機打開您的 GitHub Pages 網址 → 點右上角 **`⚙️`** → 貼上 API Key（預設使用最新 **`gemini-3.5-flash-lite`**）→ 儲存。
   - API Key **只保存在您自己手機的瀏覽器本機空間**，直接連線 Google 官方 API，絕不會上傳到 GitHub 或任何第三方伺服器。

---

## 三、加入手機主畫面（一鍵開 App）

- **iPhone（Safari）**：打開網址 → 底部中間「分享」→「加入主畫面」→「新增」。
- **Android（Chrome）**：打開網址 → 右上角 `⋮` →「加到主畫面」／「安裝應用程式」。
