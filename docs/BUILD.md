# ビルドと試験

リポジトリのルート、またはソース ZIP を展開したディレクトリで実行します。

## 配布物の作成

```sh
python3 build.py
```

Python 3 の標準ライブラリだけで `dist/` に2つの ZIP を作ります。

- `ChatGPT-Resource-Bridge-v0.2.2-AMO.zip` は拡張本体のみを収録します。Mozilla への署名申請用です。
- `ChatGPT-Resource-Bridge-v0.2.2-source.zip` は拡張本体、テスト、ビルドスクリプト、文書、ライセンスを収録します。

ビルド時に署名済み XPI は生成されません。公開済みの配布物は [downloads/v0.2.2](https://github.com/gurinyan11/ChatGPT-Resource-Bridge/tree/main/downloads/v0.2.2) にあります。ファイル一式のダウンロード後、そのディレクトリで `sha256sum -c SHA256SUMS` を実行すると各ファイルを照合できます。

## テスト

Node.js 24 と Python 3.12 を使用します。依存ライブラリは試験専用です。

```sh
node --test tests/quota.cjs
npm install --no-save --no-package-lock web-ext@8.10.0 esbuild@0.28.2 prosemirror-state@1.4.4 prosemirror-view@1.45.0 prosemirror-schema-basic@1.2.5 prosemirror-model@1.26.0
node_modules/.bin/web-ext lint -s extension
python3 -m pip install playwright==1.62.0
python3 -m playwright install firefox
python3 tests/firefox.py
```

Firefox の一時プロファイルで、タッチ操作を有効にした 400×820 のダークモード画面を使います。認証、利用枠、送信先、権限ダイアログへの応答を模擬し、実際のアカウントには接続しません。拡張の一時コピーにだけ観測用の処理を追加します。

通常の入力欄、textarea、ProseMirror で送信時の内容を検査します。バーを非表示にした自動付加、タップとフォーム送信の重複防止、IME 変換中、取得失敗、下書きの復元、権限解除も確認します。Android 実機での IME 操作と Firefox の権限画面は別途確認が必要です。

## 旧版からの更新試験（任意）

旧版の未署名 AMO 用 ZIP を保管している場合のみ実行できます。旧版は配布物に含めていません。

- `ChatGPT-Resource-Bridge-v0.1.0-AMO.zip`
- `ChatGPT-Resource-Bridge-v0.2.0-AMO.zip`

```sh
RB_ARCHIVES_DIR=/path/to/archives python3 tests/upgrade.py
```

タブを開いたまま v0.1.0、v0.2.0、v0.2.2、v0.2.2 再適用の順で一時インストールします。バーの本数が順に 1、2、1、1 となり、下書きと隣接要素が維持されることを検査します。
