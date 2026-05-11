# channel-tidy

YouTube 登録チャンネル整理ツール。タイル表示で全登録を見渡し、最近更新がない／あまり見ていないチャンネルをサジェストして、一括解除する。英語チャンネルの概要は LLM で日本語に翻訳して表示（ローカル/クラウドどれでも UI から選択可）。

## 機能

- 🟢 **Google ログイン** — YouTube Data API v3 経由で自分の登録チャンネルを取得
- 🟢 **タイル UI** — チャンネル概要 + 登録者数 + 最終更新 + 最新動画サムネ4枚（responsive grid 1→4列、ソート/検索付き）
- 🟢 **マルチ LLM EN→JA 翻訳** — omlx / Ollama / LM Studio / OpenAI / Claude / Gemini / OpenRouter から UI で選択、SHA-256 cache で同一テキスト再呼び出しゼロ、長時間翻訳はキャンセル可
- 🟢 **Google Takeout インポート** — 視聴履歴 JSON を読み込んでチャンネル別の最終視聴日 / 視聴回数を反映
- 🟢 **解除候補サジェスト** — 最終更新 / 視聴頻度 / 登録経過のスコアでランキング（視聴履歴なし時は staleness のみで graceful degrade）
- 🟢 **一括解除 + Undo** — 最大 50 件/回、確認モーダル + quota 推定、画面内 Undo

## スタック

| 層 | 技術 |
|---|---|
| Frontend | Vite 6 + React 19 + TypeScript + TailwindCSS v4 + react-router-dom |
| Backend | Express 5 + TypeScript + Drizzle ORM + better-sqlite3 |
| Auth | Google OAuth 2.0（自前ハンドラ）+ AES-256-GCM トークン暗号化 + DB-backed signed cookie session |
| LLM | Vercel AI SDK（`@ai-sdk/openai` + `@ai-sdk/anthropic` + `@ai-sdk/google`）— ユーザーごとに DB 保存、API キーは AES-256-GCM 暗号化 |
| Lint/Format | Biome 2 / Test: Vitest 4 / CI: GitHub Actions |
| Package | pnpm 10 workspace（apps/web, apps/api, packages/shared） |

## 必要環境

- Node.js **22.x**（better-sqlite3 / engines pin）
- pnpm **10+**
- 翻訳機能を使うなら以下のいずれか：
  - ローカル LLM (omlx port 11437 / Ollama port 11434 / LM Studio port 1234) を起動済み
  - OpenAI / Anthropic / Google / OpenRouter の API キー
- Google Cloud OAuth クライアント（手順は [docs/oauth-setup.md](docs/oauth-setup.md)）

## セットアップ

```bash
git clone https://github.com/tak633b/channel-tidy.git
cd channel-tidy
pnpm install        # better-sqlite3 + esbuild の build script 自動許可（package.json の pnpm.onlyBuiltDependencies）
cp .env.example .env
```

`.env` を編集（必須項目）:

```
GOOGLE_CLIENT_ID=<Cloud Console で取得>
GOOGLE_CLIENT_SECRET=<同>
SESSION_SECRET=<openssl rand -hex 32>
TOKEN_ENCRYPTION_KEY=<openssl rand -hex 32>
```

DB 初期化 + 起動:

```bash
pnpm db:migrate     # 12テーブル作成（apps/api/data/app.db）
pnpm dev            # web (5173) + api (3001) 同時起動
```

ブラウザで http://localhost:5173 → Google ログイン → /channels に着地。

翻訳機能を使う場合は **/settings/llm** で プロバイダ・モデル・（必要なら）API キーを設定 → 「接続テスト」で確認。

## 使い方

