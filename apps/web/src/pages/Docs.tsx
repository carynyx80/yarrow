import { NavLink, useParams } from "react-router-dom";
import { copy } from "@pkg/shared/src/copy";
import { PageHeader, Card } from "../components/ui";
import NotFound from "./NotFound";

const PAGES = [["", "How it works"], ["why", "Why"], ["trust", "Trust"], ["security", "Security"], ["privacy", "Privacy"], ["safe", "The Safe"], ["risk", "Risks"], ["terms", "Terms"]] as const;

export default function Docs() {
  const { page = "" } = useParams();
  const key = (page || "index") as keyof typeof copy.docs;
  const doc = copy.docs[key] as { title: string; body?: string[]; rows?: string[][] } | undefined;
  if (!doc || key === "notBuilt") return <NotFound />;
  return (
    <div className="grid gap-8 lg:grid-cols-[200px_1fr]">
      <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Docs">
        {PAGES.map(([p, l]) => (
          <NavLink key={p} to={`/docs${p ? "/" + p : ""}`} end className={({ isActive }) => `whitespace-nowrap rounded-[10px] px-3 py-2 text-[14px] font-medium ${isActive ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}>{l}</NavLink>
        ))}
      </nav>
      <article>
        <PageHeader eyebrow="Docs" title={doc.title} />
        {doc.body && <div className="measure space-y-5">{doc.body.map((p, i) => <p key={i} className="body-l text-muted">{p}</p>)}</div>}
        {doc.rows && (
          <div className="space-y-3">
            {doc.rows.map(([q, a]) => <Card key={q}><div className="font-semibold">{q}</div><p className="mt-2 text-muted">{a}</p></Card>)}
          </div>
        )}
        {key === "index" && (
          <Card className="mt-8"><div className="font-semibold">Deliberately not built</div><ul className="mt-3 list-disc space-y-1 pl-5 text-muted">{copy.docs.notBuilt.map((x) => <li key={x}>{x}</li>)}</ul></Card>
        )}
      </article>
    </div>
  );
}
