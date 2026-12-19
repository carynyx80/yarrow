export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) { super(message); }
}
export const bad = (code: string, message: string, extra?: Record<string, unknown>) => new ApiError(400, code, message, extra);
export const now = () => Math.floor(Date.now() / 1000);
export const lc = (a: string) => a.toLowerCase();
export const isAddr = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
export const isHash = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{64}$/.test(a);

/** Serialises every state-changing operation: one writer at a time, so ledger checks and writes never interleave. */
let chainP: Promise<unknown> = Promise.resolve();
export function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const p = chainP.then(fn, fn);
  chainP = p.catch(() => {});
  return p;
}
