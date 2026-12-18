// Allow-listed assets on Robinhood Chain (4663). Addresses verified live (docs/verification-log.md).
export type Asset = {
  symbol: string;
  name: string;
  address: `0x${string}`; // 0x000…000 = native ETH
  decimals: number;
  kind: "native" | "stable" | "crypto" | "stock";
  feed: `0x${string}` | null;
  maxAgeSec: number;
  pool: boolean; // usable in the shielded pool
};

export const NATIVE = "0x0000000000000000000000000000000000000000" as const;

export const assets: Asset[] = [
  { symbol: "ETH", name: "Ether", address: NATIVE, decimals: 18, kind: "native", feed: "0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9", maxAgeSec: 7200, pool: false },
  { symbol: "USDG", name: "Global Dollar", address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", decimals: 6, kind: "stable", feed: "0x61B7e5650328764B076A108EFF5fa7282a1B9aD2", maxAgeSec: 26 * 3600, pool: true },
  { symbol: "WETH", name: "Wrapped Ether", address: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73", decimals: 18, kind: "crypto", feed: "0x78F3556b67E17Df817D51Ef5a990cDaF09E8d3A9", maxAgeSec: 7200, pool: true },
  { symbol: "cbBTC", name: "Coinbase Wrapped BTC", address: "0xCEC185eB182c47d1bA1EFc84e6959e18cd620Be4", decimals: 8, kind: "crypto", feed: "0x0009cD492adf8167f9eEBf1293556A673530a21a", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "TSLA", name: "Tesla", address: "0x322F0929c4625eD5bAd873c95208D54E1c003b2d", decimals: 18, kind: "stock", feed: "0x4A1166a659A55625345e9515b32adECea5547C38", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "NVDA", name: "NVIDIA", address: "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC", decimals: 18, kind: "stock", feed: "0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "AAPL", name: "Apple", address: "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9", decimals: 18, kind: "stock", feed: "0x6B22A786bAa607d76728168703a39Ea9C99f2cD0", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "SPY", name: "SPDR S&P 500 ETF", address: "0x117cc2133c37B721F49dE2A7a74833232B3B4C0C", decimals: 18, kind: "stock", feed: "0x319724394D3A0e3669269846abE664Cd621f9f6A", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "QQQ", name: "Invesco QQQ", address: "0xD5f3879160bc7c32ebb4dC785F8a4F505888de68", decimals: 18, kind: "stock", feed: "0x80901d846d5D7B030F26B480776EE3b29374C2ae", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "COIN", name: "Coinbase Global", address: "0x6330D8C3178a418788dF01a47479c0ce7CCF450b", decimals: 18, kind: "stock", feed: "0xA3a468A452940B7D6b69991207B508c609a98Ef2", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "MSTR", name: "Strategy", address: "0xec262a75e413fAfD0dF80480274532C79D42da09", decimals: 18, kind: "stock", feed: "0x396118bdFB181e6240E74D243F266B061c0edc3D", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "SLV", name: "iShares Silver Trust", address: "0x411eFb0E7f985935DAec3D4C3ebaEa0d0AD7D89f", decimals: 18, kind: "stock", feed: "0x209b73908e92Ae021826eD79609845451Ecba2ce", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "USO", name: "United States Oil Fund", address: "0xa30FA36Db767ad9eD3f7a60fC79526fB4d56D344", decimals: 18, kind: "stock", feed: "0x75a9c76Ef439e2C7c2E5a34Ab105EcFe3766431c", maxAgeSec: 26 * 3600, pool: false },
  { symbol: "GLD", name: "SPDR Gold Trust", address: "0xC9a981FEE1F9DEc688bb123ccDeCc63D0deBFC4e", decimals: 18, kind: "stock", feed: null, maxAgeSec: 0, pool: false },
];

export const assetByAddress = (a: string) => assets.find((x) => x.address.toLowerCase() === a.toLowerCase());
export const assetBySymbol = (s: string) => assets.find((x) => x.symbol === s);

export type Denomination = { id: number; symbol: "USDG" | "WETH"; amount: bigint; label: string };
const U = 10n ** 6n;
const E = 10n ** 18n;
export const denominations: Denomination[] = [
  { id: 1, symbol: "USDG", amount: 10n * U, label: "10" },
  { id: 2, symbol: "USDG", amount: 50n * U, label: "50" },
  { id: 3, symbol: "USDG", amount: 100n * U, label: "100" },
  { id: 4, symbol: "USDG", amount: 500n * U, label: "500" },
  { id: 5, symbol: "USDG", amount: 1000n * U, label: "1,000" },
  { id: 6, symbol: "USDG", amount: 5000n * U, label: "5,000" },
  { id: 11, symbol: "WETH", amount: E / 100n, label: "0.01" },
  { id: 12, symbol: "WETH", amount: (E * 5n) / 100n, label: "0.05" },
  { id: 13, symbol: "WETH", amount: E / 10n, label: "0.1" },
  { id: 14, symbol: "WETH", amount: E / 2n, label: "0.5" },
  { id: 15, symbol: "WETH", amount: E, label: "1" },
];
export const denomById = (id: number) => denominations.find((d) => d.id === id);

/** Greedy split of an amount into available denominations (largest first). */
export function decompose(symbol: "USDG" | "WETH", amount: bigint): { parts: Denomination[]; remainder: bigint } {
  const ds = denominations.filter((d) => d.symbol === symbol).sort((a, b) => (a.amount > b.amount ? -1 : 1));
  const parts: Denomination[] = [];
  let left = amount;
  for (const d of ds) while (left >= d.amount) { parts.push(d); left -= d.amount; }
  return { parts, remainder: left };
}
