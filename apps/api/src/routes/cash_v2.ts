// HTTP routes for Private Cash features (payment links, scheduled payouts).
import type { FastifyInstance } from "fastify";
import * as stealth from "../stealth";
import { MAX_SCHEDULE_DELAY_SEC, SCHEDULE_WINDOWS } from "../../../../packages/shared/src/cash_v2";

const strict = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };
const read = { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } };

export async function register(app: FastifyInstance) {
  app.get("/v1/schedule/config", read, async () => ({ maxDelaySeconds: MAX_SCHEDULE_DELAY_SEC, windows: SCHEDULE_WINDOWS }));
  app.post("/v1/paylinks", strict, async (r) => stealth.createLink(r.body as never));
  app.post("/v1/paylinks/list", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (r) => ({ links: await stealth.listLinks(r.body as never) }));
  app.get<{ Params: { id: string } }>("/v1/paylinks/:id", read, async (r) => stealth.getLink(r.params.id));
  app.post<{ Params: { id: string } }>("/v1/paylinks/:id/revoke", strict, async (r) => stealth.revokeLink({ ...(r.body as object), id: r.params.id } as never));
}
