// Assemble circuit inputs. Public input order is fixed:
// [root, nullifierHash, recipient, relayer, fee, refund, denomId]
import type { Note } from "./note";
import { nullifierHashOf } from "./note";
export type WithdrawInput = Record<string, string | string[]>;
export function withdrawInput(note: Note, path: { pathElements: bigint[]; pathIndices: number[]; root: bigint }, recipient: string, relayer: string, fee: bigint): WithdrawInput {
  return {
    root: path.root.toString(),
    nullifierHash: nullifierHashOf(note).toString(),
    recipient: BigInt(recipient).toString(),
    relayer: BigInt(relayer).toString(),
    fee: fee.toString(),
    refund: "0",
    denomId: String(note.denomId),
    nullifier: note.nullifier.toString(),
    secret: note.secret.toString(),
    pathElements: path.pathElements.map(String),
    pathIndices: path.pathIndices.map(String),
  };
}
export const publicSignalsOf = (i: WithdrawInput) => [i.root, i.nullifierHash, i.recipient, i.relayer, i.fee, i.refund, i.denomId] as string[];
