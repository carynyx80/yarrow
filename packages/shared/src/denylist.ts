// Hard deny list: never accepted anywhere, regardless of configuration.
export const denylist: { address: string; reason: string }[] = [
  { address: "0x6a45E05B82FE3cA90e92a8b6801E27d38F41D101", reason: "Impostor WBTC with 18 decimals" },
  { address: "0xd3FCec4E6C6bF5D7369A912Dd52AB810F9b266d1", reason: "Empty cbBTC look-alike" },
  { address: "0x3bde42a1da8f1d95564f2c4a51a0cf73a725674c", reason: "No code on chain 4663" },
  { address: "0x1c8a973a8788C4A57371BEd1611830a83FD580F4", reason: "Not an issuer token" },
  { address: "0xFED508E349C47F669E57c1A1Ba476E5E0e6b918e", reason: "Not an issuer token" },
  { address: "0xC7C2a1DbA2d58354F4DE66869D607BEC64Cfdff7", reason: "Not an issuer token" },
];
export const isDenied = (a: string) => denylist.some((d) => d.address.toLowerCase() === a.toLowerCase());
