import { lazy, Suspense } from "react";
import { AGENT_ORDER, type AgentUpdate } from "@/lib/api";
import { NODE_TITLE, NODE_CAPTION } from "./pipeline/geometry";

const Instrument = lazy(() => import("./pipeline/Instrument"));

export function PipelinePanel({ updates, jobId, reducedMotion, finished, reveal, onDelivered }: { updates: AgentUpdate[]; jobId: string | null; reducedMotion: boolean; finished: boolean; reveal: boolean; onDelivered: () => void }) {
  return <section className="glass rounded-[1.4rem] p-5" aria-labelledby="pipeline-title">
    <h2 id="pipeline-title" className="text-lg font-semibold">Agent studio</h2>
    <p className="mt-1 text-sm text-muted">{jobId ? "Each workstation follows the latest update from the workflow." : "Upload a recording to start the agents."}</p>
    <div className="mt-4 overflow-hidden rounded-xl"><Suspense fallback={<div className="h-64 p-4">Loading sorting room…</div>}><Instrument key={jobId} updates={updates} reducedMotion={reducedMotion} finished={finished} onDelivered={onDelivered} /></Suspense></div>
    <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {AGENT_ORDER.map(agent => {
        const update = updates.filter(item => item.agent === agent).at(-1);
        return <li key={agent} className="overflow-hidden rounded-xl border border-white/15 bg-[#172937]" data-testid={`pipeline-node-${agent}`}>
          <div className="border-t border-white/10 p-3">
            <h3 className="font-semibold">{NODE_TITLE[agent]} Agent</h3>
            <span className="num text-xs text-cyan">{update?.status ?? "Waiting"}</span>
            <p className="mt-1 text-sm text-muted">{(reveal && update?.message) || NODE_CAPTION[agent]}</p>
            {reveal && update && <details className="mt-2 text-xs"><summary className="cursor-pointer">Stage details</summary><pre className="mt-2 overflow-auto">{JSON.stringify(update,null,2)}</pre></details>}
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
