# 邏輯工坊：思維解密室 (Logic Atelier)

專為 **國小中高年級** 與 **大人** 打造的繁體中文邏輯學互動網頁遊戲，內建 **200 道原創題庫**（國小與大人各 100 題，含 152 題長文情境素養題）與 **16 張 3D 翻轉邏輯工具箱卡片**，純前端架構，支援免費部署於 **GitHub Pages**。

## 專案檔案結構

```text
logic-atelier/
├── index.html    # 主網頁結構與四大模式視圖
├── style.css     # 響應式版面、長文素養閱讀框與 3D 翻轉卡片樣式
├── questions.js  # 獨立題庫資料庫（200 題雙軌題庫 + 16 張邏輯工具箱）
├── app.js        # 遊戲主邏輯、SVG 文氏圖繪製、Web Audio 音效與 localStorage 存檔
└── README.md     # 專案說明與 GitHub 部署教學
```

## 快速部署到 GitHub Pages（3 步驟）

1. 在 GitHub 建立新的 **Public** 儲存庫（例如 `logic-atelier`）。
2. 解壓縮 `logic-atelier-github.zip`，將裡面的 **5 個檔案**（不要包外層資料夾）拖曳上傳至儲存庫根目錄並點擊 **Commit changes**。
3. 前往 **Settings > Pages**，將 **Branch** 設為 `main`（`/ (root)`）並按 **Save**，約 1 分鐘後即可獲得免費線上遊玩網址。

## 如何在 GitHub 擴充新題目

直接於 GitHub 點開 `questions.js` 編輯，在對應模式（`detective` / `conditional` / `syllogism` / `fallacy`）的 `kids` 或 `adult` 陣列末端新增物件即可。若要讓題目標示「📘 素養閱讀題」並納入素養題篩選，請加上 `"isLiteracy": true`。
