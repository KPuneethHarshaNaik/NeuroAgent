import { AGENT_LABEL, AGENT_ORDER, type AgentName } from "@/lib/api";
import { useInView } from "@/lib/useInView";

const STAGE_ROLE: Record<AgentName, string> = {
  validation: "Reads the file, the channels and the event markers. An invalid recording skips straight to the policy.",
  signal: "Band-passes 8–30 Hz, re-references, cuts epochs, and measures amplitude and flat channels.",
  prediction: "Runs FBCNet on each imagined-hand trial and reports how often the trials agree.",
  decision: "The only stage allowed to authorise. Frozen thresholds. No model in the loop.",
  report: "Writes the evidence bundle the reviewer reads, with the provenance it cannot change.",
};

export function StageSequence() {
  const { ref, inView } = useInView<HTMLOListElement>();

  return (
    <ol ref={ref} className="grid gap-3 md:grid-cols-5" data-in-view={inView ? "true" : "false"} data-testid="stage-sequence">
      {AGENT_ORDER.map((agent, index) => (
        <li
          key={agent}
          className="glass relative rounded-[1.4rem] p-5 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ transitionDelay: inView ? `${index * 80}ms` : "0ms", opacity: inView ? 1 : 0, transform: inView ? "translateY(0)" : "translateY(16px)" }}
        >
          <div className="flex items-center justify-between">
            <span className="num text-[11px] text-cyan">{String(index + 1).padStart(2, "0")}</span>
            {index < AGENT_ORDER.length - 1 ? <span className="hidden text-faint md:inline" aria-hidden="true">→</span> : null}
          </div>
          <p className="mt-6 text-[16px] font-medium tracking-tight">{AGENT_LABEL[agent]}</p>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{STAGE_ROLE[agent]}</p>
        </li>
      ))}
    </ol>
  );
}
