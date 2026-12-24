"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ActivityIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  ClipboardCheckIcon,
  ClipboardList,
  DownloadIcon,
  FileTextIcon,
  GitMergeIcon,
  KeyRoundIcon,
  LogInIcon,
  PanelRightOpenIcon,
  RotateCcwIcon,
  ShieldAlertIcon,
  SlidersHorizontalIcon,
  TicketIcon,
  UserCheckIcon,
  UserCogIcon,
  UserPlusIcon,
  UserXIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import type { AdminAuditActionType, AdminAuditTargetType, PaginatedAdminAudit } from "@/lib/types/admin-audit";
import { AUDIT_ACTION_LABELS as ACTION_LABELS } from "@/lib/types/admin-audit";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Hint } from "@/components/ui/tooltip";
import { AdminErrorCard } from "../shared/AdminErrorCard";
import { EmptyState } from "../shared/EmptyState";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";

const TARGET_LABELS: Record<AdminAuditTargetType, string> = {
  export: "Export",
  admin: "Admin",
  ticket: "Ticket",
  report: "Report",
  work_order: "Work order",
};
const PAGE_LIMITS = [10, 25, 50, 100] as const;

type AuditEvent = PaginatedAdminAudit["events"][number];

interface QueryState {
  actionType: string;
  targetType: string;
  actorAdminId: string;
  targetId: string;
  from: string;
  to: string;
  page: number;
  limit: number;
}

function initialQueryState(query: Record<string, string | undefined>): QueryState {
  const limit = (PAGE_LIMITS as readonly number[]).includes(Number(query.limit)) ? Number(query.limit) : 25;
  return {
    actionType: query.actionType ?? "",
    targetType: query.targetType ?? "",
    actorAdminId: query.actorAdminId ?? "",
    targetId: query.targetId ?? "",
    from: query.from ?? "",
    to: query.to ?? "",
    page: Math.max(1, Number(query.page) || 1),
    limit,
  };
}

function buildParams(state: QueryState): URLSearchParams {
  const params = new URLSearchParams();
  params.set("page", String(state.page));
  params.set("limit", String(state.limit));
  if (state.actionType) params.set("actionType", state.actionType);
  if (state.targetType) params.set("targetType", state.targetType);
  if (state.actorAdminId) params.set("actorAdminId", state.actorAdminId);
  if (state.targetType && state.targetId) params.set("targetId", state.targetId);
  if (state.from) params.set("from", state.from);
  if (state.to) params.set("to", state.to);
  return params;
}

function getPageNumbers(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const keep = new Set([1, total, current - 1, current, current + 1].filter((p) => p >= 1 && p <= total));
  const sorted = [...keep].sort((a, b) => a - b);
  const result: (number | "ellipsis")[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (prev && p - prev > 1) result.push("ellipsis");
    result.push(p);
    prev = p;
  }
  return result;
}

