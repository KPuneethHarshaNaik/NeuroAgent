import { useEffect, useMemo, useState } from "react";
import { SiteNav, type NavHealth } from "@/components/SiteNav";
import { AGENT_ORDER, getHealth, type AgentUpdate } from "@/lib/api";
import { EvidencePanel } from "@/tool/EvidencePanel";
import { PipelinePanel } from "@/tool/PipelinePanel";
import { ReviewBrief } from "@/tool/ReviewBrief";
import { SignalLens } from "@/tool/SignalLens";
import { UploadPanel } from "@/tool/UploadPanel";
import { statusToState } from "@/tool/pipeline/geometry";
import { useLiveJob } from "@/tool/useLiveJob";

export function Tool() {
  const job = useLiveJob();
  const [health, setHealth] = useState<NavHealth>({ state: "loading" });
  const [reducedMotion, setReducedMotion] = useState(false);
  const [resumedFrom, setResumedFrom] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal)
      .then((value) => setHealth({ state: "ready", pipeline: value.pipeline_version, policy: value.policy_version }))
      .catch(() => setHealth({ state: "unreachable" }));
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReducedMotion(query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  // /app/?job=<id> resumes a job that is already running or already finished.
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("job");
    if (!requested) return;
    setResumedFrom(requested);
    void job.resume(requested);
    // Only on mount: the resume is an entry condition, not a reaction to state changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const latest = useMemo(() => {
    const map: Partial<Record<string, AgentUpdate>> = {};
    for (const update of job.updates) map[update.agent] = update;
    return map;
  }, [job.updates]);

  const signalDone = useMemo(() => {
    // Only try to read the cleaned-signal trace once the signal stage has actually settled.
    // For built-in (in-process) jobs the signal stage never persists signal_cleaned_eeg.fif, so
    // the trace endpoint 404s by design — the lens stays in its "waiting" state, which is the
    // honest representation, rather than surfacing a 404 as if the request had failed.
    const update = latest.signal;
    if (!update) return false;
    const state = statusToState(update.status);
    if (state === "working") return false;
    return true;
  }, [latest]);

  const status = (() => {
    if (job.phase === "uploading") return "Uploading recording…";
    if (job.phase === "failed") return job.error ?? "Something went wrong.";
    if (job.phase === "finished") return `Job ${job.jobId?.slice(0, 8)}… finished: ${job.report?.status ?? "—"}.`;
    if (job.phase === "polling") return `Polling /live-jobs/${job.jobId?.slice(0, 8)}… every 450 ms (${job.updates.length} updates).`;
    return job.jobId ? `Attached to ${job.jobId.slice(0, 8)}…` : "";
  })();

  return (
    <div className="grain mesh min-h-screen">
      <SiteNav health={health} active="tool" />

      <main className="mx-auto max-w-[1280px] px-4 pt-28 pb-16 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="eyebrow">Review workspace</p>
            <div className="mt-4 flex flex-wrap items-baseline gap-3">
              <h1 className="display text-[34px] sm:text-[42px]">Recording review</h1>
              {resumedFrom ? (
                <span className="num text-[11px] text-muted" data-testid="resumed-job">
                  resumed · {resumedFrom.slice(0, 8)}
                </span>
              ) : null}
            </div>
          </div>
          <p className="num text-[11px] text-muted" role="status" data-testid="job-status">
            {status}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className="grid content-start gap-4">
            <UploadPanel busy={job.phase === "uploading"} status={job.phase === "idle" ? "" : status} onSubmit={(file) => void job.start(file)} />
            <EvidencePanel latest={latest} gates={job.report?.evidence?.gates ?? []} />
          </div>

          <div className="grid content-start gap-4">
            <PipelinePanel updates={job.updates} jobId={job.jobId} reducedMotion={reducedMotion} />
            <SignalLens jobId={job.jobId} signalDone={signalDone} quality={job.report?.quality ?? null} />
            <ReviewBrief jobId={job.jobId} report={job.report} />
          </div>
        </div>

        <footer className="mt-8 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-white/8 pt-5">
          <p className="max-w-2xl text-[12px] leading-relaxed text-muted">
            Agents provide evidence. The automated verdict and the reviewer's decision are stored separately — the policy
            verdict is never rewritten by a review.
          </p>
          <span className="num text-[11px] text-muted">
            {AGENT_ORDER.length} stages · {job.updates.length} updates seen
          </span>
        </footer>
      </main>
    </div>
  );
}
