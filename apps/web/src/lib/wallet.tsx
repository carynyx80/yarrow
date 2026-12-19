import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPublicClient, http, numberToHex, toHex, encodeFunctionData, erc20Abi, type Hex } from "viem";
import { COMPANY_WALLET } from "@pkg/shared/src/params";
import { NATIVE } from "@pkg/shared/src/tokens";

export const CHAIN = { id: 4663, hex: "0x1237", name: "Robinhood Chain", rpc: "https://rpc.mainnet.chain.robinhood.com", explorer: "https://robinhoodchain.blockscout.com" };
export const publicClient = createPublicClient({ transport: http(CHAIN.rpc, { retryCount: 3 }) });
const TAG = { pool: "ca1f0001", vault: "ca1f0002", setup: "ca1f0003" } as const;

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<any>; on?: (e: string, f: (...a: any[]) => void) => void; removeListener?: (e: string, f: (...a: any[]) => void) => void };
type Discovered = { info: { uuid: string; name: string; icon: string; rdns: string }; provider: Eip1193 };

type Ctx = {
  address: string | null; chainId: number | null; wrongChain: boolean; providers: Discovered[]; hasWallet: boolean;
  connect: (p?: Discovered) => Promise<string>; disconnect: () => void; switchChain: () => Promise<void>;
  signMessage: (m: string) => Promise<Hex>;
  sendTagged: (asset: string, amount: bigint, kind: keyof typeof TAG, payload32: string) => Promise<Hex>;
  sendPlain: (asset: string, amount: bigint, to: string) => Promise<Hex>;
  /** Any transaction from the connected wallet; `to` null deploys a contract. */
  sendTx: (to: string | null, data: Hex, value?: bigint) => Promise<Hex>;
};
const WalletCtx = createContext<Ctx | null>(null);
export const useWallet = () => useContext(WalletCtx)!;

export function WalletProvider({ children }: { children: ReactNode }) {
  const [providers, setProviders] = useState<Discovered[]>([]);
  const [prov, setProv] = useState<Eip1193 | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);

  useEffect(() => {
    const onAnnounce = (e: Event) => {
      const d = (e as CustomEvent).detail as Discovered;
      setProviders((ps) => (ps.some((p) => p.info.uuid === d.info.uuid) ? ps : [...ps, d]));
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  const legacy = (window as unknown as { ethereum?: Eip1193 }).ethereum ?? null;
  const hasWallet = providers.length > 0 || !!legacy;

  useEffect(() => {
    if (!prov) return;
    const onAcc = (a: string[]) => setAddress(a[0]?.toLowerCase() ?? null);
    const onChain = (c: string) => setChainId(parseInt(c, 16));
    prov.on?.("accountsChanged", onAcc); prov.on?.("chainChanged", onChain);
    return () => { prov.removeListener?.("accountsChanged", onAcc); prov.removeListener?.("chainChanged", onChain); };
  }, [prov]);

  // Reconnect silently if previously authorised.
  useEffect(() => {
    const p = legacy;
    if (!p || localStorage.getItem("brand.wallet.connected") !== "1") return;
    p.request({ method: "eth_accounts" }).then(async (a: string[]) => {
      if (a[0]) { setProv(p); setAddress(a[0].toLowerCase()); setChainId(parseInt(await p.request({ method: "eth_chainId" }), 16)); }
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback(async (d?: Discovered) => {
    const p = d?.provider ?? providers[0]?.provider ?? legacy;
    if (!p) throw new Error("No browser wallet found. Install one, or open this page in your wallet's browser.");
    const accts: string[] = await p.request({ method: "eth_requestAccounts" });
    setProv(p); setAddress(accts[0].toLowerCase());
    setChainId(parseInt(await p.request({ method: "eth_chainId" }), 16));
    localStorage.setItem("brand.wallet.connected", "1");
    return accts[0].toLowerCase();
  }, [providers, legacy]);

  const disconnect = useCallback(() => { setAddress(null); setProv(null); localStorage.removeItem("brand.wallet.connected"); }, []);

  const switchChain = useCallback(async () => {
    if (!prov) return;
    try {
      await prov.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN.hex }] });
    } catch (e: any) {
      if (e?.code === 4902 || /unrecognized|not added|unknown chain/i.test(String(e?.message))) {
        await prov.request({ method: "wallet_addEthereumChain", params: [{ chainId: CHAIN.hex, chainName: CHAIN.name, rpcUrls: [CHAIN.rpc], blockExplorerUrls: [CHAIN.explorer], nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } }] });
      } else throw e;
    }
    setChainId(parseInt(await prov.request({ method: "eth_chainId" }), 16));
  }, [prov]);

  const ensure = useCallback(async () => {
    if (!prov || !address) throw new Error("Connect a wallet first.");
    const c = parseInt(await prov.request({ method: "eth_chainId" }), 16);
    if (c !== CHAIN.id) await switchChain();
    return { p: prov, from: address };
  }, [prov, address, switchChain]);

  const signMessage = useCallback(async (m: string) => {
    const { p, from } = await ensure();
    return (await p.request({ method: "personal_sign", params: [toHex(m), from] })) as Hex;
  }, [ensure]);

  const sendRaw = useCallback(async (to: string | null, data: Hex, value: bigint) => {
    const { p, from } = await ensure();
    return (await p.request({ method: "eth_sendTransaction", params: [{ from, ...(to ? { to } : {}), data, value: numberToHex(value) }] })) as Hex;
  }, [ensure]);
  const sendTx = useCallback((to: string | null, data: Hex, value = 0n) => sendRaw(to, data, value), [sendRaw]);

  const sendTagged = useCallback(async (asset: string, amount: bigint, kind: keyof typeof TAG, payload32: string) => {
    const sfx = TAG[kind] + payload32.replace(/^0x/, "").toLowerCase().padStart(64, "0");
    if (asset === NATIVE) return sendRaw(COMPANY_WALLET, ("0x" + sfx) as Hex, amount);
    const data = encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [COMPANY_WALLET, amount] }) + sfx;
    return sendRaw(asset, data as Hex, 0n);
  }, [sendRaw]);

  const sendPlain = useCallback(async (asset: string, amount: bigint, to: string) => {
    if (asset === NATIVE) return sendRaw(to, "0x", amount);
    return sendRaw(asset, encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to as Hex, amount] }), 0n);
  }, [sendRaw]);

  const value = useMemo<Ctx>(() => ({ address, chainId, wrongChain: !!address && chainId !== CHAIN.id, providers, hasWallet, connect, disconnect, switchChain, signMessage, sendTagged, sendPlain, sendTx }),
    [address, chainId, providers, hasWallet, connect, disconnect, switchChain, signMessage, sendTagged, sendPlain, sendTx]);
  return <WalletCtx.Provider value={value}>{children}</WalletCtx.Provider>;
}

export async function waitForTx(hash: Hex) {
  const r = await publicClient.waitForTransactionReceipt({ hash, timeout: 180_000, pollingInterval: 1500 });
  if (r.status !== "success") throw new Error("The transaction reverted on chain.");
  return r;
}

export async function balanceOf(asset: string, who: string): Promise<bigint> {
  if (asset === NATIVE) return publicClient.getBalance({ address: who as Hex });
  return publicClient.readContract({ address: asset as Hex, abi: erc20Abi, functionName: "balanceOf", args: [who as Hex] });
}
