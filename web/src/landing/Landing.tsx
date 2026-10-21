import { Suspense, lazy, useEffect, useState } from "react";
import { Reveal } from "@/components/Reveal";
import { SiteNav, type NavHealth } from "@/components/SiteNav";
import { SampleBrief } from "@/landing/SampleBrief";
import { StageSequence } from "@/landing/StageSequence";
import { POLICY_THRESHOLDS, SAMPLE_CALIBRATION, SAMPLE_VERDICT } from "@/landing/sample";
import { getHealth, type Health } from "@/lib/api";
import { verdictTone } from "@/lib/tone";

const HeroScene = lazy(() => import("@/landing/HeroScene").then((module) => ({ default: module.HeroScene })));

const PRECEDENCE = [
  ["Invalid input", "Reject it"],
  ["Poor quality, recheck left", "Recheck once"],
  ["Poor quality, budget spent", "Ask a person"],
  ["No prediction, or too few trials", "Return uncertain"],
  ["A warning, a split vote, or weak confidence", "Accept, and say so"],
  ["Every gate holds", "Accept"],
] as const;

export function Landing() {
  const health = useBackendHealth();
  const tone = verdictTone(SAMPLE_VERDICT.decision);

  return (
    <div className="grain min-h-screen">
      <SiteNav health={health} active="home" />

      <section className="mesh relative min-h-[100dvh] overflow-hidden">
        <div className="pointer-events-none absolute inset-0 opacity-80">
          <Suspense fallback={null}>
            <HeroScene />
          </Suspense>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-bg to-transparent" />

        <div className="relative mx-auto grid max-w-[1120px] items-center gap-16 px-5 pt-36 pb-24 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.85fr)] lg:pt-44 lg:pb-32">
          <div>
            <p className="eyebrow">
              <span className="live-dot" data-state={health.state === "ready" ? "up" : health.state === "loading" ? "loading" : "down"} />
              Motor imagery · human reviewed
            </p>
            <h1 className="display mt-6 text-[46px] sm:text-[68px] lg:text-[76px]">
              See which hand
              <br />
              the brain <span className="accent-serif">imagined.</span>
            </h1>
            <p className="mt-6 max-w-md text-[16px] leading-relaxed text-muted">
              Five stages read one EEG recording. A fixed policy writes the verdict. A reviewer records the final call —
              and that call never overwrites the machine’s.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <a href="/app/" className="pill-primary">
                Open the tool
                <span className="pill-icon" aria-hidden="true">
                  <Arrow />
                </span>
              </a>
              <a href="#pipeline" className="pill-ghost">
                How a verdict is fixed
              </a>
            </div>
            <dl className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-white/8 pt-6">
              <Stat value="61.0%" label="FBCNet, held-out" />
              <Stat value="55.4%" label="CSP+LDA baseline" />
              <Stat value="0.079" label="calibration error" />
            </dl>
          </div>

          <aside className="animate-float motion-reduce:animate-none">
            <div className="tray rounded-[1.75rem] p-1.5">
              <div className="glass rounded-[calc(1.75rem-0.375rem)] px-6 py-6">
                <div className="flex items-center justify-between">
                  <p className="label-micro">S001R03.edf · 15 trials</p>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${tone.wash}`}>{tone.label}</span>
                </div>
                <p className={`mt-5 text-[22px] leading-none font-medium tracking-tight ${tone.text}`}>
                  Accept with warning
                </p>
                <p className="mt-3 text-[13px] leading-relaxed text-muted">
                  Predicted left hand. Only 53% of trials agreed, so the brief keeps the split instead of hiding it.
                </p>
                <div className="mt-6 space-y-3">
                  <MiniBar label="Left" value={0.5414} tone="bg-amber" />
                  <MiniBar label="Right" value={0.4586} tone="bg-cyan" />
                </div>
                <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/8 pt-5">
                  <Field label="band" value={SAMPLE_CALIBRATION.band} />
                  <Field label="band accuracy" value="60%" />
                  <Field label="temperature" value="1.70" />
                </div>
              </div>
            </div>
            <p className="mt-3 px-2 text-[12px] text-faint">
              The traces are drawn. The numbers are a real job this pipeline stored.
            </p>
          </aside>
        </div>
      </section>

      <section id="pipeline" className="mx-auto max-w-[1120px] px-5 py-28">
        <Reveal>
          <div className="max-w-xl">
            <p className="eyebrow">Five stages, one direction</p>
            <h2 className="display mt-5 text-[36px] sm:text-[48px]">
              Each stage does <span className="accent-serif">one thing.</span>
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-muted">
              The reviewer sees the same sequence the machine ran, including the stage that refused to continue.
            </p>
          </div>
        </Reveal>
        <div className="mt-12">
          <StageSequence />
        </div>
      </section>

      <section id="models" className="mx-auto max-w-[1120px] px-5 pb-28">
        <Reveal>
          <div className="max-w-xl">
            <p className="eyebrow">What is allowed to decide</p>
            <h2 className="display mt-5 text-[36px] sm:text-[48px]">
              The model suggests. <span className="accent-serif">The policy authorises.</span>
            </h2>
          </div>
        </Reveal>

        <div className="mt-12 grid gap-4 lg:grid-cols-12">
          <Reveal className="lg:col-span-7">
            <article className="glass h-full rounded-[1.6rem] p-7">
              <p className="label-micro">Frozen thresholds · policy {health.state === "ready" ? health.policy : "2.1"}</p>
              <p className="mt-3 max-w-lg text-[14.5px] leading-relaxed text-muted">
                The authorising code does not call a language model and cannot be talked into a friendlier answer. These
                constants are copied into every evidence bundle, so a verdict can be re-derived from the bundle alone.
              </p>
              <dl className="mt-6 divide-y divide-white/8" data-testid="threshold-table">
                {POLICY_THRESHOLDS.map((threshold) => (
                  <div key={threshold.key} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 py-3 sm:grid-cols-[13rem_4.5rem_1fr]">
                    <dt className="num text-[12.5px] text-ink">{threshold.key}</dt>
                    <dd className="num text-[12.5px] text-cyan">{threshold.value}</dd>
                    <dd className="col-span-2 text-[13px] text-muted sm:col-span-1">{threshold.note}</dd>
                  </div>
                ))}
              </dl>
            </article>
          </Reveal>

          <Reveal delay={80} className="lg:col-span-5">
            <article className="glass flex h-full flex-col rounded-[1.6rem] p-7">
              <p className="label-micro">Same split, two models</p>
              <p className="mt-3 text-[14px] leading-relaxed text-muted">
                Subject-wise holdout, 708 test epochs. Only FBCNet is served.
              </p>
              <div className="mt-6 space-y-5">
                <ModelBar name="FBCNet v1" note="served · 4,294 parameters" value={0.6102} tone="bg-cyan" />
                <ModelBar name="CSP + LDA" note="baseline · 6 spatial filters" value={0.5537} tone="bg-violet" />
              </div>
              <p className="mt-auto pt-6 text-[13px] leading-relaxed text-muted">
                Temperature {SAMPLE_CALIBRATION.temperature} lowers expected calibration error to{" "}
                {SAMPLE_CALIBRATION.expectedCalibrationError} without changing a single decision. The most confident
                quarter of test trials scores 71%, against a 61% base rate.
              </p>
            </article>
          </Reveal>

          <Reveal className="lg:col-span-5">
            <article className="glass h-full rounded-[1.6rem] p-7">
              <p className="label-micro">Confidence, on the held-out set</p>
              <ul className="mt-5 space-y-4">
                <Band name="Low" range="< 0.55" accuracy="59.7%" n="144" width="60%" />
                <Band name="Medium" range="0.55 – 0.65" accuracy="58.0%" n="276" width="58%" />
                <Band name="High" range="≥ 0.65" accuracy="64.6%" n="288" width="65%" />
              </ul>
              <p className="mt-5 text-[13px] leading-relaxed text-muted">
                The brief quotes the band’s measured accuracy, not the raw probability.
              </p>
            </article>
          </Reveal>

          <Reveal delay={80} className="lg:col-span-7">
            <article className="glass h-full rounded-[1.6rem] p-7">
              <p className="label-micro">Decision order · first match wins</p>
              <ol className="mt-5 grid gap-2 sm:grid-cols-2">
                {PRECEDENCE.map(([when, then], index) => (
                  <li key={when} className="flex items-start gap-3 rounded-2xl bg-white/[0.03] px-4 py-3">
                    <span className="num mt-0.5 text-[11px] text-faint">{String(index + 1).padStart(2, "0")}</span>
                    <span>
                      <span className="block text-[13.5px] text-ink">{then}</span>
                      <span className="block text-[12.5px] text-muted">{when}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="mt-5 text-[13px] leading-relaxed text-muted">
                A recheck is one diagnostic re-run, not a search for a friendlier answer. When the budget is spent, the
                only remaining escalation is a person.
              </p>
            </article>
          </Reveal>
        </div>
      </section>

      <section id="brief" className="mx-auto max-w-[1120px] px-5 pb-28">
        <Reveal>
          <div className="mb-10 max-w-xl">
            <p className="eyebrow">Not a mock</p>
            <h2 className="display mt-5 text-[36px] sm:text-[48px]">
              A brief the tool <span className="accent-serif">actually wrote.</span>
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-muted">
              Stored evidence for S001R03.edf — 64 channels, 30 event markers, 15 usable motor-imagery trials.
            </p>
          </div>
        </Reveal>
        <SampleBrief />
      </section>

      <section className="mx-auto max-w-[1120px] px-5 pb-24">
        <div className="mesh glass relative overflow-hidden rounded-[2rem] px-7 py-16 text-center sm:px-16 sm:py-20">
          <p className="eyebrow mx-auto">Ready when the recording is</p>
          <h2 className="display mx-auto mt-5 max-w-2xl text-[36px] sm:text-[52px]">
            Drop in an EEG file. <span className="accent-serif">Watch the stages land.</span>
          </h2>
          <a href="/app/" className="pill-primary mx-auto mt-8">
            Open the tool
            <span className="pill-icon" aria-hidden="true">
              <Arrow />
            </span>
          </a>
        </div>
      </section>

      <footer className="border-t border-white/8">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-4 px-5 py-8">
          <p className="max-w-md text-[13px] leading-relaxed text-muted">
            Agents provide evidence. The reviewer makes the final call, and it is stored separately from the policy
            verdict.
          </p>
          <span className="num text-[11px] text-faint">{health.state === "ready" ? `pipeline ${health.pipeline}` : "pipeline 0.2.0"}</span>
        </div>
      </footer>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <dd className="num text-[20px] text-ink">{value}</dd>
      <dt className="mt-1 text-[12px] text-muted">{label}</dt>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="label-micro">{label}</dt>
      <dd className="num mt-1 text-[13px] text-ink">{value}</dd>
    </div>
  );
}

function MiniBar({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-3">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-white/8">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${value * 100}%` }} />
      </span>
      <span className="num text-right text-[12px]">{value.toFixed(2)}</span>
    </div>
  );
}

