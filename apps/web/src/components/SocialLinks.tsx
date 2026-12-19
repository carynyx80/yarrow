import { brand } from "@pkg/shared/src/brand";

const ICONS = {
  x: <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.18h1.7L7.4 4.73H5.58l11.09 14.45Z" fill="currentColor" />,
  github: <path fillRule="evenodd" clipRule="evenodd" d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.58 9.58 0 0 1 5 0c1.91-1.3 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" fill="currentColor" />,
} as const;

const ITEMS = ([
  ["x", brand.socials.x, "Yarrow on X"],
  ["github", brand.socials.github, "Yarrow on GitHub"],
] as const).filter(([, href]) => href);

export function SocialLinks({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      {ITEMS.map(([k, href, label]) => (
        <a key={k} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}
          className="flex h-10 w-10 items-center justify-center rounded-[10px] text-muted transition hover:bg-raised hover:text-ink">
          <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{ICONS[k]}</svg>
        </a>
      ))}
    </div>
  );
}
