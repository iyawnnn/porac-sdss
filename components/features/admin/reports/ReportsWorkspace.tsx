"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircleIcon,
  CalendarIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  DownloadIcon,
  FileTextIcon,
  InfoIcon,
  ListOrderedIcon,
  RotateCcwIcon,
  TicketIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import type { AdminDirectoryRow } from "@/lib/types/admin-directory";
import { ALL_TICKET_CATEGORIES, TICKET_CATEGORIES, TICKET_STATUSES } from "@/lib/types/admin-ticket-constants";
import { WORK_ORDER_STATUSES, type WorkOrderStatus } from "@/lib/types/admin-work-orders";
import { fetchExport } from "@/lib/utils/download-export";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OperationalSummary } from "./OperationalSummary";
import { ReportingInsights } from "./ReportingInsights";

const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

type ExportKind = "tickets" | "work-orders" | "submitted-reports" | "operational-assessments" | "priority-incidents";

interface ExportConfig {
  status: string; // ticket status, or work-order status for work-orders
  category: string; // "all" or a category
  assignedAdminId: string; // "all" or an id (work orders only)
  dateFrom: string;
  dateTo: string;
  top: string; // priority incidents only
}

// Each export filters on its own date: created (Tickets, Work Orders), submitted, or assessed. All
// four ranges are inclusive Manila calendar days.
const EXPORTS: {
  kind: ExportKind;
  label: string;
  description: string;
  icon: LucideIcon;
  dateLabel?: string;
}[] = [
  { kind: "tickets", label: "Tickets", description: "Configure which tickets to include in the CSV.", icon: TicketIcon, dateLabel: "Created" },
  { kind: "work-orders", label: "Work Orders", description: "Configure which work orders to include in the CSV.", icon: WrenchIcon, dateLabel: "Created" },
  {
    kind: "submitted-reports",
    label: "Submitted Reports",
    description: "Report references and evidence signals. Citizen identity and content are excluded.",
    icon: FileTextIcon,
    dateLabel: "Submitted",
  },
  {
    kind: "operational-assessments",
    label: "Operational Assessments",
    description: "Assessed tickets with their assessment details and Work Order counts.",
    icon: ClipboardCheckIcon,
    dateLabel: "Assessed",
  },
  {
    kind: "priority-incidents",
    label: "Priority Incidents",
    description: "Active tickets ranked by Operational Priority, oldest first on ties.",
    icon: ListOrderedIcon,
  },
];

const KINDS = EXPORTS.map((e) => e.kind);
const MANILA_DAYS: ExportKind[] = ["submitted-reports", "operational-assessments"];

function emptyConfig(kind: ExportKind): ExportConfig {
  return { status: "all", category: "all", assignedAdminId: "all", dateFrom: "", dateTo: "", top: kind === "priority-incidents" ? "20" : "" };
}

function initialConfigs(query: Record<string, string | undefined>): Record<ExportKind, ExportConfig> {
  const configs = Object.fromEntries(KINDS.map((k) => [k, emptyConfig(k)])) as Record<ExportKind, ExportConfig>;
  // Older shared links carried one date range for the Ticket and Work Order exports.
  for (const kind of ["tickets", "work-orders"] as const) {
    configs[kind].dateFrom = query.dateFrom ?? "";
    configs[kind].dateTo = query.dateTo ?? "";
  }
  if (query.status === "active" || (TICKET_STATUSES as string[]).includes(query.status ?? "")) configs.tickets.status = query.status!;
  if ((ALL_TICKET_CATEGORIES as readonly string[]).includes(query.category ?? "")) configs.tickets.category = query.category!;
  if ((WORK_ORDER_STATUSES as string[]).includes(query.workOrderStatus ?? "")) configs["work-orders"].status = query.workOrderStatus!;
  if (query.assignedAdminId) configs["work-orders"].assignedAdminId = query.assignedAdminId;
  return configs;
}