function ModelBar({ name, note, value, tone }: { name: string; note: string; value: number; tone: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span>
          <span className="block text-[15px] font-medium">{name}</span>
          <span className="block text-[12px] text-muted">{note}</span>
        </span>
        <span className="num text-[18px]">{(value * 100).toFixed(1)}%</span>
      </div>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/8">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${(value * 100).toFixed(1)}%` }} />
      </span>
    </div>
  );
}

function Band({ name, range, accuracy, n, width }: { name: string; range: string; accuracy: string; n: string; width: string }) {
  return (
    <li>
      <div className="flex items-baseline justify-between text-[13px]">
        <span className="text-ink">
          {name} <span className="num text-faint">{range}</span>
        </span>
        <span className="num">
          {accuracy} <span className="text-faint">n={n}</span>
        </span>
      </div>
      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/8">
        <span className="block h-full rounded-full bg-cyan/80" style={{ width }} />
      </span>
    </li>
  );
}

function Arrow() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M3 11 L11 3 M5 3 H11 V9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function useBackendHealth(): NavHealth {
  const [state, setState] = useState<NavHealth>({ state: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then((value: Health) => setState({ state: "ready", pipeline: value.pipeline_version, policy: value.policy_version }))
      .catch(() => setState({ state: "unreachable" }));
    return () => controller.abort();
  }, []);
  return state;
}
