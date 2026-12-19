import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { Button } from "./ui";

// The explainer film (motion/), embedded frame-accurately: page scroll drives the film's clock.
// The frame renders the same deterministic scenes used for the video, so there is no video decoding while scrubbing.
const DURATION = 65.8; // stop on the final wordmark, before the film fades to black
const CHAPTERS: [number, string][] = [
  [0, "Yarrow"], [7.2, "The problem"], [14.4, "Private cash"], [24, "Withdraw"],
  [33.6, "The Safe"], [43.2, "Recovery"], [52.8, "Reserves"], [60, "Start"],
];

export function ScrollStory() {
  const reduce = useReducedMotion();
  const section = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [t, setT] = useState(0);
  const [watch, setWatch] = useState(false);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.storyReady) setReady(true); };
    addEventListener("message", onMsg);
    return () => removeEventListener("message", onMsg);
  }, []);

  useEffect(() => {
    if (reduce) return;
    let raf = 0;
    const tick = () => {
      raf = 0;
      const el = section.current; if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - innerHeight;
      const p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
      const nt = p * DURATION;
      setT(nt);
      frame.current?.contentWindow?.postMessage({ storyT: nt }, location.origin);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(tick); };
    addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    on();
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); cancelAnimationFrame(raf); };
  }, [reduce, ready]);

  const chapter = [...CHAPTERS].reverse().find(([s]) => t >= s)?.[1] ?? CHAPTERS[0][1];

  if (reduce) {
    return (
      <section className="border-b border-line">
        <div className="mx-auto max-w-[1200px] px-4 py-20 sm:px-6 lg:px-10">
          <Head onWatch={() => setWatch(true)} />
          <button onClick={() => setWatch(true)} className="mt-8 block w-full overflow-hidden rounded-[16px] border border-line" aria-label="Play the film">
            <img src="/story/poster.jpg" alt="Yarrow explainer film" className="aspect-video w-full object-cover" />
          </button>
        </div>
        {watch && <Watch onClose={() => setWatch(false)} />}
      </section>
    );
  }

  return (
    <section ref={section} className="relative border-b border-line" style={{ height: "max(420vh, 2600px)" }} aria-label="The Yarrow story, driven by scrolling">
      <div className="sticky top-16 flex h-[calc(100dvh-4rem)] flex-col justify-center overflow-hidden">
        <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-10">
          <Head onWatch={() => setWatch(true)} />
          <div className="relative mx-auto mt-6 overflow-hidden rounded-[16px] border border-line bg-[#0B0B0D] shadow-[0_40px_120px_-40px_rgba(0,0,0,.8)]"
            style={{ width: "min(100%, calc((100dvh - 15rem) * 16 / 9))", aspectRatio: "16 / 9" }}>
            <iframe ref={frame} src="/story/film.html?embed=1" title="Yarrow explainer, scroll to play" loading="lazy" tabIndex={-1}
              className="pointer-events-none absolute inset-0 h-full w-full border-0 transition-opacity duration-500" style={{ opacity: ready ? 1 : 0 }} />
            {!ready && <img src="/story/poster.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />}
          </div>
          <div className="mx-auto mt-4 flex items-center gap-4" style={{ width: "min(100%, calc((100dvh - 15rem) * 16 / 9))" }}>
            <span className="mono-s min-w-[9ch] text-accent">{chapter}</span>
            <div className="relative h-[2px] flex-1 overflow-hidden rounded bg-line" aria-hidden="true">
              <i className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${(t / DURATION) * 100}%` }} />
            </div>
            <span className="mono-s text-faint">{t < 0.5 ? "Scroll to play" : `${Math.round((t / DURATION) * 100)}%`}</span>
          </div>
        </div>
      </div>
      {watch && <Watch onClose={() => setWatch(false)} />}
    </section>
  );
}

function Head({ onWatch }: { onWatch: () => void }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="eyebrow">The story</div>
        <h2 className="display-l mt-2">Scroll through how it works.</h2>
      </div>
      <Button variant="ghost" size="sm" onClick={onWatch}>Watch with sound</Button>
    </div>
  );
}

function Watch({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Yarrow film" onClick={onClose}>
      <div className="w-full max-w-[1200px]" onClick={(e) => e.stopPropagation()}>
        <video src="/story/yarrow-720p.mp4" poster="/story/poster.jpg" controls autoPlay playsInline className="aspect-video w-full rounded-[16px] border border-line bg-black" />
        <div className="mt-3 text-right"><Button variant="ghost" size="sm" onClick={onClose}>Close</Button></div>
      </div>
    </div>
  );
}
