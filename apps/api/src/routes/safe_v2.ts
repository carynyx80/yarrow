// HTTP routes for Safe features (guardian alerts, spending limits).
// Owner-signed changes (channels, test alert, limits, fast delay) go through POST /v1/safe/action/:kind in safe.ts.
import type { FastifyInstance } from "fastify";
import * as safe from "../safe";
import { channelsAvailable, vapidPublicKey, listSubscriptions } from "../alerts";

export async function register(app: FastifyInstance) {
  // Which guardian channels this server can deliver, and the VAPID public key for browser push.
  app.get("/v1/guardian/config", async () => ({ channels: channelsAvailable(), vapidPublicKey: vapidPublicKey() }));

  // Channels on a Safe. Public, so destinations are masked: email shows its first letter and domain, webhooks their host.
  app.get<{ Params: { v: string } }>("/v1/safe/:v/guardian", async (r) => {
    const v = await safe.getVault(r.params.v);
    return { channels: channelsAvailable(), vapidPublicKey: vapidPublicKey(), subscriptions: await listSubscriptions(v.vault) };
  });

  // One-tap cancel. The token can only cancel its own pending request. Rate-limited per IP.
  const limited = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };
  app.get<{ Params: { v: string }; Querystring: { req?: string; token?: string } }>("/v1/safe/:v/cancel", limited, async (r) =>
    safe.cancelInfo(r.params.v, Number(r.query.req), r.query.token));
  app.post<{ Params: { v: string } }>("/v1/safe/:v/cancel", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (r) => {
    const b = (r.body ?? {}) as { req?: unknown; token?: unknown };
    return safe.cancelWithToken(r.params.v, Number(b.req), b.token);
  });
}
