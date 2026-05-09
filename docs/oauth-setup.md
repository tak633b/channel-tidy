# Google OAuth セットアップ手順

channel-tidy は Google OAuth 2.0 で YouTube Data API にアクセスする。当面は **OAuth Testing モード**で運用（テストユーザー≤100名）。

## 1. Google Cloud プロジェクト作成

1. https://console.cloud.google.com/ にログイン
2. 上部「プロジェクトを選択」→「新しいプロジェクト」
3. 名前: `channel-tidy`（任意）→ 作成

## 2. YouTube Data API v3 を有効化

1. APIとサービス → ライブラリ
2. 「YouTube Data API v3」を検索 → 有効にする

## 3. OAuth 同意画面

1. APIとサービス → OAuth 同意画面
2. User Type: **External**
3. アプリ情報:
   - アプリ名: `channel-tidy`
   - サポートメール: 自分のアドレス
   - デベロッパー連絡先: 自分のアドレス
4. スコープ → 「スコープを追加または削除」で以下を追加:
   - `openid`
   - `https://www.googleapis.com/auth/userinfo.email`
   - `https://www.googleapis.com/auth/userinfo.profile`
   - `https://www.googleapis.com/auth/youtube.readonly`
   - `https://www.googleapis.com/auth/youtube.force-ssl` ← **Sensitive scope（要警告）**
5. テストユーザー → 自分の Gmail アドレスを追加（最大100名）
6. 公開ステータス: **テスト**のまま（公開すると検証申請が必要）

## 4. OAuth 2.0 クライアント ID

1. APIとサービス → 認証情報 → 「認証情報を作成」→「OAuth クライアント ID」
2. アプリケーションの種類: **ウェブアプリケーション**
3. 名前: `channel-tidy-local`
4. 承認済みのリダイレクト URI:
   - `http://localhost:3001/auth/callback`
5. 作成 → クライアント ID と クライアントシークレットをコピー

## 5. .env に設定

`.env.example` を `.env` にコピーして以下を埋める:

```
GOOGLE_CLIENT_ID=<コピーしたクライアントID>
GOOGLE_CLIENT_SECRET=<コピーしたシークレット>
GOOGLE_REDIRECT_URI=http://localhost:3001/auth/callback
SESSION_SECRET=<openssl rand -hex 32>
TOKEN_ENCRYPTION_KEY=<openssl rand -hex 32>
```

鍵生成:

```
openssl rand -hex 32
```

`SESSION_SECRET` は cookie 署名用（32文字以上）。`TOKEN_ENCRYPTION_KEY` はリフレッシュトークン暗号化用（必ず64hex=32 bytes）。

## 6. 動作確認

```
pnpm db:migrate
pnpm dev
```

ブラウザで http://localhost:5173 → /login → Google ログイン → /channels に着く。

## 注意

- **Testing モード**では、登録したテストユーザー以外はログインできない（`access_blocked` エラー）。
- **Sensitive scope** (`youtube.force-ssl`) を含むため、本番公開（テスト→公開へ昇格）には Google による OAuth 検証が必要。検証期間は数週間〜数か月。
- リフレッシュトークンは `oauth_tokens` テーブルに AES-256-GCM 暗号化で保管。鍵は `.env` の `TOKEN_ENCRYPTION_KEY`。鍵を失うと再認証が必要。
