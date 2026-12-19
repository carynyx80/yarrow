#!/usr/bin/env bash
# Operator-run Groth16 setup for the withdraw circuit (see docs/ceremony.md).
set -euo pipefail
cd "$(dirname "$0")/.."
S="npx snarkjs"
W=${WORK:-circuits/ceremony}
mkdir -p "$W" public/zk
rnd() { head -c 64 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
$S powersoftau new bn128 13 "$W/pot_0.ptau"
$S powersoftau contribute "$W/pot_0.ptau" "$W/pot_1.ptau" --name="cairn-p1-a" -e="$(rnd)"
$S powersoftau contribute "$W/pot_1.ptau" "$W/pot_2.ptau" --name="cairn-p1-b" -e="$(rnd)"
$S powersoftau beacon "$W/pot_2.ptau" "$W/pot_beacon.ptau" "${BEACON_P1:?}" 10 -n="phase1 beacon"
$S powersoftau prepare phase2 "$W/pot_beacon.ptau" "$W/pot_final.ptau"
$S powersoftau verify "$W/pot_final.ptau"
$S groth16 setup circuits/build/withdraw.r1cs "$W/pot_final.ptau" "$W/w_0.zkey"
$S zkey contribute "$W/w_0.zkey" "$W/w_1.zkey" --name="cairn-p2-a" -e="$(rnd)"
$S zkey contribute "$W/w_1.zkey" "$W/w_2.zkey" --name="cairn-p2-b" -e="$(rnd)"
$S zkey beacon "$W/w_2.zkey" public/zk/withdraw_final.zkey "${BEACON_P2:?}" 10 -n="phase2 beacon"
$S zkey verify circuits/build/withdraw.r1cs "$W/pot_final.ptau" public/zk/withdraw_final.zkey
$S zkey export verificationkey public/zk/withdraw_final.zkey circuits/verification_key.json
cp circuits/build/withdraw_js/withdraw.wasm public/zk/withdraw.wasm
sha256sum public/zk/withdraw.wasm public/zk/withdraw_final.zkey circuits/verification_key.json
