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
  fonts: { display: "Instrument Serif", ui: "Plus Jakarta Sans", mono: "JetBrains Mono" },
  defaultTheme: "dark" as "dark" | "light",
  themes: {
    dark: {
      bg: "#0B0B0D", surface: "#121215", raised: "#19191D", overlay: "#202026",
      line: "#2A2A31", lineStrong: "#3A3A44",
      text: "#F4F1EA", textMuted: "#A19E97", textFaint: "#7C7A74",
      accent: "#C9B99A", accentStrong: "#E2D4B7", accentInk: "#0B0B0D",
      safe: "#7FB89A", warn: "#E0A458", danger: "#E0604F", info: "#8FA8C8",
    },
    light: {
      bg: "#F6F4EF", surface: "#FFFFFF", raised: "#FBFAF7", overlay: "#FFFFFF",
      line: "#E3DFD6", lineStrong: "#CFC9BC",
      text: "#15151A", textMuted: "#5F5C56", textFaint: "#77746D",
      accent: "#7A6846", accentStrong: "#5C4D31", accentInk: "#FFFFFF",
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