function exportHref(kind: ExportKind, c: ExportConfig, office: string): string {
  const params = new URLSearchParams();
  if (kind === "priority-incidents") {
    params.set("top", c.top);
  } else {
    // The API clamps office to the session's own office; sending it keeps the link explicit.
    if (kind === "tickets" || kind === "work-orders") params.set("office", office);
    if (kind === "work-orders") {
      if (c.status !== "all") params.set("status", c.status);
      if (c.assignedAdminId !== "all") params.set("assignedAdminId", c.assignedAdminId);
    } else {
      // Always sent: the ticket list parser treats a missing status as "active", so leaving it
      // out for "All statuses" used to export active tickets only.
      params.set("status", c.status);
      if (c.category !== "all") params.set("category", c.category);
    }
    if (MANILA_DAYS.includes(kind)) {
      if (c.dateFrom) params.set("dateFrom", c.dateFrom);
      if (c.dateTo) params.set("dateTo", c.dateTo);
    } else {
      // These two compare created_at with exact instants, and a bare date is midnight UTC, which
      // dropped the whole "to" day. Send the chosen Manila days' first and last instants instead.
      if (c.dateFrom) params.set("dateFrom", `${c.dateFrom}T00:00:00+08:00`);
      if (c.dateTo) params.set("dateTo", `${c.dateTo}T23:59:59.999+08:00`);
    }
  }
  return `/api/admin/reports/${kind}.csv?${params}`;
}

function isDefault(kind: ExportKind, c: ExportConfig): boolean {
  const empty = emptyConfig(kind);
  return (Object.keys(empty) as (keyof ExportConfig)[]).every((key) => c[key] === empty[key]);
}

// Data rows in a CSV: newlines outside quotes, minus the header. Doubled quotes toggle twice.
function countCsvRows(text: string): number {
  let lines = 0;
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "\n" && !quoted) lines++;
  }
  if (text.length > 0 && !text.endsWith("\n")) lines++;
  return Math.max(0, lines - 1);
}

