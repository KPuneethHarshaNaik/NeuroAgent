import { useCallback, useEffect, useMemo, useState } from "react";
import { SiteNav, type NavHealth } from "@/components/SiteNav";
import { AGENT_ORDER, getHealth, type AgentUpdate } from "@/lib/api";
import { EvidencePanel } from "@/tool/EvidencePanel";
import { PipelinePanel } from "@/tool/PipelinePanel";
import { ReviewBrief } from "@/tool/ReviewBrief";
import { UploadPanel } from "@/tool/UploadPanel";
import { useLiveJob } from "@/tool/useLiveJob";

export function Tool() {
  const job = useLiveJob();
  const [deliveredJob, setDeliveredJob] = useState<string | null>(null);
  const onDelivered = useCallback(() => setDeliveredJob(job.jobId), [job.jobId]);
  const finished = job.phase === "finished" && !!job.report;
  const report = finished && job.jobId && deliveredJob === job.jobId ? job.report : null;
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

  const status = (() => {
    if (job.phase === "uploading") return "Uploading recording…";
    if (job.phase === "failed") return job.error ?? "Something went wrong.";
    if (finished && !report) return "Delivering the packet to the Report Agent…";
    if (job.phase === "finished") return `Job ${job.jobId?.slice(0, 8)}… finished: ${job.report?.status ?? "—"}.`;
    if (job.phase === "polling") return "Analyzing recording…";
    return job.jobId ? `Attached to ${job.jobId.slice(0, 8)}…` : "";
  })();

  return (
    <div className="review-desk min-h-screen">
      <SiteNav health={health} active="tool" />

      <main className="mx-auto max-w-[1280px] px-4 pt-28 pb-16 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
          <div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-3xl font-semibold tracking-tight">EEG console</h1>
              {resumedFrom ? (
                <span className="num text-[11px] text-muted" data-testid="resumed-job">
                  resumed · {resumedFrom.slice(0, 8)}
                </span>
              ) : null}
            </div>
          </div>
          <p className="rounded-full bg-slate-800 px-4 py-2 text-sm text-slate-200" role="status" data-testid="job-status">
            {report?.decision?.replaceAll("_", " ").toLowerCase() || status || "Awaiting recording"}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
          <div className="grid content-start gap-4">
            <UploadPanel busy={job.phase === "uploading" || job.phase === "polling"} status={job.phase === "idle" ? "" : status} onSubmit={(file) => void job.start(file)} />
            {report && <EvidencePanel latest={latest} gates={report.evidence?.gates ?? []} />}
          </div>

          <div className="grid min-w-0 content-start gap-4">
            <PipelinePanel updates={job.updates} jobId={job.jobId} reducedMotion={reducedMotion} finished={finished} reveal={!!report} onDelivered={onDelivered} />
            {report && <ReviewBrief key={job.jobId} jobId={job.jobId} report={report} />}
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
