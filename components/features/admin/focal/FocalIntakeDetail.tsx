"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Tabs as TabsPrimitive } from "radix-ui";
import {
  ArrowLeftRightIcon,
  Building2Icon,
  CheckIcon,
  CircleDashedIcon,
  CirclePlusIcon,
  ClipboardCheckIcon,
  GaugeIcon,
  InfoIcon,
  LockIcon,
  MapPinIcon,
  TicketIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { FlagBadge } from "@/components/features/admin/flagged/FlagBadge";
import { flagLabel } from "@/components/features/admin/flagged/flagText";
import { StatusPill, TICKET_STATUS_STYLE } from "@/components/features/admin/shared/StatusPill";
import { ActivityTimeline, type ActivityTimelineEntry } from "@/components/features/admin/shared/ActivityTimeline";
import type { FocalIntakeDetail as FocalIntakeDetailData } from "@/lib/types/admin-focal-intake";
import type { RelatedTicketCandidates } from "@/lib/types/admin-related-tickets";
import type { CorrectionAvailability } from "@/lib/types/admin-ticket-corrections";
import { SEVERITY_SCREENING_LABEL } from "@/lib/utils/ui/severity-screening";
import { focalNextStep } from "@/lib/utils/focal-next-step";
import { distanceMeters } from "@/lib/utils/distance";
import { cn } from "@/lib/utils";
import { RelatedTicketsPanel } from "@/components/features/admin/tickets/RelatedTicketsPanel";
import { TicketCorrectionActions } from "@/components/features/admin/tickets/corrections/TicketCorrectionActions";
import { ReassignDialog } from "@/components/features/admin/tickets/routing/ReassignDialog";
import { ReferDialog } from "@/components/features/admin/tickets/routing/ReferDialog";
import { AcknowledgeDialog } from "./dialogs/AcknowledgeDialog";
import { SCREENING_ADVISORY, SeverityScreeningDrawer, SeverityScreeningSummary } from "./SeverityScreeningCard";
import { flagMeaning } from "./FocalFlagDrawer";
import { IntakeStatePill } from "./intakeUi";

const TicketLocationMapLoader = dynamic(() => import("@/components/features/admin/tickets/TicketLocationMapLoader"), { ssr: false });

// Every intake action is history only: the old general screening action
// (replaced by severity screening in manuscript revision Phase 3, step 3f)
// and Forward / Escalate (replaced by Reassign / Refer in Phase 5, step 5a).
const ACTION_MARK: Record<string, { label: string; description: string; icon: LucideIcon }> = {
  screened: { label: "Screening", description: "Initial screening completed", icon: ClipboardCheckIcon },
  forwarded: { label: "Routing", description: "Forwarded to another office", icon: ArrowLeftRightIcon },
  escalated: { label: "Routing", description: "Escalated for priority attention", icon: ArrowLeftRightIcon },
};

const TABS = [
  { value: "review", label: "Report & Location" },
  { value: "routing", label: "Grouping & Routing" },
  { value: "activity", label: "Activity" },
] as const;
type Tab = (typeof TABS)[number]["value"];
const isTab = (v: string | null): v is Tab => TABS.some((t) => t.value === v);

type DialogKey = "reassign" | "refer" | null;
type StepState = "done" | "pending" | "unavailable";

const PRIORITY_ADVISORY = "Administrative queue recommendation. Final action is determined through Operational Assessment.";

// One header fact, as on Ticket Detail: an icon, a screen-reader label and the value.
function MetaItem({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      {label && <span className="sr-only">{label}:</span>}
      <span className="min-w-0 wrap-break-word">{children}</span>
    </span>
  );
}

const STEP_MARK: Record<StepState, { icon: LucideIcon; text: string; className: string }> = {
  done: { icon: CheckIcon, text: "Done", className: "border-transparent bg-status-resolved-tint text-status-resolved-ink" },
  pending: { icon: CircleDashedIcon, text: "Pending", className: "border-transparent bg-info-tint text-info-ink" },
  unavailable: { icon: LockIcon, text: "Not available", className: "border-border bg-muted text-muted-foreground" },
};

// One of the two intake checks. Unnumbered and equal width: either can be done first.
function Progress({ title, state, detail }: { title: string; state: StepState; detail: string }) {
  const mark = STEP_MARK[state];
  const Icon = mark.icon;
  return (
    <li className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border px-3 py-2">
      <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border", mark.className)}>
        <Icon className="size-3.5" strokeWidth={2.25} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-2 text-[13px] font-medium">
          {title}
          <span className={cn("text-xs font-medium", state === "pending" ? "text-info-ink" : "text-muted-foreground")}>{mark.text}</span>
        </p>
        <p className="truncate text-xs text-muted-foreground" title={detail}>{detail}</p>
      </div>
    </li>
  );
}

function Block({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("min-w-0 space-y-2.5 px-4 py-3.5", className)}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[13px]/5 font-medium wrap-break-word">{children}</dd>
    </div>
  );
}