1. **登録同期** — YouTube から登録一覧取得（quota 5/200ch）
2. **チャンネル詳細** — 各チャンネルの概要・登録者数・uploads playlist を populate（quota 4/200ch、24h cache）
3. **最新動画** — 各チャンネルの最新5動画取得 → タイルにサムネ表示（quota 200/200ch、6h cache）
4. **LLM 設定** — `/settings/llm` で翻訳用プロバイダ選択（[「LLM プロバイダ設定」](#llm-プロバイダ設定)参照）
5. **概要を翻訳** — 英語チャンネルの概要を JA 化（設定済み LLM 経由）。途中キャンセル可
6. **視聴履歴インポート** — `/import` で Google Takeout の `watch-history.json` をアップロード
7. **解除候補** — `/suggestions` でスコア順ランキング、複数選択 → 一括解除 → Undo

## LLM プロバイダ設定

`/settings/llm` で以下のいずれかを選んで「保存」→「接続テスト」:

| Provider | API キー | デフォルト Base URL | モデル例 |
|---|---|---|---|
| omlx | 不要 | http://localhost:11437/v1 | Qwen3.6-35B-A3B-UD-Q8_K_XL-mlx |
| Ollama | 不要 | http://localhost:11434/v1 | qwen3:14b, llama3.3:70b |
| LM Studio | 不要 | http://localhost:1234/v1 | LM Studio UI に表示されるモデル名 |
| OpenAI | 必須 | (SDK デフォルト) | gpt-4o-mini, gpt-4o |
| Anthropic | 必須 | (SDK デフォルト) | claude-haiku-4-5, claude-sonnet-4-6 |
| Google | 必須 | (SDK デフォルト) | gemini-2.5-flash, gemini-2.5-pro |
| OpenRouter | 必須 | https://openrouter.ai/api/v1 | anthropic/claude-sonnet-4-6, google/gemini-2.5-flash |

- API キーは AES-256-GCM 暗号化（鍵 `TOKEN_ENCRYPTION_KEY`）で DB 保管、レスポンスには `hasApiKey: boolean` のみ返す（write-only form）
- 翻訳キャッシュ (`translations` テーブル) のキーは `provider + model + src + tgt + text` の SHA-256 — プロバイダ切替時に自然再翻訳
- LLM 呼び出しの例外メッセージは `sanitizeLlmError` で正規化（API キー混入を防ぐ）

## 開発

```bash
pnpm dev          # web + api watch
pnpm typecheck    # tsc --noEmit (3 workspaces)
pnpm test         # vitest (51 tests)
pnpm lint         # biome check
pnpm format       # biome format --write
pnpm build        # web + api production build
pnpm db:generate  # drizzle migration 生成（schema 変更後）
pnpm db:migrate   # マイグレーション適用
```

CI: `.github/workflows/ci.yml` で push/PR ごとに lint + typecheck + test + db:generate + build を実行（Node 22 / pnpm 10）。

## アーキテクチャ

```
apps/
├── web/          # Vite + React フロント
│   └── src/
│       ├── pages/         # Login / Channels / Suggestions / Import / LlmSettings
│       ├── components/    # ChannelTile（再利用可、optional score/onDismiss/selected）
│       └── lib/api.ts     # fetch wrapper + 207 Multi-Status 対応
└── api/          # Express + TS
    ├── src/
    │   ├── routes/        # auth / me / subscriptions / suggestions / import / llm-settings
    │   ├── lib/           # crypto / session / youtube / translate / llm / lang / suggestions / watchStats
    │   ├── parsers/       # takeout JSON
    │   └── db/            # Drizzle schema + client + migrate
    └── drizzle/           # auto-generated migrations
packages/
└── shared/       # 共通型（ChannelWithVideos, RecentVideo, SuggestionItem 等）
```

DB スキーマ: 12テーブル（users / oauth_tokens / sessions / channels / subscriptions / recent_videos / watch_history / channel_watch_stats / translations / suggest_dismissals / quota_log / user_llm_settings）。multi-tenant 設計、すべて `user_id` でスコープ。

## 制約・注意

- **OAuth Testing モード**で運用（テストユーザー≤100名）。`youtube.force-ssl` は Sensitive scope のため、本番公開には Google による検証申請が必要（数週間〜数か月）
- **YouTube API quota** 1日 10,000 units。`subscriptions.delete` は 50 units/件なので 1セッションで最大 50ch（実装上のキャップ）。事前 `assertQuotaAvailable` でガード、超過なら 429
- **視聴履歴**は YouTube Data API では取れない（2016 廃止）→ Google Takeout JSON 経由のみ。HTML 形式は未対応（Takeout で「JSON」を選択）
- **データは全部ローカル SQLite**（`apps/api/data/app.db`）。リフレッシュトークン + LLM API キーは AES-256-GCM 暗号化保管
- **LLM API のレート/料金**はユーザーが管理するプロバイダ次第。ローカル LLM (omlx/Ollama/LM Studio) は無料、Claude/OpenAI/Gemini/OpenRouter は従量課金

## ライセンス

private プロジェクト（個人利用）。

---

🤖 [Claude Code](https://claude.com/claude-code) と一緒に作った。Phase 0〜7 の各 PR + Opus 自己監査の経緯は git log を参照。
