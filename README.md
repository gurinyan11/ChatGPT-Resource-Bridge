# ChatGPT Resource Bridge

長い作業の途中で「残りの利用枠で実装まで進めるか、今日は設計で区切るか」を相談するとき、毎回メニューを開いて数字を書き写す手間を省く Firefox 拡張です。

ChatGPT の入力欄の上に **5時間枠と週間枠の残量** を表示します。必要なら、いつものメッセージに残量とリセット日時を1行だけ添えて、ChatGPT と共有できます。通知用のメッセージは送りません。

[導入と更新](docs/INSTALL.md) ｜ [仕組みとプライバシー](docs/DESIGN.md) ｜ [ビルドと試験](docs/BUILD.md) ｜ [変更履歴](RELEASE.md)

## ダウンロード · v0.2.2

**[Firefox 用の Mozilla 署名済み XPI をダウンロード](https://github.com/gurinyan11/ChatGPT-Resource-Bridge/raw/refs/heads/main/downloads/v0.2.2/f5c9e666726c423c8ccf-0.2.2.xpi)**

[ソース ZIP](https://github.com/gurinyan11/ChatGPT-Resource-Bridge/raw/refs/heads/main/downloads/v0.2.2/ChatGPT-Resource-Bridge-v0.2.2-source.zip) ｜ [AMO 提出用 ZIP](https://github.com/gurinyan11/ChatGPT-Resource-Bridge/raw/refs/heads/main/downloads/v0.2.2/ChatGPT-Resource-Bridge-v0.2.2-AMO.zip) ｜ [SHA-256 一覧](downloads/v0.2.2/SHA256SUMS)

Firefox for Android 向けの独立した拡張です。ほかの拡張や Android アプリは不要です。AMO 用 ZIP は署名申請用、ソース ZIP は開発用です。

## 使い方

ChatGPT にログインし、Firefox の拡張機能メニューから **ChatGPT Resource Bridge** を開きます。

| 設定 | 初期値 | 動作 |
| --- | --- | --- |
| 入力欄の上に常時表示 | ON | 残量と5時間枠のリセットまでの時間を表示。バーをタップすると再取得 |
| 送信時に残量を自動付加 | OFF | Firefox で権限を許可すると、送信する文章の末尾に残量を追加 |

表示を OFF にして自動付加だけ使うこともできます。両方 OFF のときは設定画面から手動で取得できます。

### 自動付加を使った送信例

```text
この設計のリスクを検討して。残りの枠で実装まで進められるかも教えて。

[Resource Bridge: 5時間枠残52%（12/22 22:10 リセット） / 週間枠残81%（12/28 12:00 リセット）]
```

**付加した行は発言の一部として ChatGPT に送られ、会話履歴や共有内容に含まれることがあります。** 残量は送信前の直近の取得値です。取得できないときは「取得不能」と記し、古い数値を流用しません。拡張がモデルを切り替えたり、作業を強制停止したりすることはありません。

## 動作環境と制約

- Lenovo TB320FC、Android 15、通常版 Firefox、日本語・ダークモード、ChatGPT Plus で使用。マニフェスト上の最低バージョンは Android 版 142、デスクトップ版 140 です。
- 対象は `https://chatgpt.com/` のウェブ版です。会話のトークン数や請求額は計測しません。
- 利用枠の取得にはログイン中の ChatGPT の非公開 API を使います。プランや画面構造、API の変更によって取得や付加ができなくなる場合があります。判断に迷ったときは ChatGPT の利用状況画面で確認してください。

個人が開発した非公式の拡張です。

[MIT License](LICENSE) · Copyright (c) 2026 gurinyan11
