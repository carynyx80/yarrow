// 24-word BIP-39 encoding of the 32-byte master secret (the entropy itself is the secret).
import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
export const newMaster = () => crypto.getRandomValues(new Uint8Array(32));
export const masterToWords = (m: Uint8Array) => entropyToMnemonic(m, wordlist);
export const wordsToMaster = (words: string) => {
  const norm = words.trim().toLowerCase().split(/\s+/).join(" ");
  if (!validateMnemonic(norm, wordlist)) throw new Error("Those 24 words do not form a valid recovery phrase.");
  const e = mnemonicToEntropy(norm, wordlist);
  if (e.length !== 32) throw new Error("Recovery phrase must be 24 words.");
  return e;
};
