# channel-tidy

YouTube 登録チャンネル整理ツール。タイル表示で全登録を見渡し、最近更新がない／あまり見ていないチャンネルをサジェストして一括解除する。英語チャンネルの概要は omlx で日本語に翻訳して表示。

## 構成

- **apps/web** — Vite + React + TypeScript + TailwindCSS
- **apps/api** — Express + TypeScript + Drizzle + better-sqlite3
- **packages/shared** — 共通型
- **scripts** — omlx 接続確認等
- **omlx** ローカル LLM (port 11437, Qwen3.6) を翻訳に使用

## 必要環境

- Node.js 22.x
- pnpm 10+
- omlx (port 11437) ※起動済み前提

## セットアップ

```bash
pnpm install
cp .env.example .env
# .env を編集（Google OAuth client id/secret、SESSION_SECRET、TOKEN_ENCRYPTION_KEY 設定）
pnpm db:generate
pnpm db:migrate
pnpm omlx:check    # omlx 接続確認
pnpm dev           # web (http://localhost:5173) + api (http://localhost:3001)
```

## OAuth セットアップ

詳細手順: [docs/oauth-setup.md](docs/oauth-setup.md) (Phase 1 で追加)

**注意**: 当面は Google OAuth Testing モード運用（テストユーザー≤100名）。本番公開時は OAuth 検証申請が必要（`youtube.force-ssl` が Sensitive scope のため）。

## Phase 進行状況

| Phase | 内容 | 状態 |
|---|---|---|
| 0 | スキャフォールド + private repo + CI | 進行中 |
| 1 | Google OAuth + 登録一覧取得 | 未 |
| 2 | タイル UI + チャンネル詳細 | 未 |
| 3 | omlx 翻訳パイプライン | 未 |
| 4 | Takeout インポート + 視聴統計 | 未 |
| 5 | 解除候補サジェスト | 未 |
| 6 | 一括解除 | 未 |

詳細: `~/.claude/plans/serene-hatching-thunder.md`
