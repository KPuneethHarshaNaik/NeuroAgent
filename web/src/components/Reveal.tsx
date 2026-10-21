import type { ReactNode } from "react";
import { useInView } from "@/lib/useInView";
import { cn } from "@/lib/utils";

/** One fade-up as the block enters the viewport. Delay is in milliseconds, for a stagger. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const { ref, inView } = useInView<HTMLDivElement>("0px 0px -6% 0px");
  return (
    <div ref={ref} className={cn("reveal", className)} data-in={inView ? "true" : "false"} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}