// Central Monitoring / Focal Personnel intake detail, a separate concept from the MEO/MDRRMO
// operational Ticket Detail (api/src/admin/focal-intake.service.ts), laid out like it. Everything
// comes from the FocalIntakeDetail prop, refreshed with router.refresh() after a mutation, never
// optimistic state. Acknowledgment and severity screening stay independent (either can be done
// first); grouping and routing are optional actions, not stages. No status, Work Order or
// Operational Assessment controls.
export function FocalIntakeDetail({ report, related, correction }: {
  report: FocalIntakeDetailData;
  related: RelatedTicketCandidates | null;
  correction: CorrectionAvailability | null;
}) {
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const [tab, setTab] = useState<Tab>(isTab(requested) ? requested : "review");
  const [openDialog, setOpenDialog] = useState<DialogKey>(null);
  const [screeningOpen, setScreeningOpen] = useState(false);

  const screening = report.severityScreening;
  const step = focalNextStep(report);
  const routingBlocked = report.routing.blockedReason !== null;
  const canScreen = screening.blockedReason === null;
  // The API refuses acknowledgment only on a merged-away ticket; on a closed ticket it stays allowed.
  const canAcknowledge = !report.acknowledgedAt && step.kind !== "merged";
  // The map shows the ticket's current location; the citizen's pin is listed when a staff
  // correction moved the ticket away from it (manuscript revision Phase 3, step 3e).
  const pinDistance = Math.round(distanceMeters({ lat: report.lat, lng: report.lng }, { lat: report.ticketLat, lng: report.ticketLng }));
  const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

  function selectTab(next: Tab) {
    setTab(next);
    const params = new URLSearchParams(window.location.search);
    if (next === "review") params.delete("tab");
    else params.set("tab", next);
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }

  const closedNote = `Ticket ${report.ticketStatus.toLowerCase()}`;
  const ackState: StepState = report.acknowledgedAt ? "done" : canAcknowledge ? "pending" : "unavailable";
  const ackDetail = report.acknowledgedAt
    ? `${report.acknowledgedByName ?? "Central Monitoring"} · ${when(report.acknowledgedAt)}`
    : step.kind === "merged" ? "Read-only history" : step.kind === "closed" ? `Optional · ${closedNote}` : "Confirms Central Monitoring has the report";
  const screenState: StepState = screening.status !== "NOT_REVIEWED" ? "done" : canScreen ? "pending" : "unavailable";
  const screenDetail = screening.status !== "NOT_REVIEWED"
    ? SEVERITY_SCREENING_LABEL[screening.status]
    : step.kind === "merged" ? "Read-only history" : step.kind === "closed" ? closedNote : "Advisory review of the citizen's severity";

  // The recommended action (lib/utils/focal-next-step.ts) is the filled button, last in the row;
  // any other action still allowed sits before it as an outline button.
  const screenLabel = screening.status === "NOT_REVIEWED" ? "Screen severity" : "Update screening";
  const screenButton = (primary: boolean) => (
    <Button className="max-md:min-h-10" key="screen" onClick={() => setScreeningOpen(true)} size="sm" variant={primary ? "default" : "outline"}>{screenLabel}</Button>
  );
  const ackButton = (primary: boolean) => <AcknowledgeDialog key="ack" report={report} secondary={!primary} />;
  const actions: ReactNode[] =
    step.kind === "todo"
      ? step.label === "Screen"
        ? [screenButton(true)]
        : [...(canScreen ? [screenButton(false)] : []), ackButton(true)]
      : [...(canScreen ? [screenButton(false)] : []), ...(canAcknowledge ? [ackButton(false)] : [])];

  const activity: ActivityTimelineEntry[] = [
    { key: "submitted", label: "Submitted", icon: CirclePlusIcon, timestamp: report.submittedAt, description: "Report submitted", actor: null },
    ...(report.acknowledgedAt
      ? [{ key: "ack", label: "Acknowledgment", icon: CheckIcon, ink: TICKET_STATUS_STYLE.Resolved.ink, timestamp: report.acknowledgedAt, description: "Acknowledged by municipal monitoring", actor: report.acknowledgedByName }]
      : []),
    ...(screening.status !== "NOT_REVIEWED" && screening.screenedAt
      ? [{ key: "screening", label: "Severity screening", icon: ClipboardCheckIcon, timestamp: screening.screenedAt, description: `${SEVERITY_SCREENING_LABEL[screening.status]}${screening.remarks ? ` — "${screening.remarks}"` : ""}`, actor: screening.screenedByName }]
      : []),
    ...report.activity.map((entry, i) => {
      const mark = ACTION_MARK[entry.actionType] ?? { label: "Intake", description: entry.actionType, icon: ClipboardCheckIcon };
      return { key: `${entry.actionType}-${i}`, label: mark.label, icon: mark.icon, timestamp: entry.createdAt, description: `${mark.description}${entry.remarks ? ` — "${entry.remarks}"` : ""}`, actor: entry.actorName };
    }),
  ];

  const header = (
    <header className="min-w-0 rounded-xl border border-border bg-card">
      <div className="flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-start md:justify-between md:gap-6">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            <h1 className="text-xl/7 font-semibold tracking-tight wrap-break-word">
              {report.reportReference} · {report.category}
            </h1>
            <span className="inline-flex"><span className="sr-only">Intake state:</span><IntakeStatePill state={report.intakeState} /></span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <MetaItem icon={MapPinIcon} label="Barangay">{report.barangayName}</MetaItem>
            <MetaItem icon={Building2Icon} label="Routed office">{report.routedOffice}</MetaItem>
            <MetaItem icon={TicketIcon} label="Ticket">
              <span className="inline-flex items-center gap-1.5">{report.linkedTicketReference}<span className="sr-only">, ticket status</span><StatusPill status={report.ticketStatus} /></span>
            </MetaItem>
            {/* A numeric queue recommendation, never a band (Decision-Support Design p. 75). */}
            <MetaItem icon={GaugeIcon} label="">
              <span className="inline-flex items-center gap-1.5" data-testid="header-priority">
                <span className="text-muted-foreground">Operational Priority</span>
                <span className="font-semibold tabular-nums">
                  {report.operationalPriority === null ? "—" : report.operationalPriority}
                  {report.operationalPriority !== null && <span className="text-xs font-normal text-muted-foreground">/100</span>}
                </span>
                <Hint label={<span className="block max-w-60">{PRIORITY_ADVISORY}</span>}>
                  <button aria-label={`About Operational Priority: ${PRIORITY_ADVISORY}`} className="inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-8" type="button">
                    <InfoIcon aria-hidden="true" className="size-3.5" />
                  </button>
                </Hint>
              </span>
            </MetaItem>
          </div>
          {report.submittedCategory !== report.category && (
            <p className="text-xs text-muted-foreground" data-testid="citizen-category">Citizen-reported category: {report.submittedCategory}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-start gap-2 md:justify-end">
          {correction && <TicketCorrectionActions afterMove="refresh" availability={correction} menu />}
          {actions}
        </div>
      </div>
      <div className="border-t border-border px-4 py-2.5">
        <ol aria-label="Intake progress" className="mx-auto grid max-w-3xl gap-2 sm:grid-cols-2">
          <Progress detail={ackDetail} state={ackState} title="Acknowledgment" />
          <Progress detail={screenDetail} state={screenState} title="Severity screening" />
        </ol>
      </div>
    </header>
  );

  const reportAndLocation = (
    <section aria-label="Report and location" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="grid min-w-0 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col divide-y divide-border">
          <Block title="Citizen report">
            <p className="text-sm wrap-break-word">{report.description || <span className="text-muted-foreground">No description provided.</span>}</p>
            <dl className="grid grid-cols-2 gap-x-5 gap-y-3 pt-1 sm:grid-cols-3">
              <Fact label="Citizen severity">{report.citizenSeverity}</Fact>
              <Fact label="Reports on ticket"><span className="tabular-nums">{report.memberCount}</span></Fact>
              <Fact label="Submitted"><time className="tabular-nums" dateTime={report.submittedAt}>{when(report.submittedAt)}</time></Fact>
            </dl>
          </Block>
          <Block title="Integrity flags">
            {report.flags.length === 0 ? <p className="text-[13px]/5 font-medium">None</p> : (
              <ul className="flex flex-col gap-1.5">
                {report.flags.map((flag) => (
                  <li className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-2.5" key={flag}>
                    <FlagBadge flag={flag} label={flagLabel(flag)} size="compact" />
                    <span className="text-[13px] text-muted-foreground">{flagMeaning(flag)}</span>
                  </li>
                ))}
              </ul>
            )}
            {/* No gallery: the Focal intake API returns no photos or photo metadata. */}
            <p className="text-xs text-muted-foreground">Photo evidence and its metadata are not part of the Focal intake view.</p>
          </Block>
          <Block
            action={canScreen && <Button className="h-7 px-2 text-xs max-md:min-h-10" onClick={() => setScreeningOpen(true)} size="sm" variant="outline">{screenLabel}</Button>}
            className="flex-1"
            title="Severity screening"
          >
            <SeverityScreeningSummary report={report} />
            {!canScreen && screening.blockedReason && <p className="text-xs text-muted-foreground">{screening.blockedReason}</p>}
            <p className="text-xs text-muted-foreground">{SCREENING_ADVISORY}</p>
          </Block>
        </div>
        <div className="flex min-w-0 flex-col gap-3 border-t border-border px-4 py-3.5 lg:border-t-0 lg:border-l">
          <h3 className="text-xs font-medium text-muted-foreground">Location</h3>
          {/* isolate keeps Leaflet's pane z-indexes below dialogs. On desktop the map grows to the
              report column's height; below lg it keeps its own height. */}
          <div className="isolate h-64 overflow-hidden rounded-lg border border-border sm:h-72 lg:h-auto lg:min-h-64 lg:flex-1">
            <TicketLocationMapLoader barangayGeoJson={null} lat={report.ticketLat} lng={report.ticketLng} />
          </div>
          <dl className="grid grid-cols-2 gap-x-5 gap-y-3" data-testid="ticket-location">
            <Fact label="Barangay">{report.barangayName}</Fact>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">{pinDistance >= 1 ? "Ticket location" : "Coordinates"}</dt>
              <dd className="mt-0.5 font-mono text-xs/5 whitespace-nowrap tabular-nums">{report.ticketLat.toFixed(5)}, {report.ticketLng.toFixed(5)}</dd>
            </div>
          </dl>
          {pinDistance >= 1 && (
            <p className="text-xs text-muted-foreground" data-testid="citizen-pin">
              Citizen pin: {report.lat.toFixed(5)}, {report.lng.toFixed(5)} · {pinDistance} m from the ticket location
            </p>
          )}
        </div>
      </div>
    </section>
  );

  const routing = (
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <RelatedTicketsPanel layout="table" linkTo="focal-intake" related={related} />
      {/* Reassign and Refer replaced Forward and Escalate (manuscript revision Phase 5, step 5a);
          open to Focal only while the ticket is Reported with no active Work Order. */}
      <section aria-labelledby="ticket-routing-heading" className="min-w-0 rounded-xl border border-border bg-card">
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-border px-4 py-1.5">
          <h2 className="text-sm font-medium" id="ticket-routing-heading">Routing</h2>
          <span className="text-xs text-muted-foreground">Currently with <span className="font-medium text-foreground">{report.routedOffice}</span></span>
        </header>
        <div className="space-y-3 px-4 py-3">
          <p className="flex items-start gap-2 text-[13px] text-muted-foreground" data-testid={routingBlocked ? "routing-blocked" : undefined}>
            {routingBlocked && <LockIcon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />}
            {report.routing.blockedReason ?? "Reassign to the other municipal office, or refer to an external agency."}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button className="max-md:min-h-10" disabled={routingBlocked} onClick={() => setOpenDialog("reassign")} size="sm" variant="outline">Reassign</Button>
            <Button className="max-md:min-h-10" disabled={routingBlocked} onClick={() => setOpenDialog("refer")} size="sm" variant="outline">Refer</Button>
          </div>
        </div>
      </section>
    </div>
  );

  const activityPanel = (
    <section aria-label="Intake activity" className="min-w-0 max-w-4xl rounded-xl border border-border bg-card">
      <header className="flex min-h-11 items-center border-b border-border px-4 py-1.5">
        <h2 className="text-sm font-medium">Intake activity</h2>
      </header>
      <ActivityTimeline entries={activity} />
    </section>
  );

  const content: Record<Tab, ReactNode> = { review: reportAndLocation, routing, activity: activityPanel };

  return (
    <TabsPrimitive.Root className="flex min-w-0 flex-col gap-4" onValueChange={(v) => selectTab(v as Tab)} value={tab}>
      {header}
      {/* Sticks under the global header, like Ticket Detail's section bar. */}
      <TabsPrimitive.List aria-label="Report sections" className="sticky top-(--app-header-height) z-20 -mx-4 flex gap-6 overflow-x-auto border-b border-border bg-background px-4 [scrollbar-width:none] md:-mx-6 md:px-6">
        {TABS.map((t) => (
          <TabsPrimitive.Trigger
            className="group inline-flex min-h-10 shrink-0 items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-[inset_0_-2px_0_var(--brand)]"
            key={t.value}
            value={t.value}
          >
            {t.label}
            {t.value === "activity" && (
              <span className="inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-muted px-[5px] font-mono text-[10px] text-muted-foreground tabular-nums group-data-[state=active]:bg-foreground group-data-[state=active]:text-background">{activity.length}</span>
            )}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      {TABS.map((t) => (
        <TabsPrimitive.Content className="min-w-0 outline-none data-[state=inactive]:hidden" forceMount key={t.value} value={t.value}>
          {content[t.value]}
        </TabsPrimitive.Content>
      ))}

      {canScreen && (
        <SeverityScreeningDrawer key={`${screening.status}-${screening.screenedAt}`} onOpenChange={setScreeningOpen} open={screeningOpen} report={report} />
      )}
      {!routingBlocked && (
        <>
          <ReassignDialog
            actionPath={`/api/admin/intake/${report.reportId}`}
            afterMove="refresh"
            currentOffice={report.routedOffice}
            key={`reassign-${report.routedOffice}`}
            onOpenChange={(o) => setOpenDialog(o ? "reassign" : null)}
            open={openDialog === "reassign"}
            ticketId={report.ticketId}
          />
          <ReferDialog
            actionPath={`/api/admin/intake/${report.reportId}`}
            onOpenChange={(o) => setOpenDialog(o ? "refer" : null)}
            open={openDialog === "refer"}
            ticketId={report.ticketId}
          />
        </>
      )}
    </TabsPrimitive.Root>
  );
}
