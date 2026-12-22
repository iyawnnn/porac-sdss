import { Check, X } from "lucide-react";
import { reportProgress, type ProgressStage, type StageState } from "@/lib/utils/report-progress";
import { REPORT_STATUS_FALLBACK, REPORT_STATUS_STYLE } from "@/components/features/citizen/dashboard/reportStatusStyle";
import { cn } from "@/lib/utils";

const STATE_TEXT: Record<StageState, string> = {
  done: "completed",
  current: "current stage",
  skipped: "skipped",
  upcoming: "not reached yet",
  rejected: "not accepted here, the report left the workflow",
  inactive: "not reached, the report was not accepted",
};

// One line on what each stage means to the citizen, shown under its name when there is room.
const STAGE_MEANING: Record<ProgressStage, string> = {
  Reported: "Report received",
  "Under Review": "Being checked",
  "In Progress": "Work underway",
  Resolved: "Issue fixed",
};

const REJECTED = "var(--color-status-rejected-dot)";
const REJECTED_INK = "var(--color-status-rejected-ink)";

// Progress across the four workflow stages, as a list of ordered steps. Every state is also spelled out
// for screen readers.
//
// sm (My Reports cards): order-tracking nodes. Checks for stages passed, a ring in the status colour
// for the current one, a dashed ring for a stage staff moved past, muted rings ahead. A rejection stays
// on the same four-step track: a red ✕ where the report left it, with the stages after it faded and
// their connector dashed.
//
// lg (report page): a numbered stepper on a connected rail. Stages passed are filled with a check, the
// current one is ringed in the status colour, and each shows what it means and the date it was entered.
// A rejection puts a solid red ✕ on the stage it left from and dashes the rest.
export function ProgressTracker({
  status,
  reached,
  dates,
  size = "sm",
}: {
  status: string;
  reached: string[];
  // Detail page: when each stage was entered, shown under its label.
  dates?: Partial<Record<ProgressStage, string>>;
  size?: "sm" | "lg";
}) {
  const { stages } = reportProgress(status, reached);
  const color = (REPORT_STATUS_STYLE[status] ?? REPORT_STATUS_FALLBACK).dot;

  if (size === "lg") {
    const style = REPORT_STATUS_STYLE[status] ?? REPORT_STATUS_FALLBACK;
    // The red belongs to a rejection's exit alone, so the stages passed before it stay neutral.
    const trail = status === "Rejected" ? "var(--color-foreground)" : style.ink;
    return (
      <ol aria-label="Report progress" className="@container flex">
        {stages.map(({ label, state }, i) => {
          const prev = stages[i - 1]?.state;
          const reachedHere = state === "done" || state === "current" || state === "rejected";
          const dead = state === "inactive" || prev === "rejected";
          return (
            <li key={label} className="relative flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
              {i > 0 && (
                <span
                  aria-hidden="true"
                  className={cn("absolute top-[1.125rem] right-1/2 h-0 w-full -translate-y-1/2 border-t-2", dead ? "border-dashed border-border" : !reachedHere && "border-border")}
                  style={reachedHere && !dead ? { borderColor: trail } : undefined}
                />
              )}
              <span
                aria-hidden="true"
                className={cn(
                  "relative z-10 flex size-9 items-center justify-center rounded-full border-2 bg-card text-sm font-semibold tabular-nums",
                  state === "upcoming" && "border-border text-muted-foreground",
                  state === "skipped" && "border-dashed border-muted-foreground/50 text-muted-foreground",
                  state === "inactive" && "border-dashed border-border text-muted-foreground/50",
                )}
                style={
                  state === "done"
                    ? { background: trail, borderColor: trail, color: "var(--color-background)" }
                    : state === "current"
                      ? { borderColor: style.ink, color: style.ink, boxShadow: `0 0 0 4px ${style.tint}` }
                      : state === "rejected"
                        ? { background: REJECTED_INK, borderColor: REJECTED_INK, color: "#fff" }
                        : undefined
                }
              >
                {state === "done" ? <Check className="size-4" strokeWidth={3} /> : state === "rejected" ? <X className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className="flex flex-col items-center gap-0.5 leading-tight">
                <span
                  className={cn(
                    "text-xs font-semibold @[28rem]:text-sm",
                    state === "done" || state === "current" || state === "rejected" ? "text-foreground" : "text-muted-foreground",
                    state === "inactive" && "text-muted-foreground/60",
                  )}
                >
                  {label}
                  <span className="sr-only">, {STATE_TEXT[state]}</span>
                </span>
                <span aria-hidden="true" className="hidden text-xs text-muted-foreground @[28rem]:block">
                  {state === "rejected" ? "Not accepted" : state === "skipped" ? "Skipped" : STAGE_MEANING[label]}
                </span>
                {dates?.[label] && reachedHere && <span className="text-xs font-medium text-foreground/80 tabular-nums">{dates[label]}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    );
  }

  return (
    <ol aria-label="Report progress" className="flex">
      {stages.map(({ label, state }, i) => {
        const prev = stages[i - 1]?.state;
        const connectorDone = state === "done" || state === "current" || state === "rejected";
        const connectorDead = state === "inactive" || prev === "rejected";
        return (
          <li key={label} className="relative flex flex-1 flex-col items-center gap-1.5 text-center">
            {i > 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-2.5 right-1/2 h-0 w-full -translate-y-1/2 border-t",
                  connectorDead ? "border-dashed border-border" : connectorDone ? "border-foreground/40" : "border-border",
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-10 flex size-5 items-center justify-center rounded-full bg-card",
                state === "done" && "bg-foreground text-background",
                state === "current" && "border-2",
                state === "skipped" && "border border-dashed border-muted-foreground/60",
                state === "upcoming" && "border border-border",
                state === "inactive" && "border border-dashed border-muted-foreground/40",
                state === "rejected" && "text-white",
              )}
              style={state === "current" ? { borderColor: color } : state === "rejected" ? { background: REJECTED } : undefined}
            >
              {state === "done" && <Check className="size-3" strokeWidth={3} />}
              {state === "current" && <span className="size-2 rounded-full" style={{ background: color }} />}
              {state === "rejected" && <X className="size-3" strokeWidth={3} />}
            </span>
            <span
              className={cn(
                "px-0.5 text-[11px] leading-tight",
                state === "current" || state === "rejected" ? "font-medium text-foreground" : state === "inactive" ? "text-muted-foreground/60" : "text-muted-foreground",
              )}
            >
              {label}
              <span className="sr-only">, {STATE_TEXT[state]}</span>
            </span>
            {state === "rejected" && (
              <span aria-hidden="true" className="-mt-1 text-[11px] leading-tight font-medium" style={{ color: "var(--color-status-rejected-ink)" }}>
                Not accepted
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
