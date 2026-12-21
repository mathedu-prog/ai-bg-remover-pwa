# AI 智慧去背（純前端離線 PWA）

檔案：index.html / manifest.json / sw.js / install.html / 圖示 PNG（由 make_icons.py 產生）

## 部署到 GitHub Pages（逐步）
1. 在 GitHub 建立新 repo（例如 `ai-bg-remover`，Public）。
2. 在本資料夾執行：
```bash
git init -b main
git add .
git commit -m "feat: AI 智慧去背 PWA v1.0.0"
git remote add origin https://github.com/<帳號>/<repo>.git
git push -u origin main
```
3. GitHub → Settings → Pages → Source 選 `Deploy from a branch`，Branch 選 `main`、資料夾 `/ (root)`，Save。
4. 約 1 分鐘後開啟 `https://<帳號>.github.io/<repo>/`；安裝頁在 `.../install.html`（QR Code 會自動帶入該頁所在網址）。

## 每次更新
修改任何檔案後，先把 `sw.js` 第一行常數 `VERSION` 遞增（如 v1.0.0 → v1.0.1），再 commit / push。
已安裝的使用者下次開啟會看到「有新版本可用．立即更新」。

## 重新產生圖示
`pip install pillow && python3 make_icons.py`
