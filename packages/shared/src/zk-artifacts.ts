// SHA-256 pins for the browser proving artifacts. The prover refuses to run on a mismatch.
export const zkArtifacts = {
  wasm: { path: "/zk/withdraw.wasm", sha256: "b87c3aa71785ed04dcf6eff268f055bcad41692915c8c44644d74bf8623ccab8" },
  zkey: { path: "/zk/withdraw_final.zkey", sha256: "72a2a72eeedac0dc28b232c6b860c0de0df0e4b8f012be230ce066297f5fcb4a" },
} as const;
