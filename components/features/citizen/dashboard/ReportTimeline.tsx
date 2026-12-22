import { CircleCheck, CircleX, Copy, Eye, Forward, Inbox, Layers, type LucideIcon, RotateCcw, Search, Send, ShieldAlert, Wrench } from "lucide-react";
import type { CitizenReferral, MyReportDetail, StatusHistoryStep } from "@/lib/types/citizens-reports";
import { formatSpan, trackedTogetherCopy } from "@/lib/utils/citizen-report-copy";
import { REPORT_STATUS_STYLE } from "@/components/features/citizen/dashboard/reportStatusStyle";

// Vertical, mobile-safe chronological timeline of citizen-safe events for a
// single report — replaces the old static, timestamp-less ProgressSteps
// stepper (duplicated across the list and detail pages) and the unused,
// fixed-4-step StatusTimeline component, neither of which could represent
// merge/moderation events. Deliberately only reads fields already present
// on MyReportDetail/StatusHistoryStep/CitizenReferral — no staff names
// (removed in manuscript revision Phase 6, step 6b), admin notes, routing
// or return reasons, raw flags, EXIF, or internal scoring ever reach this
// component.

// "acknowledged" is its own event kind, deliberately never merged into
// "status" — Focal's acknowledgment is a municipal-monitoring event, not a
// TicketStatus value, and must never render through the same code path as
// one (see api/src/db/schema.ts's acknowledgments docblock). Likewise
// "referred": a referral is routing history, never a status.
type TimelineEventKind = "submitted" | "acknowledged" | "merged" | "status" | "referred" | "quarantined" | "duplicate";

interface TimelineEvent {
  key: string;
  kind: TimelineEventKind;
  label: string;
  detail?: string;
  timestamp: string;
  // For "status" events: the status entered, which picks the icon and colour.
  status?: string;
  returned?: boolean;
}

const STATUS_LABEL: Record<string, string> = {
  Reported: "Report received",
  "Under Review": "Under review",
  "In Progress": "In progress",
  Resolved: "Resolved",
  Rejected: "Not accepted",
};

// A Resolved -> Under Review step (step 6b): generic, never the reason.
const RETURNED_LABEL = "Back under review";

// Each event gets an icon; status events take their status colour, so a rejection reads as an exit
// (red ✕), never as a green completion. Everything else is a neutral municipal or system event.
const NEUTRAL = { tint: "var(--color-muted)", ink: "var(--color-muted-foreground)" };
const STATUS_ICON: Record<string, LucideIcon> = {
  Reported: Inbox,
  "Under Review": Search,
  "In Progress": Wrench,
  Resolved: CircleCheck,
  Rejected: CircleX,
};
const KIND_ICON: Record<Exclude<TimelineEventKind, "status">, LucideIcon> = {
  submitted: Send,
  acknowledged: Eye,
  merged: Layers,
  referred: Forward,
  quarantined: ShieldAlert,
  duplicate: Copy,
};

function eventLook(event: TimelineEvent): { icon: LucideIcon; tint: string; ink: string } {
  if (event.kind === "status" && event.status) {
    const style = REPORT_STATUS_STYLE[event.status];
    // Reported is the neutral starting point, like the submission it follows.
    const tone = style && event.status !== "Reported" ? style : NEUTRAL;
    return { icon: event.returned ? RotateCcw : (STATUS_ICON[event.status] ?? Inbox), ...tone };
  }
  if (event.kind === "quarantined") return { icon: ShieldAlert, tint: "var(--color-warning-tint)", ink: "var(--color-warning-ink)" };
  return { icon: event.kind === "status" ? Inbox : KIND_ICON[event.kind], ...NEUTRAL };
}