// Audit times are always read in Manila time, whatever the viewer's device says.
const TZ = "Asia/Manila";
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const DAY_LABEL = new Intl.DateTimeFormat("en-PH", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" });
const TIME_FORMAT = new Intl.DateTimeFormat("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const FULL_TIME = new Intl.DateTimeFormat("en-PH", { timeZone: TZ, dateStyle: "long", timeStyle: "medium" });

function dayHeading(key: string, sample: Date): string {
  const today = DAY_KEY.format(new Date());
  const yesterday = DAY_KEY.format(new Date(Date.now() - 86_400_000));
  const full = DAY_LABEL.format(sample);
  return key === today ? `Today · ${full}` : key === yesterday ? `Yesterday · ${full}` : full;
}

// The server already returns newest first; grouping keeps that order.
function groupByDay(events: AuditEvent[]) {
  const groups: { key: string; events: AuditEvent[] }[] = [];
  for (const event of events) {
    const key = DAY_KEY.format(new Date(event.created_at));
    const last = groups.at(-1);
    if (last?.key === key) last.events.push(event);
    else groups.push({ key, events: [event] });
  }
  return groups;
}

function actionLabel(action: string) {
  return ACTION_LABELS[action as AdminAuditActionType] ?? "Not recorded";
}

// Icon and tone come only from the recorded action. Red is kept for the few
// actions that block or reverse something; everything else stays neutral.
function actionStyle(action: string): { icon: LucideIcon; danger?: boolean } {
  switch (action) {
    case "admin_login": return { icon: LogInIcon };
    case "admin_login_failed": return { icon: ShieldAlertIcon, danger: true };
    case "admin_created": return { icon: UserPlusIcon };
    case "admin_role_updated": return { icon: UserCogIcon };
    case "admin_password_changed":
    case "admin_password_reset": return { icon: KeyRoundIcon };
    case "admin_deactivated": return { icon: UserXIcon, danger: true };
    case "admin_reactivated": return { icon: UserCheckIcon };
    case "report_exported": return { icon: DownloadIcon };
    case "ticket_rejected": return { icon: TicketIcon, danger: true };
    case "ticket_merged": return { icon: GitMergeIcon };
    case "work_order_cancelled": return { icon: WrenchIcon, danger: true };
    case "operational_assessment_created":
    case "operational_assessment_updated": return { icon: ClipboardCheckIcon };
  }
  if (action.startsWith("ticket_")) return { icon: TicketIcon };
  if (action.startsWith("work_order_")) return { icon: WrenchIcon };
  if (action.startsWith("report_")) return { icon: FileTextIcon };
  return { icon: ActivityIcon };
}

function ActionLabel({ action }: { action: string }) {
  const { icon: Icon, danger } = actionStyle(action);
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", danger ? "text-danger-ink" : "text-foreground")}>
      <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", !danger && "text-muted-foreground")} strokeWidth={1.75} />
      <span className="truncate">{actionLabel(action)}</span>
    </span>
  );
}

// The API's actor label, in the wording used across the MIS screens.
function roleLabel(event: AuditEvent): string | null {
  const label = event.actor.display_label === "System Administrator/MIS" ? "System Administrator" : event.actor.display_label;
  return label === event.actor.name ? null : label;
}

// A failed sign-in names the account that was tried, not a verified person.
const isFailedSignIn = (event: AuditEvent) => event.action === "admin_login_failed";

// The record an action touched, shown beside it. Left out when it adds
// nothing: the staff member's own account, or an export (its filters are in the drawer).
function activityReference(event: AuditEvent): string | null {
  if (event.target_type === "export") return null;
  if (event.target_type === "admin" && event.target_id === event.actor.id) return null;
  return event.target_label;
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return `${parts[0]?.[0] ?? ""}${parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : ""}`.toUpperCase() || "?";
}

// Plain words for the coded values staff read most; every other code (export
// kinds, flags, categories) is shown as recorded.
const VALUE_LABELS: Record<string, string> = {
  true: "Yes",
  false: "No",
  PERSONNEL: "Personnel",
  SYSTEM_ADMIN: "System Administrator",
  MUNICIPAL_ACTION_COMPLETED: "Municipal action completed",
  EXTERNAL_REFERRAL: "External referral",
};

function detailEntries(details: AuditEvent["details"]): string[] {
  const show = (value: string | number | boolean | null | undefined) => value == null ? "Not recorded" : (VALUE_LABELS[String(value)] ?? String(value));
  const entries: string[] = [];
  const used = new Set<string>();
  for (const [from, to, label] of [["from", "to", ""], ["from_accountType", "to_accountType", "Account type"], ["from_office", "to_office", "Office"], ["from_isFocal", "to_isFocal", "Focal"], ["from_active", "to_active", "Active"], ["oldValue", "newValue", "Category"], ["oldStatus", "newStatus", "Screening"]]) {
    if (from in details || to in details) {
      entries.push((label ? label + ": " : "") + (label && details[from] === details[to] ? show(details[to]) : show(details[from]) + " → " + show(details[to])));
      used.add(from); used.add(to);
    }
  }
  const labels: Record<string, string> = { kind: "Export kind", top: "Top N", rowCount: "Rows", status: "Status", category: "Category", barangayId: "Barangay ID", categoryReview: "Category review", overdue: "Overdue", flag: "Flag", dateFrom: "From", dateTo: "To", searchApplied: "Search applied", assigneeFiltered: "Assignee filter applied", selectionCount: "Selected rows", sessionsEnded: "Sessions ended", office: "Office", accountType: "Account type", isFocal: "Focal", officeChanged: "Office changed", outcome: "Outcome", previousOutcome: "Previous outcome", action: "Decision", assignedOffice: "Assigned office", hasDueDate: "Has due date", moved_reports_count: "Reports moved" };
  for (const [key, value] of Object.entries(details)) if (!used.has(key) && key in labels) entries.push(labels[key] + ": " + show(value));
  return entries;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-[13px] wrap-anywhere">{children}</dd>
    </div>
  );
}

