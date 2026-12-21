import { Hono, type Context } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { sha256 } from "../lib/crypto";
import { accountServer } from "../mcp/account-server";
import { mcpServer } from "../mcp/server";
import { clientIp, enforce, HOUR, RATE_LIMITS, type RateLimiter } from "../middleware/rate-limit";
import { bodyCap } from "../middleware/security";
import { aiInstructions, useAiToken } from "../services/mcp-links";
import { agentInstructions, useAgentToken } from "../services/agent-links";
import type { Services } from "../services/context";

/** MCP over Streamable HTTP, stateless: /mcp with a bearer token, or /mcp/<token> for apps that only take an address (A26). */
export function mcpRoutes(s: Services, limiter: RateLimiter) {
  const app = new Hono();
  const check = (c: Context, token: string | undefined) => {
    const account = useAgentToken(s, token);
    const found = account ? { account } : useAiToken(s, token);
    if (found) enforce(limiter, s.config.rateLimits, `token:${sha256(token!)}`, RATE_LIMITS.apiToken);
    else enforce(limiter, s.config.rateLimits, `badtoken:${clientIp(c, s.config.trustProxyHeader)}`, { limit: 60, windowMs: HOUR });
    return found;
  };
  const handle = async (c: Context, token: string | undefined) => {
    c.header("Cache-Control", "no-store");
    const found = check(c, token);
    if (!found) return c.json({ jsonrpc: "2.0", error: { code: -32001, message: "This access has been turned off or isn't right. Ask the organiser for a new link." }, id: null }, 401, { "WWW-Authenticate": "Bearer" });
    // Nothing is kept between requests, so there's no stream to open or session to end.
    if (c.req.method !== "POST") return c.json({ jsonrpc: "2.0", error: { code: -32000, message: "Use POST" }, id: null }, 405, { Allow: "POST" });
    const server = "account" in found
      ? accountServer(s, found.account, (key, rule) => enforce(limiter, s.config.rateLimits, key, rule))
      : mcpServer(s, found.plan, found.actor);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    const res = await transport.handleRequest(c.req.raw);
    return new Response(res.body, { status: res.status, headers: new Headers(res.headers) });
  };
  app.use("/mcp", bodyCap);
  app.use("/mcp/*", bodyCap);
  app.all("/mcp", (c) => handle(c, c.req.header("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1]));
  app.all("/mcp/:token", (c) => handle(c, c.req.param("token")));

  // The link the organiser shares. Plain text, so both people and models can read it.
  app.get("/ai/:token", (c) => {
    c.header("Cache-Control", "no-store");
    const token = c.req.param("token"), found = check(c, token);
    if (found && "account" in found) return c.text(agentInstructions(s, token));
    return found ? c.text(aiInstructions(s, token, !!found.actor.scopes?.includes("plans:write"))) : c.text("This link has been turned off or isn't right. Ask the organiser for a new one.", 404);
  });
  return app;
}
