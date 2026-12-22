import type { CitizenOutcome, MyReportRow } from "@/lib/types/citizens-reports";

// Single source of truth for citizen-facing report/ticket status copy — the
// list page, detail page, and timeline all read from here instead of each
// re-deriving their own text, so a wording change never has to be repeated
// in three places. Moderation copy is deliberately kept word-for-word
// identical to the notification text in api/src/admin/moderation.service.ts
// (requirement: notification wording must match what the page shows).

export function officeLabel(office: "MEO" | "MDRRMO"): string {
  return office === "MEO" ? "Municipal Engineering Office" : "Municipal Disaster Risk Reduction and Management Office";
}

// The resolution outcome in citizen words (manuscript revision Phase 6, step
// 6b) — never the raw codes. Null for no outcome: an unresolved ticket, or a
// legacy Resolved one, which shows a neutral "Resolved" with no label.
export const REFERRED_OUTSIDE_NOTE =
  "The municipality's handling is complete. The agency may not have resolved the issue yet.";

export function outcomeCopy(outcome: CitizenOutcome | null): { label: string; note: string | null } | null {
  switch (outcome) {
    case "HANDLED_BY_MUNICIPALITY":
      return { label: "Handled by the municipality", note: null };
    case "REFERRED_OUTSIDE":
      return { label: "Referred to an outside agency", note: REFERRED_OUTSIDE_NOTE };
    default:
      return null;
  }
}

// The banner on a report that shares its ticket with other reports (step
// 6b). Only the count — never the other reports' references or reporters.
export function trackedTogetherCopy(otherReports: number): string {
  return `Now tracked together with ${otherReports} other report${otherReports === 1 ? "" : "s"}.`;
}

const STATUS_COPY: Record<string, { subtitle: string; update: string }> = {
  Reported: {
    subtitle: "Awaiting staff review",
    update: "Your report has been logged and is waiting for formal review.",
  },
  "Under Review": {
    subtitle: "Being reviewed by city staff",
    update: "City staff are currently reviewing your submitted report.",
  },
  "In Progress": {
    subtitle: "Work is currently ongoing",
    update: "Your report is being actively worked on by the assigned office.",
  },
  Resolved: {
    subtitle: "This report has been resolved",
    update: "Your report has been marked resolved by city staff.",
  },
  // Softer "not accepted" wording is deliberate and confined to this
  // explanatory prose — the canonical lifecycle status shown on status
  // badges/pills (StatusPill, timeline nodes) always remains "Rejected".
  Rejected: {
    subtitle: "This report was not accepted",
    update: "This report was reviewed and was not accepted for action.",
  },
};
const FALLBACK_STATUS_COPY = { subtitle: "", update: "" };

export function statusCopy(status: string): { subtitle: string; update: string } {
  return STATUS_COPY[status] ?? FALLBACK_STATUS_COPY;
}

// Mirrors moderation.service.ts's `report_quarantined` notification exactly.
export function quarantinedCopy(title: string): { title: string; message: string } {
  return {
    title: "Report under additional review",
    message: `"${title}" needs another look before it appears on the public map. This does not affect your ticket's progress.`,
  };
}

// Mirrors moderation.service.ts's `report_flagged_duplicate` notification exactly.
export function duplicateCopy(title: string): { title: string; message: string } {
  return {
    title: "Report matched an existing submission",
    message: `The photo on "${title}" matched a report already on file, so it won't be shown separately.`,
  };
}

// Mirrors the `report_merged` notification's "grouped with N other reports" phrasing.
export function mergedCopy(memberCount: number): string {
  const others = memberCount - 1;
  return `Your report was merged with an existing issue already reported by ${others} other resident${others === 1 ? "" : "s"}. It's now being tracked together as one ticket.`;
}

export function othersJoinedCopy(memberCount: number): string {
  const others = memberCount - 1;
  return `${others} other resident${others === 1 ? "" : "s"} ${others === 1 ? "has" : "have"} also reported this issue. It's being tracked together as one ticket.`;
}

// One-line summary for list-density cards — the single most relevant thing
// to tell a citizen about this report right now, in priority order:
// moderation outcome > merge direction > current ticket status.
export function latestUpdateLine(report: Pick<MyReportRow, "title" | "status" | "moderation_status" | "member_count" | "is_merged">): string {
  if (report.moderation_status === "quarantined") return quarantinedCopy(report.title).message;
  if (report.moderation_status === "duplicate") return duplicateCopy(report.title).message;
  if (report.is_merged) return mergedCopy(report.member_count);
  if (report.member_count > 1) return othersJoinedCopy(report.member_count);
  return statusCopy(report.status).update;
}

// How long between two moments (or from one until now), as the citizen reads it: "12 min", "5 hr",
// "3 days". With no end it runs to now, so it is only called while rendering a request.
export function formatSpan(startIso: string, endIso?: string): string {
  const minutes = Math.max(0, Math.floor(((endIso ? new Date(endIso).getTime() : Date.now()) - new Date(startIso).getTime()) / 60000));
  if (minutes < 1) return "Under 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}
