/** Colour is a verdict, not decoration. One place decides which hue a result wears. */

export function verdictTone(decision: string | null | undefined): { text: string; wash: string; label: string } {
  switch (decision) {
    case "ACCEPT":
      return { text: "text-emerald", wash: "bg-emerald/15 text-emerald", label: "accepted" };
    case "ACCEPT_WITH_WARNING":
      return { text: "text-amber", wash: "bg-amber/15 text-amber", label: "accepted, with a warning" };
    case "RECHECK_QUALITY":
      return { text: "text-violet", wash: "bg-violet/15 text-violet", label: "recheck the signal" };
    case "RETURN_UNCERTAIN":
      return { text: "text-violet", wash: "bg-violet/15 text-violet", label: "uncertain" };
    case "REQUEST_HUMAN_REVIEW":
      return { text: "text-cyan", wash: "bg-cyan/15 text-cyan", label: "needs a person" };
    case "REJECT_INVALID_INPUT":
      return { text: "text-rose", wash: "bg-rose/15 text-rose", label: "rejected" };
    default:
      return { text: "text-ink", wash: "bg-white/8 text-muted", label: "no verdict" };
  }
}

/** Imagined left hand is the right hemisphere (amber); right hand is the left (cyan). */
export function handTone(label: string): string {
  if (label.includes("left")) return "bg-amber";
  if (label.includes("right")) return "bg-cyan";
  return "bg-white/70";
}
