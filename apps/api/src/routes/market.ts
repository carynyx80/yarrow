// HTTP routes for the agent marketplace. Expert and buyer actions use a wallet sign-in session (Bearer token).
import type { FastifyInstance } from "fastify";
import * as market from "../market";

const strict = { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } };
const write = { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } };
const read = { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } };
const chatLimit = { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } };
type B = Record<string, unknown>;

export async function register(app: FastifyInstance, operator: (r: { headers: Record<string, unknown> }) => void) {
  app.get("/v1/market/config", read, async () => market.config());
  app.get("/v1/market/stats", read, async () => market.stats());
  app.get<{ Querystring: { kind?: string; expert?: string } }>("/v1/market/agents", read, async (r) => ({ agents: await market.listAgents(r.query) }));
  app.get<{ Params: { id: string } }>("/v1/market/agents/:id", read, async (r) => {
    const viewer = r.headers.authorization ? await market.sessionAddress(r.headers.authorization).catch(() => undefined) : undefined;
    return market.getAgent(r.params.id, viewer);
  });
  app.get<{ Params: { v: string } }>("/v1/safe/:v/agents", read, async (r) => ({ installs: await market.installsOf(r.params.v) }));

  app.post("/v1/market/session", strict, async (r) => market.signIn((r.body ?? {}) as B));
  const me = (r: { headers: Record<string, unknown> }) => market.sessionAddress(r.headers.authorization);

  // Experts: publishing is autonomous. Agents go live at once; the operator can remove one that breaks the rules.
  app.get("/v1/market/me/agents", write, async (r) => ({ agents: await market.myAgents(await me(r)) }));
  app.post("/v1/market/agents", strict, async (r) => market.publish(await me(r), (r.body ?? {}) as B));
  app.put<{ Params: { id: string } }>("/v1/market/agents/:id", write, async (r) => market.updateAgent(await me(r), r.params.id, (r.body ?? {}) as B));
  app.post<{ Params: { id: string } }>("/v1/market/agents/:id/listing", write, async (r) => market.setListed(await me(r), r.params.id, !!(r.body as B)?.listed));
  app.get("/v1/market/me/sales", write, async (r) => ({ sales: await market.mySales(await me(r)) }));

  // Buyers: create an order, pay it on-chain through the splitter, then confirm with the transaction hash.
  app.post("/v1/market/orders", strict, async (r) => market.createOrder(await me(r), String((r.body as B)?.agentId ?? "")));
  app.post<{ Params: { id: string } }>("/v1/market/orders/:id/confirm", strict, async (r) => market.confirmOrder(await me(r), r.params.id, String((r.body as B)?.txHash ?? "")));
  app.get("/v1/market/me/orders", write, async (r) => ({ orders: await market.myOrders(await me(r)) }));

  app.get<{ Params: { id: string } }>("/v1/market/agents/:id/chat", write, async (r) => ({ messages: await market.chatHistory(await me(r), r.params.id) }));
  app.post<{ Params: { id: string } }>("/v1/market/agents/:id/chat", chatLimit, async (r) => market.chat(await me(r), r.params.id, (r.body as B)?.message));

  // Operator: register the deployed revenue contract (checked on-chain against the compiled code), remove agents.
  app.post("/v1/operator/market/splitter", strict, async (r) => { operator(r); return market.registerSplitter(String((r.body as B)?.address ?? "")); });
  app.post<{ Params: { id: string } }>("/v1/operator/market/agents/:id/delist", strict, async (r) => { operator(r); return market.operatorDelist(r.params.id, String((r.body as B)?.reason ?? "")); });
}
