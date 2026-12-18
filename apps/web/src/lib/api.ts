import { useEffect, useState, useCallback } from "react";
export class ApiErr extends Error { constructor(public code: string, message: string, public extra?: Record<string, unknown>) { super(message); } }
export async function api<T = any>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { ...(init?.json !== undefined ? { "content-type": "application/json" } : {}), ...init?.headers }, body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body });
  } catch {
    throw new ApiErr("OFFLINE", "Can't reach the server. Live updates paused.");
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  if (!res.ok) throw new ApiErr(data?.error ?? `HTTP_${res.status}`, data?.message ?? "Request failed.", data ?? undefined);
  return data as T;
}
export type Load<T> = { data: T | null; error: ApiErr | null; loading: boolean; reload: () => void };
export function useApi<T = any>(path: string | null, pollMs?: number): Load<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiErr | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);
  useEffect(() => {
    if (!path) { setLoading(false); return; }
    let alive = true;
    const run = () => api<T>(path).then((d) => { if (alive) { setData(d); setError(null); } }, (e) => { if (alive) setError(e); }).finally(() => alive && setLoading(false));
    run();
    const t = pollMs ? setInterval(run, pollMs) : undefined;
    return () => { alive = false; if (t) clearInterval(t); };
  }, [path, n, pollMs]);
  return { data, error, loading, reload };
}