const SHORT_DATE = new Intl.DateTimeFormat("en-PH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
function formatDay(value: string): string {
  return SHORT_DATE.format(new Date(`${value}T00:00:00Z`));
}
function rangeLabel(from: string, to: string): string {
  if (from && to) return `${formatDay(from)} – ${formatDay(to)}`;
  if (from) return `From ${formatDay(from)}`;
  if (to) return `Until ${formatDay(to)}`;
  return "All time";
}

const FIELD_LABEL = "text-xs font-medium text-foreground";
const TRIGGER = "h-8 w-full min-w-0 data-[size=default]:h-8 max-md:h-10 max-md:data-[size=default]:h-10";

export function ReportsWorkspace({
  office,
  adminName,
  municipalityName,
  initialQuery,
}: {
  office: string;
  adminName: string;
  municipalityName: string;
  initialQuery: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const [kind, setKind] = useState<ExportKind>(() =>
    KINDS.includes(initialQuery.type as ExportKind) ? (initialQuery.type as ExportKind) : "tickets",
  );
  const [configs, setConfigs] = useState(() => initialConfigs(initialQuery));
  const [directory, setDirectory] = useState<AdminDirectoryRow[] | null>(null);

  // Only the chosen export type is shareable; filters stay on the page.
  useEffect(() => {
    router.replace(kind === "tickets" ? pathname : `${pathname}?type=${kind}`, { scroll: false });
  }, [kind, pathname, router]);

  // The assignee list is needed only by the Work Order export, so it loads the first time that opens.
  const needsDirectory = kind === "work-orders" && directory === null;
  useEffect(() => {
    if (!needsDirectory) return;
    let cancelled = false;
    fetch(`/api/admin/admins/directory?office=${office}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((rows: AdminDirectoryRow[]) => !cancelled && setDirectory(rows))
      .catch(() => !cancelled && setDirectory([]));
    return () => {
      cancelled = true;
    };
  }, [needsDirectory, office]);

  function update(patch: Partial<ExportConfig>) {
    setConfigs((all) => ({ ...all, [kind]: { ...all[kind], ...patch } }));
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-6">
      <h1 className="sr-only">Reports &amp; Exports</h1>
      <OperationalSummary adminName={adminName} municipalityName={municipalityName} office={office} />

      <section aria-labelledby="export-heading" className="overflow-hidden rounded-xl border border-border bg-card print:hidden">
        <h2 className="border-b border-border px-4 py-3 text-base font-semibold sm:px-5" id="export-heading">Export data</h2>
        <Tabs
          className="gap-0 md:flex-row"
          onValueChange={(value) => setKind(value as ExportKind)}
          orientation={isMobile ? "horizontal" : "vertical"}
          value={kind}
        >
          <TabsList
            aria-label="Export type"
            className="h-auto w-full shrink-0 justify-start gap-1 overflow-x-auto rounded-none border-b border-border bg-transparent p-2 group-data-horizontal/tabs:h-auto md:w-60 md:flex-col md:items-stretch md:border-r md:border-b-0"
            variant="line"
          >
            {EXPORTS.map((item) => (
              <TabsTrigger
                className="h-9 flex-none justify-start gap-2 rounded-md px-2.5 text-sm font-medium text-muted-foreground after:hidden hover:bg-muted hover:text-foreground data-active:bg-muted! data-active:font-semibold data-active:text-foreground md:w-full"
                key={item.kind}
                value={item.kind}
              >
                <item.icon aria-hidden="true" />
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {EXPORTS.map((item) => (
            <TabsContent className="min-w-0" key={item.kind} value={item.kind}>
              <ExportPanel
                config={configs[item.kind]}
                directory={directory}
                item={item}
                office={office}
                onChange={update}
                onReset={() => setConfigs((all) => ({ ...all, [item.kind]: emptyConfig(item.kind) }))}
              />
            </TabsContent>
          ))}
        </Tabs>
      </section>
      <ReportingInsights />
    </div>
  );
}

function ExportPanel({
  item,
  config,
  directory,
  office,
  onChange,
  onReset,
}: {
  item: (typeof EXPORTS)[number];
  config: ExportConfig;
  directory: AdminDirectoryRow[] | null;
  office: string;
  onChange: (patch: Partial<ExportConfig>) => void;
  onReset: () => void;
}) {
  const { kind } = item;
  const rangeError = config.dateFrom && config.dateTo && config.dateFrom > config.dateTo ? "The start date must be on or before the end date." : null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h3 className="text-sm font-semibold">Export {item.label}</h3>
          <p className="text-sm text-muted-foreground">{item.description}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {kind === "work-orders" && (
            <>
              <SelectField
                id="work-order-status"
                label="Work order status"
                onChange={(status) => onChange({ status })}
                options={WORK_ORDER_STATUSES.map((s) => [s, WORK_ORDER_STATUS_LABELS[s]])}
                placeholder="All statuses"
                value={config.status}
              />
              <SelectField
                disabled={directory === null}
                id="assigned-admin"
                label="Assigned staff"
                onChange={(assignedAdminId) => onChange({ assignedAdminId })}
                options={(directory ?? []).map((a) => [String(a.id), a.name])}
                placeholder={directory === null ? "Loading staff…" : "All assignees"}
                value={config.assignedAdminId}
              />
            </>
          )}
          {(kind === "tickets" || kind === "submitted-reports" || kind === "operational-assessments") && (
            <>
              <SelectField
                id={`${kind}-status`}
                label="Ticket status"
                onChange={(status) => onChange({ status })}
                options={[["active", "Active / Open"], ...TICKET_STATUSES.map((s) => [s, s] as const)]}
                placeholder="All statuses"
                value={config.status}
              />
              <SelectField
                id={`${kind}-category`}
                label="Category"
                onChange={(category) => onChange({ category })}
                options={TICKET_CATEGORIES.map((c) => [c, c])}
                placeholder="All categories"
                value={config.category}
              />
            </>
          )}
          {item.dateLabel && (
            <DateRangeField
              dateLabel={item.dateLabel}
              error={rangeError}
              from={config.dateFrom}
              id={`${kind}-range`}
              onChange={onChange}
              to={config.dateTo}
            />
          )}
          {kind === "priority-incidents" && (
            <div className="flex min-w-0 flex-col gap-1.5">
              <label className={FIELD_LABEL} htmlFor="priority-export-top">Top N</label>
              <Input
                aria-describedby="priority-export-help"
                className="h-8 w-full max-md:h-10"
                id="priority-export-top"
                max={200}
                min={1}
                onChange={(e) => onChange({ top: e.target.value })}
                step={1}
                type="number"
                value={config.top}
              />
              <p className="text-xs text-muted-foreground" id="priority-export-help">1 to 200 active tickets.</p>
            </div>
          )}
        </div>
      </div>
      <div className="mt-auto flex flex-col gap-3 border-t border-border bg-muted/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-end sm:px-5">
        <Button className="max-sm:h-10" disabled={isDefault(kind, config)} onClick={onReset} size="sm" type="button" variant="ghost">
          <RotateCcwIcon aria-hidden="true" />
          Reset filters
        </Button>
        {/* Keyed by href: a changed filter clears the previous download's result. */}
        <CsvDownload blockedReason={rangeError} href={exportHref(kind, config, office)} key={exportHref(kind, config, office)} />
      </div>
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  placeholder,
  options,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  options: readonly (readonly [string, string])[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={FIELD_LABEL} htmlFor={id}>{label}</label>
      <Select disabled={disabled} onValueChange={onChange} value={value}>
        <SelectTrigger className={TRIGGER} id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{placeholder}</SelectItem>
          {options.map(([optionValue, optionLabel]) => (
            <SelectItem key={optionValue} value={optionValue}>{optionLabel}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function DateRangeField({
  id,
  dateLabel,
  from,
  to,
  error,
  onChange,
}: {
  id: string;
  dateLabel: string;
  from: string;
  to: string;
  error: string | null;
  onChange: (patch: Partial<ExportConfig>) => void;
}) {
  const suffix = " (Manila)";
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className={FIELD_LABEL} htmlFor={id}>Date range</label>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            aria-describedby={error ? `${id}-error` : undefined}
            aria-invalid={error ? true : undefined}
            className={cn(TRIGGER, "justify-start px-2.5 font-normal", !from && !to && "text-muted-foreground")}
            id={id}
            type="button"
            variant="outline"
          >
            <CalendarIcon aria-hidden="true" className="text-muted-foreground" />
            <span className="truncate">{rangeLabel(from, to)}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="flex w-72 flex-col gap-3 p-3">
          <p className="text-xs text-muted-foreground">{dateLabel} date, Manila calendar days. Leave blank for all time.</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <label className={FIELD_LABEL} htmlFor={`${id}-from`}>{dateLabel} from{suffix}</label>
              <Input className="h-9 w-full px-2" id={`${id}-from`} max={to || undefined} onChange={(e) => onChange({ dateFrom: e.target.value })} type="date" value={from} />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <label className={FIELD_LABEL} htmlFor={`${id}-to`}>{dateLabel} to{suffix}</label>
              <Input className="h-9 w-full px-2" id={`${id}-to`} min={from || undefined} onChange={(e) => onChange({ dateTo: e.target.value })} type="date" value={to} />
            </div>
          </div>
          <Button className="self-end" disabled={!from && !to} onClick={() => onChange({ dateFrom: "", dateTo: "" })} size="sm" type="button" variant="ghost">
            Clear dates
          </Button>
        </PopoverContent>
      </Popover>
      {error && (
        <p className="text-xs text-danger-ink" id={`${id}-error`}>{error}</p>
      )}
    </div>
  );
}

type DownloadState =
  | { phase: "idle" }
  | { phase: "busy" }
  | { phase: "done"; filename: string; rows: number }
  | { phase: "error"; message: string };

// Fetches the CSV itself (instead of a plain link) so an API refusal shows inline, and so the
// result can say what arrived. Stays a real link, so its href is inspectable and copyable.
function CsvDownload({ href, blockedReason }: { href: string; blockedReason: string | null }) {
  const [state, setState] = useState<DownloadState>({ phase: "idle" });
  const busy = state.phase === "busy";

  async function download(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (busy || blockedReason) return;
    setState({ phase: "busy" });
    try {
      const { blob, filename } = await fetchExport(href);
      const rows = countCsvRows(await blob.text());
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setState({ phase: "done", filename, rows });
    } catch (err) {
      setState({ phase: "error", message: err instanceof Error ? err.message : "Could not download export. Try again." });
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:gap-3">
      <Button asChild className="max-sm:h-10 aria-busy:cursor-progress aria-disabled:pointer-events-none aria-disabled:opacity-50" size="sm">
        <a aria-busy={busy || undefined} aria-disabled={busy || Boolean(blockedReason) || undefined} href={href} onClick={download}>
          {busy ? <Spinner aria-hidden="true" className="motion-reduce:animate-none" /> : <DownloadIcon aria-hidden="true" />}
          Download CSV
        </a>
      </Button>
      <p aria-live="polite" className="text-xs sm:text-right" role="status">
        {state.phase === "busy" && <span className="text-muted-foreground">Preparing CSV…</span>}
        {state.phase === "done" && state.rows > 0 && (
          <span className="inline-flex items-center gap-1.5 text-status-resolved-ink">
            <CheckCircle2Icon aria-hidden="true" className="size-3.5" />
            Downloaded {state.filename} · {state.rows.toLocaleString()} {state.rows === 1 ? "row" : "rows"}
          </span>
        )}
        {state.phase === "done" && state.rows === 0 && (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <InfoIcon aria-hidden="true" className="size-3.5" />
            No matching records. {state.filename} has column headers only.
          </span>
        )}
      </p>
      {state.phase === "error" && (
        <p className="inline-flex items-center gap-1.5 text-xs text-danger-ink" role="alert">
          <AlertCircleIcon aria-hidden="true" className="size-3.5 shrink-0" />
          {state.message}
        </p>
      )}
    </div>
  );
}
