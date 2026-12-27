# Muse OAuth Gateway

GitHub OAuthを使い、許可した1ユーザーの `/mcp/sh` へのリクエストをMCPに中継します。
許可されたクライアントはVMでコマンドを実行できます。自分専用のWorkerとGitHub OAuth Appを用意してください。
配信版からMuse用ルートを抽出し、他のPC用ルートは除外しています。単一JSON-RPC、POST、64KiBまで。通知も中継します。

## セットアップ

[Muse Bridge](https://github.com/oligamiq/muse-bridge) のセットアップからFunnelを選ぶと、同梱版の設定とデプロイを行えます。
単独で構築するときは Node.js 24 で `npm ci`、`npx wrangler login` を実行し、
`npx wrangler kv namespace create OAUTH_KV` で得たIDと固有のWorker名を `wrangler.json` に設定します。
GitHub OAuth AppのHomepageはWorkerのHTTPS origin、callbackはその `/callback` です。
次のフィールドを含む非公開の `secrets.local.json` を作成し、`npx wrangler deploy --secrets-file secrets.local.json` で配備してください。

- `ALLOWED_GITHUB_LOGIN`（許可するGitHubユーザー名）、`GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`
- `COOKIE_ENCRYPTION_KEY`（ランダムな32バイトを16進化）
- `SH_MCP_UPSTREAM_API_KEY`（Muse Bridgeの上流キーと同じ値。ランダムな32バイトを16進化）
- `SH_MCP_RESOURCE`（Workerの完全な `https://…/mcp/sh`）、`SH_MCP_UPSTREAM_URL`（Funnelの `https://…ts.net/mcp`）

クライアントはOAuth resourceに `SH_MCP_RESOURCE` を指定してください。上流キーをクライアントに渡さないでください。
`node test.js` はモックによる中継試験です。`npx wrangler types` → `npm run type-check` → `npx wrangler deploy --dry-run` で配備前の確認ができます。

自作部分はApache-2.0。GitHub OAuth処理はCloudflareの [remote-mcp-github-oauth](https://github.com/cloudflare/ai/tree/main/demos/remote-mcp-github-oauth) 由来です。依存パッケージには個別のライセンスが適用されます。
