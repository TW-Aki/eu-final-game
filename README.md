# 《布魯塞爾來電：蒼穹版》

歐盟概論期末作業：《Ace Combat》風格 3D 網頁街機空戰射擊遊戲，結合 2022–2024 俄烏戰爭史實脈絡、歐盟決策與迷因彩蛋。

## 直接遊玩（GitHub Pages）

- 線上試玩連結：<https://tw-aki.github.io/eu-final-game/ace.html>
- 本機離線開啟：下載後直接雙擊 `ace.html`（需連網載入 Three.js）

## 目前內容（Mission 01 Demo · 基輔黎明）

- **2D 卡片式機庫整備**：4 架可選戰機（MiG-29 支點／Su-27 側衛／F-16AM 戰隼／Rafale 法國陣風，提供「展示全解鎖」切換）、6 條屬性條、8 種歐盟／迷因整備零件（最多裝 3 格）。
- **飛控與進階物理**：《戰爭雷霆》式滑鼠引導（±65° 防翻轉上限，新手好上手）；含最佳轉彎速區（Corner Speed）、高 G 急轉、軟失速警告與突破音障特效。
- **《Ace Combat》手動鎖定與多 SP 切換**：短按 `Tab` 切換主目標（長按 `Tab` 或按住 `C` 追視鏡頭）、0 秒瞬間鎖定、`4AAM`／`4AGM` 多目標不重複鎖定、`900m` 機砲前置預測圈、`Q` 鍵循環切換標準彈與 2~3 款專屬 SP。
- **2D 歐盟戰術簡報過場動畫**：清除全部紅框 `TGT` 目標後播放動態戰術地圖、歐盟理事會一致同意表決（SWIFT 制裁與歐洲和平基金 EPF）及戰機解鎖戰報。
- **雙端操作支援**：自動偵測桌機與移動端，桌機支援滑鼠視窗鎖定（按 `P` 暫停並解鎖滑鼠）；移動端採橫屏虛擬搖桿與右側弧形觸控群。

## 操作一覽

| 功能 | 桌機版 | 移動端（手機／平板） |
|---|---|---|
| 飛行轉向 | 滑鼠引導（`A/D` 可小幅傾斜） | 左下虛擬搖桿 |
| 加減速／高 G | `W` / `S`（轉彎同時按住 `S` 觸發高 G 急轉） | 搖桿上方「⚡加速」／「🔻高G」 |
| 機砲 | 滑鼠左鍵 | 「🔫機砲」按住連射 |
| 發射飛彈／SP | 滑鼠右鍵 或 空白鍵 | 「🚀發射」 |
| 切換武器 | `Q` 鍵 | 「Q 切武」 |
| 目標切換／追視 | 短按 `Tab`／長按 `Tab` 或 `C` | 「🎯目標」（或直接點敵機框）／「👁盯緊」 |
| 干擾彈 | `F` 鍵（或 `Shift`） | 「✨干擾」 |
| 暫停／解鎖滑鼠 | `P` 鍵（或 `ESC`） | 上方「暫停」鈕 |

## 專案結構與重建

- `ace.html`：編譯打包後的單一可攜網頁
- `ace_src/`：模組化原始碼（`data.js`、`audio.js`、`models.js`、`cutscene.js`、`engine.js`、`template.html`、`build.py`）
- [空戰版企劃.md](./空戰版企劃.md)：完整 5 關戰役、戰機性能、武器、敵人單位與 UI 企劃書

修改 `ace_src/` 後，執行以下指令重新打包 `ace.html`：

```bash
python ace_src/build.py
```

## 外部 3D 戰機模型（`.glb` 自動替換）

- 將合法授權的 `.glb` 放入 `models/` 目錄即可自動替換內建 Low-Poly 機體模型（檔案不存在或以 `file:///` 開啟時會自動退回內建模型，不影響遊玩）：
  - 玩家／友軍：`models/mig29.glb`（已接入，玩家 MiG-29 與友軍僚機共用）、`models/su27.glb`（已接入）、`models/f16.glb`（已接入）、`models/rafale.glb`（已接入）
  - 敵方空中單位：`models/su30.glb`（已接入，Su-30 護航機）、`models/su35.glb`（已接入，以 Su-30SM "45 Blue" 作為王牌敵機模型）、`models/il76.glb`（已接入，Il-76 運輸機）
  - 共用飛彈：`models/missile.glb`（已接入，全陣營發射飛彈共用）
- 預設會自動置中、縮放並將 Sketchfab 常見的 `+Z` 機頭朝向旋轉 `180°` 對齊遊戲 `-Z` 方向；同型敵機共用單次下載快取。
- 本機預覽外部 `.glb` 建議使用簡易 HTTP 伺服器：
  ```bash
  python -m http.server 8000
  ```
  接著以瀏覽器開啟 <http://localhost:8000/ace.html>。

### 3D 模型授權署名（Credits）

- `models/mig29.glb`：改編壓縮自 [Ghost of Kiev MiG-29](https://sketchfab.com/3d-models/ghost-of-kiev-mig-29-cf0c0d3e8494460b8e4d9c579550d656) by **42manako**（Sketchfab），採用 **CC-BY-4.0** 授權。
- `models/su27.glb`：改編壓縮自 [Su-27SM Flanker with R-27ER/ET](https://sketchfab.com/3d-models/su-27sm-flanker-with-r-27eret-ce5ece27a0c74b289541f4d88fc92d82) by **Jeyhun1985**（Sketchfab），採用 **CC-BY-4.0** 授權。
- `models/su30.glb`：改編壓縮自 [Su-30MK2 with R-73 and R-77](https://sketchfab.com/3d-models/su-30mk2-with-r-73-and-r-77-0e75dc4f4ec54ee4bf319d38d71c13d2) by **Jeyhun1985**（Sketchfab），採用 **CC-BY-4.0** 授權。
- `models/rafale.glb`：改編壓縮自 [Rafale M F3-R (War Thunder) Line Of Contact](https://sketchfab.com/3d-models/rafale-m-f3-r-war-thunder-line-of-contact-d616301be3f44833a7610467836af55b) by **KojfDiscord**（Sketchfab），採用 **CC-BY-4.0** 授權。
- `models/missile.glb`：改編壓縮自 [AIM-120C AMRAAM](https://sketchfab.com/3d-models/aim-120c-amraam-838fa923340a4d108e05c99bf0146ff6) by **Jeyhun1985**（Sketchfab），採用 **CC-BY-4.0** 授權。
- `models/il76.glb`：改編壓縮自 [IL-76](https://sketchfab.com/3d-models/il-76-7827dd2d5d0b479ea4f46bf67c279d6c) by **mamont nikita**（Sketchfab），採用 **CC-BY-4.0** 授權。
- `models/f16.glb`：改編壓縮自 [F-16C BLK 52 SEAD Loadout](https://sketchfab.com/3d-models/f-16c-blk-52-sead-loadout-f0092ec4cb05448eafa5d7d8a27f5c78) by **billsnavycareer**（Sketchfab），採用 **CC-BY-4.0** 授權。
- `models/su35.glb`：改編壓縮自 [Russian Su-30SM "45 Blue"](https://sketchfab.com/3d-models/russian-su-30sm-45-blue-8dc883ebe3c84da3834f10aae5d58386) by **42manako**（Sketchfab），採用 **CC-BY-4.0** 授權（用作王牌敵機模型）。
