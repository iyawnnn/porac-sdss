"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ClipboardList } from "lucide-react";
import type { AdminAuditActionType, AdminAuditTargetType, PaginatedAdminAudit } from "@/lib/types/admin-audit";
import { AUDIT_ACTION_LABELS as ACTION_LABELS } from "@/lib/types/admin-audit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from "@/components/ui/pagination";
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

function formatTime(value: string): string {
  return new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
}

function actionLabel(action: string) {
  return ACTION_LABELS[action as AdminAuditActionType] ?? "Not recorded";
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

function detailsText(details: PaginatedAdminAudit["events"][number]["details"]) {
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
  return entries.join("; ");
}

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
    setQuery({ actionType: "", targetType: "", actorAdminId: "", targetId: "", from: "", to: "", page: 1, limit: query.limit });
  }

  function retry() {
    setRefetchNonce((n) => n + 1);
  }

  const hasActiveFilters = query.actorAdminId !== "" || query.targetId !== "" || query.actionType !== "" || query.targetType !== "" || query.from !== "" || query.to !== "";
  const from = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const to = Math.min(data.total, data.page * data.limit);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Activity Log</h1>
        <p className="text-sm text-muted-foreground">Administrative actions across every office.</p>
      </div>

      <section aria-label="Audit events" className="min-w-0 rounded-xl border border-border bg-card">
        <div className="grid grid-cols-2 items-center gap-2 border-b border-border px-4 py-2.5 md:flex md:flex-wrap [&_[data-slot=select-trigger]]:max-md:h-10 [&_[data-slot=select-trigger]]:max-md:w-full [&_input]:max-md:h-10">
          <Select onValueChange={(v) => updateFilter({ actionType: v === "all" ? "" : v })} value={query.actionType || "all"}>
            <SelectTrigger aria-label="Action type"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">All actions</SelectItem>
              {Object.entries(ACTION_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectGroup></SelectContent>
          </Select>
          <Select value={query.actorAdminId || "all"} onValueChange={(v) => updateFilter({ actorAdminId: v === "all" ? "" : v })}>
            <SelectTrigger aria-label="Actor"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">All staff</SelectItem>
              {actors.map(actor => <SelectItem key={actor.id} value={String(actor.id)}>{actor.name} (#{actor.id})</SelectItem>)}
            </SelectGroup></SelectContent>
          </Select>
          <Select onValueChange={(v) => updateFilter({ targetType: v === "all" ? "" : v, targetId: "" })} value={query.targetType || "all"}>
            <SelectTrigger aria-label="Target type"><SelectValue /></SelectTrigger>
            <SelectContent><SelectGroup>
              <SelectItem value="all">All targets</SelectItem>
              {Object.entries(TARGET_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectGroup></SelectContent>
          </Select>
          <Input aria-label="Target id" type="number" min={1} step={1} placeholder="Target id" className="md:w-28"
            disabled={!query.targetType} title={query.targetType ? undefined : "Choose a target type first"} value={query.targetId} onChange={e => updateFilter({ targetId: e.target.value })} />
          <div className="col-span-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 md:flex">
            <Input aria-describedby="activity-log-timezone" aria-label="From date" className="md:w-auto" onChange={(e) => updateFilter({ from: e.target.value })} type="date" value={query.from} />
            <span aria-hidden="true" className="text-sm text-muted-foreground">to</span>
            <Input aria-describedby="activity-log-timezone" aria-label="To date" className="md:w-auto" onChange={(e) => updateFilter({ to: e.target.value })} type="date" value={query.to} />
          </div>
          <span className="text-xs text-muted-foreground" id="activity-log-timezone">Dates: Asia/Manila</span>
          {hasActiveFilters && (
            <Button className="max-md:min-h-10" onClick={resetFilters} variant="ghost">Reset filters</Button>
          )}
        </div>

        <div aria-busy={loading}>
          {error ? (
            <div className="p-4"><AdminErrorCard message={error} onRetry={retry} title="Couldn't load the activity log" /></div>
          ) : loading ? (
            <div className="divide-y divide-border">
              {Array.from({ length: 6 }).map((_, row) => (
                <div className="flex min-h-13 items-center px-4" key={row}><Skeleton className="h-4 w-full" /></div>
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
              <div className="hidden min-w-0 xl:block">
                <Table className="min-w-[56rem] table-fixed [&_td]:px-3 [&_td]:py-2 [&_th]:h-9 [&_th]:px-3 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4">
                  <TableHeader className="bg-muted/50">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className={`${TABLE_HEAD_CLASS} w-50`}>Time</TableHead>
                      <TableHead className={`${TABLE_HEAD_CLASS} w-44`}>Actor</TableHead>
                      <TableHead className={`${TABLE_HEAD_CLASS} w-44`}>Action</TableHead>
                      <TableHead className={`${TABLE_HEAD_CLASS} w-40`}>Target</TableHead>
                      <TableHead className={TABLE_HEAD_CLASS}>Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="[&_td]:wrap-anywhere [&_td]:whitespace-normal">
                    {data.events.map((event) => (
                      <TableRow className="hover:bg-muted/40" key={event.id}>
                        <TableCell className="text-muted-foreground tabular-nums"><time dateTime={event.created_at}>{formatTime(event.created_at)}</time></TableCell>
                        <TableCell>
                          <p className="font-medium">{event.actor.name}</p>
                          <p className="text-xs text-muted-foreground">{event.actor.display_label}</p>
                        </TableCell>
                        <TableCell><ActionBadge action={event.action} /></TableCell>
                        <TableCell className="tabular-nums">{event.target_label}</TableCell>
                        <TableCell><Details details={event.details} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="divide-y divide-border xl:hidden">
                {data.events.map((event) => (
                  <article className="flex flex-col gap-1 px-4 py-3 text-sm wrap-anywhere" key={event.id}>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <ActionBadge action={event.action} />
                      <time className="text-xs text-muted-foreground tabular-nums" dateTime={event.created_at}>{formatTime(event.created_at)}</time>
                    </div>
                    <p className="font-medium">{event.actor.name} <span className="text-xs font-normal text-muted-foreground">({event.actor.display_label})</span></p>
                    <p><span className="text-muted-foreground">Target:</span> {event.target_label}</p>
                    <p><span className="text-muted-foreground">Details:</span> <Details details={event.details} /></p>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>

      {!error && data.events.length > 0 && (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border px-4 py-1.5">
          <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">Showing {from}–{to} of {data.total.toLocaleString("en-PH")} events</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Select onValueChange={(v) => setQuery((q) => ({ ...q, limit: Number(v), page: 1 }))} value={String(query.limit)}>
              <SelectTrigger aria-label="Rows per page" className="max-md:data-[size=sm]:h-10" size="sm"><SelectValue /></SelectTrigger>
              <SelectContent><SelectGroup>
                {PAGE_LIMITS.map((n) => (
                  <SelectItem key={n} value={String(n)}>{n} / page</SelectItem>
                ))}
              </SelectGroup></SelectContent>
            </Select>
            <Pagination className="mx-0 w-auto">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    aria-disabled={data.page <= 1}
                    className={data.page <= 1 ? "pointer-events-none opacity-40" : undefined}
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      if (data.page > 1) setQuery((q) => ({ ...q, page: q.page - 1 }));
                    }}
                  />
                </PaginationItem>
                {getPageNumbers(data.page, data.totalPages).map((p, i) =>
                  p === "ellipsis" ? (
                    <PaginationItem key={`e${i}`}>
                      <PaginationEllipsis />
                    </PaginationItem>
                  ) : (
                    <PaginationItem key={p}>
                      <PaginationLink
                        href="#"
                        isActive={p === data.page}
                        onClick={(e) => {
                          e.preventDefault();
                          setQuery((q) => ({ ...q, page: p }));
                        }}
                      >
                        {p}
                      </PaginationLink>
                    </PaginationItem>
                  ),
                )}
                <PaginationItem>
                  <PaginationNext
                    aria-disabled={data.page >= data.totalPages}
                    className={data.page >= data.totalPages ? "pointer-events-none opacity-40" : undefined}
                    href="#"
                    onClick={(e) => {
                      e.preventDefault();
                      if (data.page < data.totalPages) setQuery((q) => ({ ...q, page: q.page + 1 }));
                    }}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        </div>
      )}
      </section>
    </div>
  );
}

function ActionBadge({ action }: { action: string }) {
  return <Badge className="h-auto max-w-full whitespace-normal" variant="outline">{actionLabel(action)}</Badge>;
}

function Details({ details }: { details: PaginatedAdminAudit["events"][number]["details"] }) {
  return detailsText(details) || <span className="text-muted-foreground">Not recorded</span>;
}
