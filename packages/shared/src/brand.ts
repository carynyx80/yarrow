// Single source of truth for the brand. Rename the product by editing this file only.
export const brand = {
  name: "Yarrow",
  ticker: "$YARROW",
  slug: "yarrow",
  domain: "www.yarrow.ink",
  tagline: "Private cash. A vault that fights back.",
  taglineAlts: [
    "Send privately. Save behind a delay.",
    "Small, many, hard to trace back.",
    "Shielded transfers and a post-quantum recovery vault on Robinhood Chain.",
  ],
  description:
    "Send money privately, and keep savings in a Safe that a stolen key cannot empty in an instant. Built on Robinhood Chain.",
  notePrefix: "yarrow",
  legacyNotePrefixes: ["cairn"] as string[],
  socials: { x: "https://x.com/yarrowink", telegram: "", github: "https://github.com/carynyx80/yarrow" },
  logo: { mark: "/brand/mark.svg", favicon: "/brand/favicon.svg" },
  fonts: { display: "Plus Jakarta Sans", ui: "Plus Jakarta Sans", mono: "JetBrains Mono" },
  defaultTheme: "dark" as "dark" | "light",
  themes: {
    dark: {
      bg: "#070708", surface: "#0E0E10", raised: "#151517", overlay: "#1C1C1F",
      line: "#1F1F23", lineStrong: "#2F2F35",
      text: "#FFFFFF", textMuted: "#9C9C9D", textFaint: "#6B6B70",
      accent: "#FF6363", accentStrong: "#FF8585", accentInk: "#FFFFFF",
      safe: "#59D499", warn: "#FFC531", danger: "#FF4F4F", info: "#56C2FF",
    },
    light: {
      bg: "#F6F4EF", surface: "#FFFFFF", raised: "#FBFAF7", overlay: "#FFFFFF",
      line: "#E3DFD6", lineStrong: "#CFC9BC",
      text: "#15151A", textMuted: "#5F5C56", textFaint: "#77746D",
      accent: "#E5484D", accentStrong: "#C93A3F", accentInk: "#FFFFFF",
      safe: "#2F7D5A", warn: "#A86A1E", danger: "#B23A2C", info: "#3F5C80",
    },
  },
  intro: { enabled: true, durationMs: 5200, rememberKey: "brand.intro.seen" },
  audio: { masterGain: 0.5, defaultMuted: false },
  chain: { id: 4663, name: "Robinhood Chain", explorer: "https://robinhoodchain.blockscout.com" },
  audit: { reportUrl: "" },
  legal: {
    notAffiliated: "Yarrow is an independent project, not affiliated with Robinhood or any issuer.",
    riskUrl: "/docs/risk",
    termsUrl: "/docs/terms",
  },
} as const;
export type Brand = typeof brand;