// Read-only: everything the API returned for one event, nothing editable.
function EventDetails({ event, entries }: { event: AuditEvent; entries: string[] }) {
  const role = roleLabel(event);
  return (
    <Sheet>
      <Hint label="View details">
        <SheetTrigger asChild>
          <Button aria-label={`View details: ${actionLabel(event.action)}, ${FULL_TIME.format(new Date(event.created_at))}`}
            className="h-7 gap-1.5 bg-card px-2 text-xs font-normal text-muted-foreground hover:text-foreground max-md:size-9 max-md:px-0 xl:px-2.5" size="sm" variant="outline">
            <PanelRightOpenIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
            <span className="hidden xl:inline">View details</span>
          </Button>
        </SheetTrigger>
      </Hint>
      <SheetContent className="gap-0 overflow-y-auto bg-card data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="gap-1.5 border-b border-border px-5 py-4 pr-12">
          <SheetTitle className="text-base font-semibold"><ActionLabel action={event.action} /></SheetTitle>
          <SheetDescription className="text-xs tabular-nums">{FULL_TIME.format(new Date(event.created_at))} (Manila time)</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col divide-y divide-border px-5 [&>section]:py-4">
          <section>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              {isFailedSignIn(event)
                ? <Fact label="Account">{event.actor.name}<span className="block text-xs text-muted-foreground">Sign-in was attempted for this account. The person who tried is not verified.</span></Fact>
                : <Fact label={event.action === "admin_login" ? "Account" : "Performed by"}>{event.actor.name}{role && <span className="block text-xs text-muted-foreground">{role}</span>}</Fact>}
              <Fact label="Target">{event.target_label}<span className="block text-xs text-muted-foreground">{event.target_type === "unknown" ? "Type not recorded" : TARGET_LABELS[event.target_type]} · ID {event.target_id}</span></Fact>
              <Fact label="Event type"><code className="font-mono text-xs">{event.action}</code></Fact>
              <Fact label="Event ID"><span className="font-mono text-xs tabular-nums">#{event.id}</span></Fact>
            </dl>
          </section>
          {entries.length > 0 && <section aria-labelledby={`audit-${event.id}-details`}>
            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase" id={`audit-${event.id}-details`}>Recorded details</h3>
            <ul className="mt-2 flex flex-col gap-1.5 text-[13px] wrap-anywhere">
              {entries.map((entry) => <li key={entry}>{entry}</li>)}
            </ul>
          </section>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FeedRow({ event }: { event: AuditEvent }) {
  const failed = isFailedSignIn(event);
  const role = roleLabel(event);
  const reference = activityReference(event);
  const entries = detailEntries(event.details);
  return (
    <li className="flex items-center gap-3 px-4 py-1.5 transition-colors hover:bg-muted/40 motion-reduce:transition-none">
      <Avatar className="size-8 shrink-0">
        <AvatarFallback className={cn("text-[11px] font-semibold", failed ? "bg-danger-tint text-danger-ink" : "bg-[var(--brand-subtle)] text-primary")}>
          {initials(event.actor.name)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-baseline gap-1.5 text-[13px]">
          <span className="truncate font-medium">{event.actor.name}</span>
          {(failed || role) && <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{failed ? "Unverified sign-in attempt" : role}</span>}
        </p>
        <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px]">
          <ActionLabel action={event.action} />
          {reference && <span className="min-w-0 truncate text-muted-foreground tabular-nums" title={reference}><span aria-hidden="true">· </span>{reference}</span>}
        </p>
        {failed && <p className="text-xs text-muted-foreground sm:hidden">Unverified sign-in attempt</p>}
      </div>
      <time className="shrink-0 text-xs text-muted-foreground tabular-nums" dateTime={event.created_at}>{TIME_FORMAT.format(new Date(event.created_at))}</time>
      <EventDetails entries={entries} event={event} />
    </li>
  );
}

function StaffIdentity({ event }: { event: AuditEvent }) {
  const failed = isFailedSignIn(event);
  const role = roleLabel(event);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar className="size-7 shrink-0">
        <AvatarFallback className={cn("text-[10px] font-semibold", failed ? "bg-danger-tint text-danger-ink" : "bg-[var(--brand-subtle)] text-primary")}>
          {initials(event.actor.name)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="truncate text-[13px] font-medium" title={event.actor.name}>{event.actor.name}</p>
        {(failed || role) && <p className="truncate text-xs text-muted-foreground">{failed ? "Unverified sign-in attempt" : role}</p>}
      </div>
    </div>
  );
}

function EventTableRow({ event }: { event: AuditEvent }) {
  const reference = activityReference(event);
  const entries = detailEntries(event.details);
  return (
    <TableRow className="h-12 hover:bg-muted/40">
      <TableCell className="py-1.5"><StaffIdentity event={event} /></TableCell>
      <TableCell className="py-1.5">
        <p className="flex min-w-0 items-center gap-x-1.5 text-[13px]">
          <ActionLabel action={event.action} />
          {reference && <span className="min-w-0 truncate text-muted-foreground tabular-nums" title={reference}><span aria-hidden="true">· </span>{reference}</span>}
        </p>
      </TableCell>
      <TableCell className="py-1.5 text-center text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
        <time dateTime={event.created_at}>{TIME_FORMAT.format(new Date(event.created_at))}</time>
      </TableCell>
      <TableCell className="py-1.5 text-center">
        <EventDetails entries={entries} event={event} />
      </TableCell>
    </TableRow>
  );
}

// A searchable dropdown for long option lists (31 actions, every staff member).
function SearchableSelect({ label, value, allLabel, searchPlaceholder, options, onChange, className }: {
  label: string; value: string; allLabel: string; searchPlaceholder: string;
  options: { value: string; label: string }[]; onChange: (value: string) => void; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button aria-expanded={open} aria-label={label}
          className={cn("h-8 justify-start gap-2 bg-card px-2.5 text-[13px] font-normal max-md:h-10", selected && "border-[var(--brand-border)] bg-[var(--brand-subtle)] text-primary", className)}
          role="combobox" type="button" variant="outline">
          <span className={cn("min-w-0 flex-1 truncate text-left", !selected && "text-muted-foreground")}>{selected?.label ?? allLabel}</span>
          <ChevronsUpDownIcon aria-hidden="true" className="size-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-0">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList className="max-h-[min(18rem,45vh)]">
            <CommandEmpty>No matches.</CommandEmpty>
            <CommandGroup>
              <CommandItem onSelect={() => choose("")} value={`__all ${allLabel}`}>
                <CheckIcon aria-hidden="true" className={cn("size-4", value ? "opacity-0" : "opacity-100")} />
                {allLabel}
              </CommandItem>
              {options.map((option) => (
                <CommandItem key={option.value} onSelect={() => choose(option.value)} value={option.label}>
                  <CheckIcon aria-hidden="true" className={cn("size-4", option.value === value ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1 leading-snug">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

const ACTION_OPTIONS = Object.entries(ACTION_LABELS).map(([value, label]) => ({ value, label }));
const NO_FILTERS = { actionType: "", targetType: "", actorAdminId: "", targetId: "", from: "", to: "" };
const DATE_INPUT = "h-8 w-full bg-card px-2 text-[13px] max-md:h-10";

export function ActivityLogWorkspace({
  initialData,
  initialQuery,
  actors,
}: {
  actors: { id: number; name: string }[];
  initialData: PaginatedAdminAudit;
  initialQuery: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [query, setQuery] = useState<QueryState>(() => initialQueryState(initialQuery));
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refetchNonce, setRefetchNonce] = useState(0);
  const skipFetchRef = useRef(true);

  useEffect(() => {
    if (skipFetchRef.current) {
      skipFetchRef.current = false;
      return;
    }
    const params = buildParams(query);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/admin/activity-log?${params.toString()}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.message || `Request failed (${res.status})`);
        return body;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load activity log.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, pathname, router, refetchNonce]);

  function updateFilter(patch: Partial<QueryState>) {
    setQuery((q) => ({ ...q, ...patch, page: 1 }));
  }

  function resetFilters() {
    setQuery((q) => ({ ...q, ...NO_FILTERS, page: 1 }));
  }

  function retry() {
    setRefetchNonce((n) => n + 1);
  }

  const actorOptions = actors.map((actor) => ({ value: String(actor.id), label: `${actor.name} (#${actor.id})` }));
  // Target type and its ID count as one filter, as do the two ends of the date range.
  const activeFilterCount = Number(Boolean(query.actionType)) + Number(Boolean(query.actorAdminId)) + Number(Boolean(query.targetType)) + Number(Boolean(query.from || query.to));
  const hasActiveFilters = activeFilterCount > 0;

  const from = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const to = Math.min(data.total, data.page * data.limit);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <h1 className="text-xl font-semibold tracking-tight">Activity Log</h1>

      <section aria-label="Audit events" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <Popover>
            <PopoverTrigger asChild>
              <Button className="h-8 gap-1.5 bg-card px-2.5 text-[13px] max-md:h-10" size="sm" variant="outline">
                <SlidersHorizontalIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                Filters
                {activeFilterCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand-subtle)] px-1 font-mono text-[10px] font-semibold text-primary">{activeFilterCount}</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-3">
              <FilterField label="Action">
                <SearchableSelect allLabel="All actions" className="w-full" label="Action type" onChange={(v) => updateFilter({ actionType: v })} options={ACTION_OPTIONS} searchPlaceholder="Search actions" value={query.actionType} />
              </FilterField>
              <FilterField label="Staff">
                <SearchableSelect allLabel="All staff" className="w-full" label="Actor" onChange={(v) => updateFilter({ actorAdminId: v })} options={actorOptions} searchPlaceholder="Search staff" value={query.actorAdminId} />
              </FilterField>
              <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
                <FilterField label="Target type">
                  <Select onValueChange={(v) => updateFilter({ targetType: v === "all" ? "" : v, targetId: "" })} value={query.targetType || "all"}>
                    <SelectTrigger aria-label="Target type" className="w-full bg-card max-md:data-[size=sm]:h-10" size="sm"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectGroup>
                      <SelectItem value="all">All targets</SelectItem>
                      {Object.entries(TARGET_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectGroup></SelectContent>
                  </Select>
                </FilterField>
                <FilterField label="Target ID">
                  <Input aria-label="Target id" className="h-8 bg-card text-[13px] max-md:h-10" disabled={!query.targetType} min={1} onChange={(e) => updateFilter({ targetId: e.target.value })}
                    placeholder={query.targetType ? "Any" : "—"} step={1} title={query.targetType ? undefined : "Choose a target type first"} type="number" value={query.targetId} />
                </FilterField>
              </div>
              <FilterField label="Date range">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5">
                  <Input aria-label="From date" className={DATE_INPUT} max={query.to || undefined} onChange={(e) => updateFilter({ from: e.target.value })} type="date" value={query.from} />
                  <span aria-hidden="true" className="text-xs text-muted-foreground">to</span>
                  <Input aria-label="To date" className={DATE_INPUT} min={query.from || undefined} onChange={(e) => updateFilter({ to: e.target.value })} type="date" value={query.to} />
                </div>
              </FilterField>
            </PopoverContent>
          </Popover>
          {activeFilterCount > 0 && (
            <Button className="h-10 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground md:h-8" onClick={resetFilters} size="sm" variant="ghost">
              <RotateCcwIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              Reset filters
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground">
            <span className="font-mono text-foreground tabular-nums">{data.total.toLocaleString("en-PH")}</span> {data.total === 1 ? "event" : "events"}
          </span>
        </div>

        <div aria-busy={loading}>
          {error ? (
            <div className="p-4"><AdminErrorCard message={error} onRetry={retry} title="Couldn't load the activity log" /></div>
          ) : loading ? (
            <div>
              <div className="h-8 border-b border-border bg-muted/50" />
              {Array.from({ length: 8 }).map((_, row) => (
                <div className="flex min-h-12 items-center gap-3 border-b border-border/60 px-4 last:border-0" key={row}>
                  <Skeleton className="size-8 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-1.5"><Skeleton className="h-3.5 w-40" /><Skeleton className="h-3.5 w-56 max-w-full" /></div>
                  <Skeleton className="h-3 w-14" />
                </div>
              ))}
            </div>
          ) : data.events.length === 0 ? (
            <EmptyState
              description={hasActiveFilters ? "No events match the current filters." : "Administrative actions will appear here as they happen."}
              icon={ClipboardList}
              title="No activity recorded"
            />
          ) : (
            <>
              <Table className="hidden table-fixed lg:table [&_td]:px-3 [&_th]:h-9 [&_th]:px-3 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4" data-testid="activity-feed">
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={`${TABLE_HEAD_CLASS} w-[32%]`}>Staff / Account</TableHead>
                    <TableHead className={`${TABLE_HEAD_CLASS} w-[40%]`}>Action</TableHead>
                    <TableHead className={`${TABLE_HEAD_CLASS} w-[12%] min-w-24 text-center`}>Time</TableHead>
                    <TableHead className={`${TABLE_HEAD_CLASS} w-[16%] text-center`}>Details</TableHead>
                  </TableRow>
                </TableHeader>
                {groupByDay(data.events).map((group) => (
                  <TableBody aria-label={DAY_LABEL.format(new Date(group.events[0].created_at))} key={group.key}>
                    <TableRow className="hover:bg-transparent">
                      <TableCell className="bg-muted/30 py-1.5 text-xs font-medium text-muted-foreground" colSpan={4}>
                        {dayHeading(group.key, new Date(group.events[0].created_at))}
                      </TableCell>
                    </TableRow>
                    {group.events.map((event) => <EventTableRow event={event} key={event.id} />)}
                  </TableBody>
                ))}
              </Table>

              <div className="divide-y divide-border lg:hidden">
                {groupByDay(data.events).map((group) => (
                  <section aria-label={DAY_LABEL.format(new Date(group.events[0].created_at))} key={group.key}>
                    <h2 className="border-b border-border bg-muted/50 px-4 py-1.5 text-xs font-medium text-muted-foreground">
                      {dayHeading(group.key, new Date(group.events[0].created_at))}
                    </h2>
                    <ol className="divide-y divide-border/60">
                      {group.events.map((event) => <FeedRow event={event} key={event.id} />)}
                    </ol>
                  </section>
                ))}
              </div>
            </>
          )}
        </div>

        {!error && data.events.length > 0 && (
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border bg-muted/50 px-4 py-2">
            <span aria-live="polite" className="text-xs text-muted-foreground">
              Showing <span className="font-mono text-foreground tabular-nums">{from}–{to}</span> of <span className="font-mono text-foreground tabular-nums">{data.total.toLocaleString("en-PH")}</span> events
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button aria-label="Rows per page" className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-card px-2 text-xs transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:h-10" type="button">
                    {query.limit} / page
                    <ChevronDownIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-32">
                  <DropdownMenuRadioGroup onValueChange={(v) => setQuery((q) => ({ ...q, limit: Number(v), page: 1 }))} value={String(query.limit)}>
                    {PAGE_LIMITS.map((n) => (
                      <DropdownMenuRadioItem key={n} value={String(n)}>{n} / page</DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <nav aria-label="Activity log pages" className="flex items-center gap-0.5">
                <PagerButton disabled={data.page <= 1} label="Previous page" onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}>
                  <ChevronLeftIcon aria-hidden="true" className="size-4" strokeWidth={1.75} />
                </PagerButton>
                {getPageNumbers(data.page, Math.max(1, data.totalPages)).map((entry, index) =>
                  entry === "ellipsis" ? (
                    <span aria-hidden="true" className="flex size-7 items-center justify-center text-xs text-muted-foreground" key={`ellipsis-${index}`}>&hellip;</span>
                  ) : (
                    <button
                      aria-current={entry === data.page ? "page" : undefined}
                      className={cn(
                        "flex size-7 items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:size-9",
                        entry === data.page ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                      key={entry}
                      onClick={() => setQuery((q) => ({ ...q, page: entry }))}
                      type="button"
                    >
                      {entry}
                    </button>
                  ),
                )}
                <PagerButton disabled={data.page >= data.totalPages} label="Next page" onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}>
                  <ChevronRightIcon aria-hidden="true" className="size-4" strokeWidth={1.75} />
                </PagerButton>
              </nav>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function PagerButton({ disabled, label, onClick, children }: { disabled: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Hint label={label}>
      <button
        aria-label={label}
        className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-muted/70 disabled:pointer-events-none disabled:opacity-40 max-md:size-9"
        disabled={disabled}
        onClick={onClick}
        type="button"
      >
        {children}
      </button>
    </Hint>
  );
}
