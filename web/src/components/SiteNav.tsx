import { useEffect, useState } from "react";

export type NavHealth =
  | { state: "loading" }
  | { state: "ready"; pipeline: string; policy: string }
  | { state: "unreachable" };

const LINKS = [
  { href: "/#pipeline", label: "Pipeline" },
  { href: "/#models", label: "Models" },
  { href: "/#brief", label: "A real brief" },
] as const;

/** Floating glass pill, detached from the top edge. The same bar serves both pages. */
export function SiteNav({ health, active }: { health: NavHealth; active: "home" | "tool" }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const status =
    health.state === "ready"
      ? `pipeline ${health.pipeline} · policy ${health.policy}`
      : health.state === "loading"
        ? "reading backend"
        : "backend unreachable";

  return (
    <>
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-4">
        <div className="pointer-events-auto glass flex h-14 w-full max-w-[1120px] items-center justify-between gap-4 rounded-full px-2.5 pl-5 backdrop-blur-2xl">
          <a href="/" className="flex items-center gap-2.5 no-underline">
            <Mark />
            <span className="text-[14.5px] font-medium tracking-tight text-ink">NeuroAgent</span>
          </a>

          <nav aria-label="Page" className="hidden items-center gap-1 md:flex">
            {LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-full px-3.5 py-1.5 text-[13px] text-muted no-underline transition-colors duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] hover:bg-white/5 hover:text-ink"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 pr-1 lg:flex" data-testid={active === "home" ? "health-line" : "tool-health"}>
              <span className="live-dot" data-state={health.state === "ready" ? "up" : health.state === "loading" ? "loading" : "down"} />
              <span className="num text-[11px] text-faint">{status}</span>
            </span>
            {active === "tool" ? (
              <a href="/" className="pill-ghost hidden !px-4 !py-2 text-[13px] sm:inline-flex">
                About
              </a>
            ) : (
              <a href="/app/" className="pill-primary !py-1 !pr-1 !pl-4 text-[13px]">
                Open the tool
                <span className="pill-icon" aria-hidden="true">
                  <Arrow />
                </span>
              </a>
            )}
            <button
              type="button"
              className="grid size-10 place-items-center rounded-full border border-white/10 md:hidden"
              aria-expanded={open}
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((value) => !value)}
            >
              <span className="relative block h-3 w-4">
                <span className={`absolute inset-x-0 top-0 h-px bg-ink transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "translate-y-[5.5px] rotate-45" : ""}`} />
                <span className={`absolute inset-x-0 bottom-0 h-px bg-ink transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${open ? "-translate-y-[5.5px] -rotate-45" : ""}`} />
              </span>
            </button>
          </div>
        </div>
      </header>

      {open ? (
        <div className="fixed inset-0 z-30 flex flex-col justify-end bg-[#03050b]/80 px-4 pt-24 pb-8 backdrop-blur-3xl md:hidden">
          <nav aria-label="Menu" className="grid gap-1">
            {LINKS.map((link, index) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="reveal py-3 text-[32px] font-medium tracking-tight text-ink no-underline"
                data-in="true"
                style={{ transitionDelay: `${80 + index * 60}ms` }}
              >
                {link.label}
              </a>
            ))}
            <a href="/app/" onClick={() => setOpen(false)} className="pill-primary mt-6 w-max">
              Open the tool
              <span className="pill-icon" aria-hidden="true">
                <Arrow />
              </span>
            </a>
          </nav>
        </div>
      ) : null}
    </>
  );
}

function Mark() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M1 11h3l2-5 2.2 9 2.3-7 2 3H21" fill="none" stroke="#5ee7f5" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Arrow() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M3 11 L11 3 M5 3 H11 V9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
