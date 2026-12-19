import { useState } from "react";
import QRCode from "qrcode";
import { brand } from "@pkg/shared/src/brand";
import { denomById } from "@pkg/shared/src/tokens";
import { PageHeader, Card, Eyebrow, Button, Badge, Field, Input, Textarea, Empty, Copy, useToast } from "../components/ui";
import { NotesGate } from "../components/NotesGate";
import { useNotesLock } from "../components/Shell";
import * as local from "../lib/vault";
import { api } from "../lib/api";
import { download } from "../lib/safeOps";
import { nullifierHashHex, commitmentHex } from "@pkg/notes/src/note";

export default function CashNotes() {
  useNotesLock();
  const toast = useToast();
  const [pass, setPass] = useState(""), [rpass, setRpass] = useState(""), [rtext, setRtext] = useState(""), [imp, setImp] = useState("");
  const [qr, setQr] = useState<string | null>(null), [qrNote, setQrNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const notes = local.current()?.notes ?? [];

  const refresh = async () => {
    setBusy("refresh");
    try {
      for (const n of notes) {
        const r = await api<{ spent: boolean }>(`/v1/pool/nullifier/${n.nullifierHash}`);
        if (r.spent && n.status !== "spent") await local.mutate((w) => { const x = w.notes.find((y) => y.commitment === n.commitment); if (x) x.status = "spent"; });
        if (!r.spent && n.status === "submitted") await local.mutate((w) => { const x = w.notes.find((y) => y.commitment === n.commitment); if (x) x.status = "unspent"; });
        if (n.status === "pending_deposit" && n.txHash) {
          try {
            const res = await api<{ leafIndex: number }>("/v1/pool/deposit", { method: "POST", json: { denomId: n.denomId, commitment: n.commitment, txHash: n.txHash } });
            const note = local.parse(n.note); note.leafIndex = res.leafIndex;
            const fin = local.toStored(note, "unspent");
            await local.mutate((w) => { const x = w.notes.find((y) => y.commitment === n.commitment); if (x) { x.note = fin.note; x.status = "unspent"; } });
          } catch (e: any) { if (e.code === "TX_ALREADY_USED") await local.mutate((w) => { const x = w.notes.find((y) => y.commitment === n.commitment); if (x) x.status = "unspent"; }); }
        }
      }
      toast({ text: "Note status checked against the ledger.", tone: "info" });
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };

  const backup = async (mode: "file" | "text" | "qr") => {
    if (pass.length < 10) return toast({ text: "Backup passphrase must be at least 10 characters.", tone: "danger" });
    setBusy("backup");
    try {
      const text = await local.exportBackup(pass);
      if (mode === "file") download(`${brand.slug}-notes-backup-${new Date().toISOString().slice(0, 10)}.${brand.slug}backup`, text);
      if (mode === "text") await navigator.clipboard.writeText(text);
      if (mode === "qr") { if (text.length > 2000) throw new Error(`Backup is ${text.length} bytes; QR is limited to 2,000. Use the file.`); setQr(await QRCode.toDataURL(text, { margin: 1, width: 320 })); }
      await local.mutate((w) => w.notes.forEach((n) => (n.backedUp = true)));
      toast({ text: mode === "text" ? "Encrypted backup copied." : "Backup ready.", tone: "safe" });
    } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Private Cash" title="Notes" actions={<Button variant="ghost" busy={busy === "refresh"} onClick={refresh}>Check status</Button>} />
      <NotesGate>
        <Card>
          <Eyebrow>Notes on this device</Eyebrow>
          {!notes.length ? <div className="mt-4"><Empty title="No notes yet.">Deposit to create one, or import a note someone gave you.</Empty></div> : (
            <ul className="mt-4 space-y-2">{notes.map((n) => {
              const d = denomById(n.denomId);
              return (
                <li key={n.commitment} className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line px-4 py-3">
                  <span className="mono">{d?.label} {d?.symbol}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={n.status === "unspent" ? "safe" : n.status === "spent" ? "neutral" : n.status === "failed" ? "danger" : "warn"}>{n.status.replace("_", " ")}</Badge>
                    {!n.backedUp && n.status === "unspent" && <Badge tone="warn">not backed up</Badge>}
                    <Copy text={n.note} label="Copy note" />
                    <button className="mono-s text-faint underline" onClick={async () => { setQrNote(await QRCode.toDataURL(n.note, { margin: 1, width: 280 })); }}>QR</button>
                  </span>
                </li>);
            })}</ul>
          )}
          {qrNote && <div className="mt-4 flex items-center gap-4"><img src={qrNote} alt="QR code of the note string. It contains the note's secret." className="rounded-md bg-white p-2" /><Button size="sm" variant="ghost" onClick={() => setQrNote(null)}>Hide</Button></div>}
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h2 className="display-m">Back up</h2>
            <p className="mt-2 text-muted">One encrypted file with every note and your stealth keys. It never includes Safe recovery words.</p>
            <div className="mt-4 space-y-3">
              <Field label="Backup passphrase"><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" /></Field>
              <div className="flex flex-wrap gap-2"><Button busy={busy === "backup"} onClick={() => backup("file")}>Download</Button><Button variant="ghost" onClick={() => backup("text")}>Copy as text</Button><Button variant="ghost" onClick={() => backup("qr")}>QR</Button></div>
              {qr && <img src={qr} alt="QR code of the encrypted backup" className="rounded-md bg-white p-2" />}
            </div>
          </Card>
          <Card>
            <h2 className="display-m">Restore</h2>
            <p className="mt-2 text-muted">Merges notes from a backup; duplicates are skipped.</p>
            <div className="mt-4 space-y-3">
              <input type="file" accept={`.${brand.slug}backup,.cairnbackup,application/json`} className="block w-full text-[14px] text-muted file:mr-3 file:h-10 file:rounded-[10px] file:border file:border-line file:bg-raised file:px-3 file:text-ink" onChange={async (e) => setRtext((await e.target.files?.[0]?.text()) ?? "")} />
              <Textarea rows={3} className="mono-s" placeholder="…or paste backup text" value={rtext} onChange={(e) => setRtext(e.target.value)} />
              <Field label="Backup passphrase"><Input type="password" value={rpass} onChange={(e) => setRpass(e.target.value)} /></Field>
              <Button variant="ghost" disabled={!rtext || !rpass} onClick={async () => { try { const n = await local.importBackup(rtext, rpass); toast({ text: `Restored ${n} note(s).`, tone: "safe" }); } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); } }}>Restore</Button>
            </div>
          </Card>
          <Card className="md:col-span-2">
            <h2 className="display-m">Import a note</h2>
            <p className="mt-2 text-muted">Someone handed you a note string. Importing it lets you withdraw it. Whoever gave it to you can also still withdraw it, so withdraw soon.</p>
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <Input className="mono" value={imp} onChange={(e) => setImp(e.target.value)} placeholder={`${brand.notePrefix}note-v1-…`} />
              <Button variant="ghost" onClick={async () => {
                try {
                  const n = local.parse(imp);
                  if (n.leafIndex === 0xffffffff) throw new Error("That note was never confirmed as deposited.");
                  const s = await api<{ spent: boolean }>(`/v1/pool/nullifier/${nullifierHashHex(n)}`);
                  const stored = local.toStored(n, s.spent ? "spent" : "unspent");
                  await local.mutate((w) => { if (!w.notes.some((x) => x.commitment === commitmentHex(n))) w.notes.push(stored); });
                  setImp(""); toast({ text: s.spent ? "Imported, but that note is already spent." : "Note imported.", tone: s.spent ? "danger" : "safe" });
                } catch (e) { toast({ text: (e as Error).message, tone: "danger" }); }
              }}>Import</Button>
            </div>
          </Card>
        </div>
        <div className="mt-6"><Button variant="ghost" onClick={() => local.lock()}>Lock now</Button></div>
      </NotesGate>
    </div>
  );
}
