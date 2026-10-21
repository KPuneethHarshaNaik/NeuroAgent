import { SAMPLE_CALIBRATION, SAMPLE_GATES, SAMPLE_JOB, SAMPLE_QUALITY, SAMPLE_SIGNAL, SAMPLE_VERDICT } from "@/landing/sample";
import { handTone, verdictTone } from "@/lib/tone";
import { useInView } from "@/lib/useInView";

const percent = (value: number | null) => (value == null ? "—" : `${Math.round(value * 100)}%`);

/**
 * A real brief, in the same language the tool uses. Every value is the evidence bundle stored for
 * this job — none of it is illustrative.
 */
export function SampleBrief() {
  const { ref, inView } = useInView<HTMLDivElement>();
  const tone = verdictTone(SAMPLE_VERDICT.decision);

  return (
    <div className="tray rounded-[1.75rem] p-1.5" ref={ref} data-testid="sample-brief">
      <div className="glass overflow-hidden rounded-[calc(1.75rem-0.375rem)]">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-white/8 px-6 py-5">
          <div>
            <p className="label-micro">Stored review brief</p>
            <p className="mt-1 text-[22px] font-medium tracking-tight">{SAMPLE_JOB.filename}</p>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            <Field label="job" value={`${SAMPLE_JOB.jobId.slice(0, 8)}…`} />
            <Field label="sha256" value={SAMPLE_JOB.inputHashShort} />
            <Field label="pipeline" value="0.2.0" />
          </dl>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="border-b border-white/8 px-6 py-7 lg:border-r lg:border-b-0">
            <p className="label-micro">Automated verdict</p>
            <p
              className={`mt-3 text-[28px] leading-none font-medium tracking-tight transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] sm:text-[34px] ${tone.text}`}
              style={{ opacity: inView ? 1 : 0, transform: inView ? "translateY(0)" : "translateY(8px)" }}
            >
              {SAMPLE_VERDICT.decision.replaceAll("_", " ")}
            </p>
            <p className="mt-4 max-w-md text-[13.5px] leading-relaxed text-muted">
              The trials did not agree, and the agreement gate is not blocking — so the verdict carries the disagreement
              instead of rounding it away.
            </p>

            <div className="mt-7 space-y-3.5">
              <Bar label="left hand" value={SAMPLE_VERDICT.probabilities.left_hand} />
              <Bar label="right hand" value={SAMPLE_VERDICT.probabilities.right_hand} />
            </div>

            <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-white/8 pt-6 sm:grid-cols-4">
              <Field label="trials" value={String(SAMPLE_VERDICT.trialCount)} />
              <Field label="agreement" value={percent(SAMPLE_VERDICT.agreement)} />
              <Field label="peak-to-peak" value={`${SAMPLE_QUALITY.peakToPeakUv.toFixed(1)} µV`} />
              <Field label="flat channels" value={String(SAMPLE_QUALITY.flatChannelCount)} />
              <Field label="sampling" value={`${SAMPLE_SIGNAL.samplingRateHz} Hz`} />
              <Field label="channels" value={String(SAMPLE_SIGNAL.eegChannelCount)} />
              <Field label="epochs" value={String(SAMPLE_SIGNAL.epochCount)} />
              <Field label="quality" value={SAMPLE_QUALITY.status} />
            </dl>

            <p className="mt-6 rounded-2xl border border-amber/25 bg-amber/8 px-4 py-3 text-[13px] leading-relaxed text-ink">
              {SAMPLE_VERDICT.warning}
            </p>
          </div>

          <div className="px-6 py-7">
            <p className="label-micro">The six gates</p>
            <ul className="mt-3">
              {SAMPLE_GATES.map((gate) => (
                <li key={gate.name} className="grid grid-cols-[3.2rem_minmax(0,1fr)] items-baseline gap-x-3 border-b border-white/6 py-2.5 last:border-0">
                  <span className={`num text-[11px] ${gate.passed ? "text-emerald" : "text-rose"}`}>{gate.passed ? "pass" : "fail"}</span>
                  <span>
                    <span className="num block text-[12px] text-ink">{gate.name}</span>
                    <span className="block text-[12.5px] leading-relaxed text-muted">
                      {gate.observed} — {gate.requirement}
                      {gate.blocking ? "" : " · non-blocking"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>

            <p className="label-micro mt-7">What the probability is worth</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4">
              <Field label="temperature" value={SAMPLE_CALIBRATION.temperature.toFixed(4)} />
              <Field label="band" value={SAMPLE_CALIBRATION.band} />
              <Field label="band accuracy" value={percent(SAMPLE_CALIBRATION.bandObservedAccuracy)} />
              <Field label="band n" value={String(SAMPLE_CALIBRATION.bandSampleSize)} />
            </dl>
            <p className="mt-4 text-[13px] leading-relaxed text-muted">
              A 0.54 probability lands in the low band, where {SAMPLE_CALIBRATION.bandSampleSize} held-out trials scored{" "}
              {percent(SAMPLE_CALIBRATION.bandObservedAccuracy)}. That number — not the 0.54 — is what a reviewer weighs.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  const { ref, inView } = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className="grid grid-cols-[5.5rem_1fr_3.6rem] items-center gap-3">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-white/6">
        <span
          className={`block h-full rounded-full ${handTone(label)} transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]`}
          style={{ width: inView ? `${(value * 100).toFixed(1)}%` : "0%" }}
        />
      </span>
      <span className="num text-right text-[12px] text-ink">{value.toFixed(2)}</span>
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