const timestampFormat = new Intl.DateTimeFormat("en-PH", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

type TimelineReport = Pick<
  MyReportDetail,
  | "created_at"
  | "is_merged"
  | "merged_at"
  | "other_reports_count"
  | "moderation_status"
  | "moderated_at"
  | "ticket_created_at"
  | "acknowledged_at"
>;

export function buildReportTimeline(
  report: TimelineReport,
  history: StatusHistoryStep[],
  referrals: CitizenReferral[] = [],
): TimelineEvent[] {
  const events: TimelineEvent[] = [
    {
      key: "submitted",
      kind: "submitted",
      label: "Report submitted",
      detail: report.is_merged ? undefined : "Received and queued for review.",
      timestamp: report.created_at,
    },
  ];

  if (report.acknowledged_at) {
    events.push({
      key: "acknowledged",
      kind: "acknowledged",
      label: "Acknowledged by municipal monitoring",
      detail: "Your report has been seen and recorded. This does not mean technical review has started.",
      timestamp: report.acknowledged_at,
    });
  }

  if (report.is_merged) {
    events.push({
      key: "merged",
      kind: "merged",
      label: "Merged with an existing issue",
      detail: trackedTogetherCopy(report.other_reports_count),
      timestamp: report.merged_at ?? report.created_at,
    });
  }

  // status_history only gets a row once an admin advances the ticket past
  // its initial state — synthesize the starting "Reported" node from the
  // ticket's own creation time, same as the old StatusTimeline did. Skipped
  // for the original reporter, since it would land at the same instant as
  // "Report submitted" above and repeat the same information.
  if (report.is_merged) {
    events.push({
      key: "ticket-reported",
      kind: "status",
      label: STATUS_LABEL.Reported,
      timestamp: report.ticket_created_at,
      status: "Reported",
    });
  }

  history.forEach((step, index) => {
    events.push({
      key: `status-${index}`,
      kind: "status",
      label: step.returned ? RETURNED_LABEL : (STATUS_LABEL[step.status] ?? step.status),
      timestamp: step.changed_at,
      status: step.status,
      returned: step.returned,
    });
  });

  referrals.forEach((referral, index) => {
    events.push({
      key: `referred-${index}`,
      kind: "referred",
      label: `Referred to ${referral.agency}`,
      timestamp: referral.referred_at,
    });
  });

  if (report.moderation_status === "quarantined" && report.moderated_at) {
    events.push({
      key: "quarantined",
      kind: "quarantined",
      label: "Under additional review",
      detail: "Needs another look before it appears on the public map. This does not affect your ticket's progress.",
      timestamp: report.moderated_at,
    });
  } else if (report.moderation_status === "duplicate" && report.moderated_at) {
    events.push({
      key: "duplicate",
      kind: "duplicate",
      label: "Marked as duplicate",
      detail: "Matched a report already on file, so it won't be shown separately.",
      timestamp: report.moderated_at,
    });
  }

  return events.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}

function gapMinutes(from: TimelineEvent, to: TimelineEvent): number {
  return (new Date(to.timestamp).getTime() - new Date(from.timestamp).getTime()) / 60000;
}

export default function ReportTimeline({
  report,
  history,
  referrals,
}: {
  report: TimelineReport;
  history: StatusHistoryStep[];
  referrals: CitizenReferral[];
}) {
  const events = buildReportTimeline(report, history, referrals);

  return (
    <ol className="flex flex-col" aria-label="Report timeline">
      {events.map((event, i) => {
        const { icon: Icon, tint, ink } = eventLook(event);
        const last = i === events.length - 1;
        // How long after the step before this one it happened; nothing when they share a minute.
        const later = i > 0 && gapMinutes(events[i - 1], event) >= 1 ? formatSpan(events[i - 1].timestamp, event.timestamp) : null;
        return (
          <li key={event.key} className="relative flex gap-3" data-kind={event.kind}>
            {!last && <span aria-hidden="true" className="absolute top-8 bottom-0 left-[0.9375rem] w-px bg-border" />}
            <span aria-hidden="true" className="relative flex size-[1.875rem] shrink-0 items-center justify-center rounded-full" style={{ background: tint, color: ink }}>
              <Icon className="size-3.5" strokeWidth={2.25} />
            </span>
            <div className={`flex min-w-0 flex-1 flex-col gap-1 pt-1 sm:flex-row sm:justify-between sm:gap-4 ${last ? "" : "pb-5"}`}>
              <div className="min-w-0">
                <p className="text-sm leading-5 font-medium text-foreground">{event.label}</p>
                {event.detail && <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{event.detail}</p>}
              </div>
              <div className="shrink-0 text-xs leading-5 text-muted-foreground tabular-nums sm:text-right">
                <time dateTime={event.timestamp} className="block whitespace-nowrap">
                  {timestampFormat.format(new Date(event.timestamp))}
                </time>
                {later && <span className="block">{later} later</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
