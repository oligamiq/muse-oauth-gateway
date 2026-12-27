import OAuthProvider, { type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { WorkerEntrypoint } from "cloudflare:workers";
import { GitHubHandler } from "./github-handler";
import type { Props } from "./utils";
import { relayShDiagnostic } from "./sh-route";

export type GatewayEnv = Env & {
  SH_MCP_PATH?: string;
  SH_MCP_RESOURCE?: string;
  SH_MCP_UPSTREAM_URL?: string;
  SH_MCP_UPSTREAM_API_KEY?: string;
  OAUTH_PROVIDER?: Pick<OAuthHelpers, "unwrapToken">;
};

export class DesktopCommanderProxy extends WorkerEntrypoint<GatewayEnv, Props> {
  async fetch(request: Request): Promise<Response> {
    const incoming = new URL(request.url);
    const sh = await relayShDiagnostic(request, incoming, this.env);
    return sh ?? new Response(null, { status: 404 });
  }
}

export default new OAuthProvider({
  apiHandler: DesktopCommanderProxy,
  apiRoute: "/mcp",
  authorizeEndpoint: "/authorize",
  clientRegistrationEndpoint: "/register",
  defaultHandler: GitHubHandler as any,
  tokenEndpoint: "/token",
});

