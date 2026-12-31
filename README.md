# 熊本熊魔術方塊

在手機瀏覽器裡解開官方熊本熊圖案魔術方塊（KUMATOKU `KJ0010036`，くまモンルービックキューブ）。頁面是單一 `index.html`，沒有外部連線，也不收集個人資料。

進場密碼與小遊戲網站相同，沿用同一套閘門：同一個記住用的瀏覽器紀錄、同一套 SHA-256 核對。密碼本身不寫在這個說明裡。

## 使用

1. 用 iPhone Safari 或 Android Chrome 打開頁面。
2. 輸入與小遊戲網站相同的密碼。
3. 拿法：上面是黑色徽章，前面是紅色 GO TO KUMAMOTO，左面是綠色揮手。
4. 依序拍下六面，拖曳四個角對準方塊，檢查展開圖。格子不對就點一下修改，方向不對就旋轉。
5. 開始解題後，照著立體圖與中文步驟轉。轉錯了就按「我好像轉錯了」重新掃描。

中心貼紙不會換到別面，但中心圖案的方向也要轉回來。

## 本機檢查

```bash
python3 tools/build.py
node tests/solver.test.mjs
```

## GitHub Pages

把這個資料夾放到公開儲存庫 `jess123123123123/kumamon-cube` 的 `main` 分支根目錄，並在儲存庫設定裡把 GitHub Pages 來源設成 `main` 的根目錄。完成後網址是：

https://jess123123123123.github.io/kumamon-cube/
