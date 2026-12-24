import { CheckIcon, XIcon } from "lucide-react";
import { PROGRESS_STAGES, reportProgress, type StageState } from "@/lib/utils/report-progress";
import { TICKET_STATUS_STYLE } from "@/components/features/admin/shared/StatusPill";
import { cn } from "@/lib/utils";

const STATE_TEXT: Record<StageState, string> = {
  done: "completed",
  current: "current stage",
  skipped: "skipped",
  upcoming: "not reached yet",
  rejected: "rejected at this stage",
  inactive: "not reached, the ticket was rejected",
};

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// The four-stage ladder Reported → Under Review → In Progress → Resolved, with the date each stage
// was entered. States come from the same rules as the citizen tracker (report-progress.ts). A return
// to Under Review un-reaches the later stages (manuscript revision Phase 5, step 5c); a rejection
// marks the stage the ticket left from and fades the rest.
export function TicketStageTracker({
  status,
  createdAt,
  history,
}: {
  status: string;
  createdAt: string;
  history: { status: string; changed_at: string }[];
}) {
  const reachedAt: Record<string, string> = { Reported: createdAt };
  for (const h of history) {
    const index = PROGRESS_STAGES.indexOf(h.status as (typeof PROGRESS_STAGES)[number]);
    if (index >= 0) for (const later of PROGRESS_STAGES.slice(index + 1)) delete reachedAt[later];
    reachedAt[h.status] = h.changed_at;
  }
  const { stages } = reportProgress(status, Object.keys(reachedAt));
  const ink = (TICKET_STATUS_STYLE[status] ?? TICKET_STATUS_STYLE.Reported).ink;
  const rejectedInk = TICKET_STATUS_STYLE.Rejected.ink;

  return (
    <ol aria-label="Ticket status stages" className="grid grid-cols-4" data-testid="ticket-stage-tracker">
      {stages.map(({ label, state }, i) => {
        const reached = state === "done" || state === "current" || state === "rejected";
        const dead = state === "inactive" || stages[i - 1]?.state === "rejected";
        const date = state === "rejected" ? (reachedAt.Rejected ?? reachedAt[label]) : reached ? reachedAt[label] : undefined;
        return (
          <li aria-current={state === "current" || state === "rejected" ? "step" : undefined} className="relative flex min-w-0 flex-col items-center gap-1 text-center" key={label}>
            {i > 0 && (
              <span
                aria-hidden="true"
                className={cn("absolute top-3 right-1/2 w-full border-t-2", dead ? "border-dashed border-border" : reached ? "border-foreground/50" : "border-border")}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-card text-[11px] font-semibold tabular-nums",
                state === "done" && "border-foreground bg-foreground text-background",
                (state === "upcoming" || state === "skipped") && "border-border text-muted-foreground",
                state === "inactive" && "border-dashed border-border text-muted-foreground/50",
              )}
              style={
                state === "current"
                  ? { borderColor: ink, color: ink, boxShadow: `0 0 0 3px ${TICKET_STATUS_STYLE[status]?.tint ?? "transparent"}` }
                  : state === "rejected"
                    ? { background: rejectedInk, borderColor: rejectedInk, color: "#fff" }
                    : undefined
              }
            >
              {state === "done" ? <CheckIcon className="size-3.5" strokeWidth={3} /> : state === "rejected" ? <XIcon className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span
              className={cn(
                "text-xs leading-tight",
                state === "current" || state === "rejected" ? "font-semibold text-foreground" : state === "done" ? "font-medium text-foreground" : "text-muted-foreground",
                state === "inactive" && "text-muted-foreground/60",
              )}
              style={state === "rejected" ? { color: rejectedInk } : undefined}
            >
              {state === "rejected" ? "Rejected" : label}
              <span className="sr-only">
                {state === "rejected" ? ` from ${label}` : ""}, {STATE_TEXT[state]}
              </span>
            </span>
            <span className="text-[11px] leading-none text-muted-foreground tabular-nums">{date ? <time dateTime={date}>{shortDate(date)}</time> : " "}</span>
          </li>
        );
      })}
    </ol>
  );
}
