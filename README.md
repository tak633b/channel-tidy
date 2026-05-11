# channel-tidy

**登録している YouTube チャンネルを一覧で見て、見なくなったチャンネルをまとめて解除する**ためのツールです。  
（中では Google の公式の仕組み経由でチャンネル情報を取得していますが、**利用時に意識する必要はありません**。）

---

## 全体の流れ（イメージ）

プレビュー環境によっては図の描画が失敗することがあるため、**プレーンテキスト**で示します（コピー不要・読むだけでOK）。

```text
  ① Google側の初回設定（クライアント ID を1回作る）
              │
              ▼
  ② このアプリを PC にインストール（clone / pnpm install）
              │
              ▼
  ③ アプリ起動（pnpm dev）→ ④ ブラウザで Google ログイン
              │
              ▼
  ⑤ チャンネル一覧で見る・並べ替え・検索
              │
              ▼  （任意）
  ⑥ Takeout の視聴履歴 JSON を取り込む
              │
              ▼
  ⑦ 解除候補を見る → 一括解除（必要なら取り消し）
```

| 段階 | やること |
|:---:|:---|
| ① | 無料の [Google Cloud](https://console.cloud.google.com/) で、ログイン用の「鍵」（クライアント ID）を1回だけ作る（[詳しい手順はこちら](docs/oauth-setup.md)） |
| ② | このリポジトリを PC に落とし、必要なソフト（Node / pnpm）を入れる |
| ③④ | アプリを起動し、**いつもの Google アカウント**でログインする |
| ⑤〜 | ブラウザ上でチャンネル一覧・おすすめ解除候補・一括解除を使う |

---

## こんなときに使えます

- 登録チャンネルが増えすぎて、**どれが古い・見ていないか**を把握したい
- **まとめて登録解除**したい（あとから取り消しも可能）
- **いつ頃そのチャンネルを見たか**を参考にしたい（※後述の Takeout 手順で取り込み）

---

## はじめる（3ステップ）

### ステップ 1 — 事前に入れておくもの

| もの | バージョンの目安 |
|:---|:---|
| [Node.js](https://nodejs.org/) | **22.x**（LTS を選ぶと安心です） |
| [pnpm](https://pnpm.io/installation) | **10 以上** |
| Google アカウント | 普段 YouTube で使っているもの |

### ステップ 2 — プロジェクトを起動できる状態にする

ターミナルで次を順に実行します。

```bash
git clone https://github.com/tak633b/channel-tidy.git
cd channel-tidy
pnpm install
cp .env.example .env
```

`.env` をメモ帳などで開き、**次の4つを必ず埋める**（Google Cloud での発行手順は [docs/oauth-setup.md](docs/oauth-setup.md) に番号付きでまとめています）。

| 変数名 | 何を入れるか（ざっくり） |
|:---|:---|
| `GOOGLE_CLIENT_ID` | Google Cloud で発行した「クライアント ID」 |
| `GOOGLE_CLIENT_SECRET` | 同じく「クライアント シークレット」 |
| `SESSION_SECRET` | 32文字以上のランダムな文字列（例: `openssl rand -hex 32` の出力） |
| `TOKEN_ENCRYPTION_KEY` | 上と同様にランダム（別の値にする） |

続けてデータベースを用意して起動します。

```bash
pnpm db:migrate
pnpm dev
```

### ステップ 3 — ブラウザで開く

1. ブラウザで **http://localhost:5173** を開く  
2. **Google でログイン**（初回は Google の許可画面が出ます）  
3. チャンネル一覧 **/channels** に進めればセットアップ完了です。

---

## アプリの使い方（画面の操作だけ）

1. **チャンネル一覧** … タイルで登録チャンネルを表示。並べ替え・検索ができます。  
2. **（任意）視聴履歴の取り込み** … メニューから **インポート**へ。Google Takeout から落とした `watch-history.json` をアップロードすると、「いつ見たか」が分かりやすくなります。  
3. **解除候補** … **おすすめ解除**のような画面で、あまり見ていないチャンネルが上に来ます。複数選んで一括解除できます（**取り消し**もあります）。

<details>
<summary>※ 技術的な補足（知らなくてOK）</summary>

- チャンネル一覧などは、Google が公式に提供している **YouTube 用のデータ取得の仕組み**（開発者向けには YouTube Data API と呼ばれます）を使っています。利用者が API 名を覚える必要はありません。
- 視聴履歴は YouTube の画面から直接は取れないため、**Google Takeout の JSON** から取り込む方式です（手順は画面内・または [docs/oauth-setup.md](docs/oauth-setup.md) 周辺の説明を参照）。
- 1日に取得できる量には上限があります。大量操作時はエラーになることがあります（開発者向けの詳細は下記「制約・注意」）。

</details>

---

## 機能一覧

| | 内容 |
|:---:|:---|
| ログイン | Google アカウントでサインイン（自分の登録チャンネルだけ表示） |
| タイル表示 | 概要・登録者数・最終更新・最新動画のサムネなどを一覧表示 |
| Takeout 連携 | 視聴履歴 JSON を読み込み、チャンネルごとの視聴傾向に反映 |
| 解除候補 | 更新の古さ・視聴頻度などをもとにランキング表示 |
| 一括解除 | 複数チャンネルをまとめて解除（確認のあと実行・取り消し可） |

---

## 開発者向け

### スタック

| 層 | 技術 |
|---|---|
| Frontend | Vite 6 + React 19 + TypeScript + TailwindCSS v4 + react-router-dom |
| Backend | Express 5 + TypeScript + Drizzle ORM + better-sqlite3 |
| Auth | Google OAuth 2.0 + トークン暗号化 + DB セッション |
| Lint / Test | Biome 2 / Vitest 4 / GitHub Actions |

### よく使うコマンド

```bash
pnpm dev          # web + api 同時ウォッチ
pnpm typecheck
pnpm test         # vitest（API 中心）
pnpm lint
pnpm format
pnpm build
pnpm db:generate  # schema 変更後にマイグレーション生成
pnpm db:migrate   # マイグレーション適用
```

### ディレクトリ構成（ざっくり）

```
apps/
├── web/          # ブラウザ用画面（Login / Channels / Suggestions / Import）
└── api/          # サーバー（認証・YouTube 連携・DB）
packages/shared/ # 共通の型定義
```

### 制約・注意

- Google 側は **テスト公開**想定の手順です（テストユーザーに自分の Gmail を登録）。本番公開には別途 Google の審査が必要な場合があります。
- **視聴履歴**は Takeout の **JSON** のみ対応（HTML 形式は未対応）。
- データは **自分の PC 上の SQLite**（`apps/api/data/app.db`）に保存されます。

---

## ライセンス

MIT License（`LICENSE` を参照）。

---

🤖 [Claude Code](https://claude.com/claude-code) と一緒に作った。Phase 0〜7 の各 PR + Opus 自己監査の経緯は git log を参照。
