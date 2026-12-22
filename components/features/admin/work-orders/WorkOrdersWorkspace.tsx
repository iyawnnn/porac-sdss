"use client";

import { useEffect, useRef, useState } from "react";
import { ExportDownload } from "@/components/features/admin/shared/ExportDownload";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ClipboardListIcon, DownloadIcon } from "lucide-react";
import type { PaginatedWorkOrders, WorkOrderListRow, WorkOrderRow, WorkOrderStatus } from "@/lib/types/admin-work-orders";
import { WORK_ORDER_STATUSES, isFinalWorkOrder } from "@/lib/types/admin-work-orders";
import type { AdminDirectoryRow } from "@/lib/types/admin-directory";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pagination, PaginationContent, PaginationEllipsis, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from "@/components/ui/pagination";
import { AdminErrorCard } from "../shared/AdminErrorCard";
import { EmptyState } from "../shared/EmptyState";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";
import { CreateWorkOrderDialog } from "./CreateWorkOrderDialog";
import { PriorityBadge } from "./TicketComboboxSelect";
import { WorkOrderStatusSelect } from "./WorkOrderStatusSelect";
import { useWorkOrderDirectory, WorkOrderAssigneeSelect } from "./WorkOrderAssigneeSelect";
import { WorkOrderDueDateEditor } from "./WorkOrderDueDateEditor";
import { WorkOrderFinalState } from "./WorkOrderFinalState";
import { WorkOrderNotesEditor } from "./WorkOrderNotesEditor";
import { getDueState, WorkOrderStatusBadge } from "./WorkOrderStatusBadge";

// Rows show the linked ticket's Operational Priority with the same
// PriorityBadge the ticket picker uses. The Hazard Urgency badge was removed
// in manuscript revision Phase 1, step 6a.

const STATUS_LABELS: Record<WorkOrderStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

interface QueryState {
  office: string;
  status: string;
  overdue: boolean;
  mine: boolean;
  page: number;
}

function initialQueryState(query: Record<string, string | undefined>, sessionOffice?: string): QueryState {
  const office =
    query.office === "all" || query.office === "MEO" || query.office === "MDRRMO" ? query.office : (sessionOffice ?? "all");
  const status = (WORK_ORDER_STATUSES as string[]).includes(query.status ?? "") ? (query.status as string) : "all";
  return {
    office,
    status,
    overdue: query.overdue === "true",
    mine: query.assignedAdminId === "me",
    page: Math.max(1, Number(query.page) || 1),
  };
}

function buildParams(state: QueryState): URLSearchParams {
  const params = new URLSearchParams();
  params.set("office", state.office);
  if (state.status !== "all") params.set("status", state.status);
  if (state.overdue) params.set("overdue", "true");
  // "me" is resolved server-side from the caller's own session
  // (WorkOrdersService.parseQuery) — the URL never carries a specific
  // admin's numeric id, so the same link means "my assignments" for
  // whoever opens it, exactly like ?overdue=true is viewer-relative.
  if (state.mine) params.set("assignedAdminId", "me");
  params.set("page", String(state.page));
  return params;
}

// First, last and the current page's neighbours; a gap marks skipped pages.
function pageNumbers(current: number, total: number): (number | "gap")[] {
  const pages = Array.from({ length: total }, (_, i) => i + 1).filter((p) => p === 1 || p === total || Math.abs(p - current) <= 1);
  return pages.flatMap((p, i) => (i > 0 && p - pages[i - 1] > 1 ? ["gap" as const, p] : [p]));
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function WorkOrdersWorkspace({
  initialData,
  initialQuery,
  sessionOffice,
  isSystemAdmin = false,
}: {
  initialData: PaginatedWorkOrders;
  initialQuery: Record<string, string | undefined>;
  sessionOffice?: string;
  isSystemAdmin?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [query, setQuery] = useState<QueryState>(() => initialQueryState(initialQuery, sessionOffice));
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
    fetch(`/api/admin/work-orders?${params.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json();
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load work orders.");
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

  // CreateWorkOrderDialog and the inline status/assignee/due-date widgets all
  // return a plain WorkOrderRow (no linked-ticket Operational Priority —
  // that's a list-only join, see WorkOrdersService.list). Merging onto the
  // existing row instead of replacing it keeps a row's priority badge visible
  // through an edit; a freshly created row simply shows "—" until the list
  // next refetches (e.g. a filter change).
  function handleCreated(created: WorkOrderRow) {
    setData((d) => ({
      ...d,
      workOrders: [{ ...created, priority_index: null }, ...d.workOrders],
      total: d.total + 1,
    }));
  }

  function handleUpdated(updated: WorkOrderRow) {
    setData((d) => ({ ...d, workOrders: d.workOrders.map((w) => (w.id === updated.id ? { ...w, ...updated } : w)) }));
  }

  function retry() {
    setRefetchNonce((n) => n + 1);
  }

  const from = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const to = Math.min(data.total, data.page * data.limit);
  const showOffice = !!isSystemAdmin && query.office === "all";
  const meoDirectory = useWorkOrderDirectory(sessionOffice === "MEO" || (isSystemAdmin && query.office !== "MDRRMO") ? "MEO" : undefined);
  const mdrrmoDirectory = useWorkOrderDirectory(sessionOffice === "MDRRMO" || (isSystemAdmin && query.office !== "MEO") ? "MDRRMO" : undefined);
  const rows = data.workOrders.map((workOrder) => ({
    workOrder,
    directory: workOrder.assigned_office === "MEO" ? meoDirectory : mdrrmoDirectory,
  }));
  const columns = showOffice ? 7 : 6;
  const kpis = [
    ["Pending", data.kpis.pendingWorkOrders],
    ["In Progress", data.kpis.inProgressWorkOrders],
    ["Overdue", data.kpis.overdueWorkOrders],
    ["Completed This Week", data.kpis.completedWorkOrdersThisWeek],
  ] as const;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Work Orders</h1>
        <div className="flex flex-wrap items-center gap-2 [&_button]:max-md:min-h-10 [&_a]:max-md:min-h-10">
          <ExportDownload size="sm" variant="outline" href={`/api/admin/reports/work-orders.csv?${buildParams(query).toString()}`}>
              <DownloadIcon />
              Export CSV
            </ExportDownload>
          <CreateWorkOrderDialog
            onCreated={handleCreated}
            sessionOffice={sessionOffice === "MEO" || sessionOffice === "MDRRMO" ? sessionOffice : undefined}
          />
        </div>
      </div>

      <dl className="grid grid-cols-2 rounded-xl border border-border bg-card sm:grid-cols-4">
        {kpis.map(([label, value]) => (
          <div className="flex flex-col justify-between gap-1 border-border px-4 py-3 odd:border-r nth-[n+3]:max-sm:border-t sm:not-last:border-r" key={label}>
            <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>

      <section aria-label="Work orders" className="min-w-0 rounded-xl border border-border bg-card">
        <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-border px-4 py-2 max-md:[&_[role=combobox]]:h-10! max-md:[&_button]:min-h-10">
          {isSystemAdmin ? (
            <Select onValueChange={(v) => updateFilter({ office: v })} value={query.office}>
              <SelectTrigger aria-label="Office" size="sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All offices</SelectItem>
                <SelectItem value="MEO">MEO</SelectItem>
                <SelectItem value="MDRRMO">MDRRMO</SelectItem>
              </SelectContent>
            </Select>
          ) : (
            <span aria-label="Office" className="text-xs font-medium text-muted-foreground">My Office: {sessionOffice}</span>
          )}
          <Select onValueChange={(v) => updateFilter({ status: v })} value={query.status}>
            <SelectTrigger aria-label="Status" size="sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {WORK_ORDER_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button aria-pressed={query.overdue} onClick={() => updateFilter({ overdue: !query.overdue })} size="sm" variant={query.overdue ? "default" : "outline"}>
            Overdue only
          </Button>
          <Button aria-pressed={query.mine} onClick={() => updateFilter({ mine: !query.mine })} size="sm" variant={query.mine ? "default" : "outline"}>
            My Assignments
          </Button>
          {query.mine && (
            <Badge variant="secondary">
              Showing only work assigned to you
            </Badge>
          )}
        </div>

        {/* Desktop table */}
        <div aria-busy={loading} className="hidden min-w-0 md:block">
          <Table className="min-w-[42rem] table-fixed [&_td]:px-3 [&_td]:py-2.5 [&_th]:h-9 [&_th]:px-3">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className={TABLE_HEAD_CLASS}>Work Order</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-24`}>Op. Priority</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-26`}>Status</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-26`}>Due</TableHead>
                {showOffice && <TableHead className={`${TABLE_HEAD_CLASS} w-22`}>Office</TableHead>}
                <TableHead className={`${TABLE_HEAD_CLASS} w-32`}>Assigned</TableHead>
                <TableHead className={`${TABLE_HEAD_CLASS} w-28`}><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {error ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell className="p-4 whitespace-normal" colSpan={columns}><AdminErrorCard message={error} onRetry={retry} title="Couldn't refresh work orders" /></TableCell>
                </TableRow>
              ) : loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow className="hover:bg-transparent" key={i}>
                    {Array.from({ length: columns }).map((__, j) => <TableCell key={j}><Skeleton className="h-6 w-full max-w-24" /></TableCell>)}
                  </TableRow>
                ))
              ) : data.workOrders.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell className="p-0 whitespace-normal" colSpan={columns}>
                    <EmptyState description="Create one from a ticket, or search for one here." icon={ClipboardListIcon} title="No work orders match this filter." />
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => <WorkOrderDesktopRow {...row} key={row.workOrder.id} onUpdated={handleUpdated} showOffice={showOffice} />)
              )}
            </TableBody>
          </Table>
        </div>

        <div aria-busy={loading} className="divide-y divide-border md:hidden">
        {error ? (
          <AdminErrorCard message={error} onRetry={retry} title="Couldn't refresh work orders" />
        ) : loading ? (
          Array.from({ length: 4 }).map((_, i) => <div className="p-4" key={i}><Skeleton className="h-24 w-full" /></div>)
        ) : data.workOrders.length === 0 ? (
          <EmptyState className="p-8" description="Create one from a ticket, or search for one here." icon={ClipboardListIcon} title="No work orders match this filter." />
        ) : (
          rows.map((row) => <WorkOrderCard {...row} key={row.workOrder.id} onUpdated={handleUpdated} showOffice={showOffice} />)
        )}
        </div>

      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border px-4 py-1.5">
        <p aria-live="polite" className="text-sm text-muted-foreground">{data.total === 0 ? "No work orders" : `Showing ${from}–${to} of ${data.total}`}</p>
        {data.totalPages > 1 && (
          <Pagination className="mx-0 w-auto">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  aria-disabled={data.page <= 1}
                  className={data.page <= 1 ? "pointer-events-none opacity-40" : undefined}
                  href="#"
                  onClick={(e) => { e.preventDefault(); if (data.page > 1) setQuery((q) => ({ ...q, page: q.page - 1 })); }}
                />
              </PaginationItem>
              {pageNumbers(data.page, data.totalPages).map((p, i) => p === "gap" ? (
                <PaginationItem key={`gap-${i}`}><PaginationEllipsis className="w-6" /></PaginationItem>
              ) : (
                <PaginationItem key={p}>
                  <PaginationLink href="#" isActive={p === data.page} onClick={(e) => { e.preventDefault(); setQuery((q) => ({ ...q, page: p })); }}>
                    {p}
                  </PaginationLink>
                </PaginationItem>
              ))}
              <PaginationItem>
                <PaginationNext
                  aria-disabled={data.page >= data.totalPages}
                  className={data.page >= data.totalPages ? "pointer-events-none opacity-40" : undefined}
                  href="#"
                  onClick={(e) => { e.preventDefault(); if (data.page < data.totalPages) setQuery((q) => ({ ...q, page: q.page + 1 })); }}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
      </div>
      </section>
    </div>
  );
}

type WorkOrderRowProps = {
  workOrder: WorkOrderListRow;
  directory: AdminDirectoryRow[] | null;
  onUpdated: (workOrder: WorkOrderRow) => void;
  showOffice: boolean;
};

function WorkOrderIdentity({ workOrder }: { workOrder: WorkOrderListRow }) {
  return (
    <div className="min-w-0 wrap-anywhere whitespace-normal">
      <p className="font-medium">{workOrder.title}</p>
      <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground tabular-nums">
        <span>Work order #{workOrder.id}</span>
        <span aria-hidden="true">·</span>
        <Link className="inline-flex min-h-6 items-center text-primary hover:underline" href={`/admin/tickets/${workOrder.ticket_id}`}>Ticket #{workOrder.ticket_id}</Link>
      </p>
      <WorkOrderFinalState compact replacementHref={(id) => `/admin/tickets/${workOrder.ticket_id}#work-order-${id}`} workOrder={workOrder} />
    </div>
  );
}

function WorkOrderDue({ workOrder }: { workOrder: WorkOrderListRow }) {
  const dueState = getDueState(workOrder.due_date, workOrder.status);
  return (
    <div className="text-xs text-muted-foreground tabular-nums">
      {workOrder.due_date ? <time dateTime={workOrder.due_date}>{formatDate(workOrder.due_date)}</time> : "No due date"}
      {dueState === "overdue" && <p className="font-medium text-destructive">Overdue</p>}
      {dueState === "due_today" && <p className="font-medium text-warning">Due today</p>}
    </div>
  );
}

function assigneeName(workOrder: WorkOrderRow, directory: AdminDirectoryRow[] | null) {
  if (workOrder.assigned_admin_id === null) return "Unassigned";
  return directory?.find(({ id }) => id === workOrder.assigned_admin_id)?.name ?? `Staff #${workOrder.assigned_admin_id}`;
}

function WorkOrderDetails({ workOrder, directory, onUpdated }: Omit<WorkOrderRowProps, "showOffice">) {
  const final = isFinalWorkOrder(workOrder.status);
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button aria-label={`${final ? "View" : "Edit"} work order #${workOrder.id}`} className="max-md:min-h-10" size="sm" variant={final ? "ghost" : "outline"}>
          {final ? "View details" : "Edit"}
        </Button>
      </SheetTrigger>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b border-border pr-12">
          <SheetTitle className="wrap-anywhere">Work order #{workOrder.id}</SheetTitle>
          <SheetDescription className="wrap-anywhere">{workOrder.title}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 py-4">
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div><dt className="text-xs text-muted-foreground">Office</dt><dd>{workOrder.assigned_office}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Created</dt><dd>{formatDate(workOrder.created_at)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Linked ticket</dt><dd><Link className="inline-flex min-h-6 items-center text-primary hover:underline" href={`/admin/tickets/${workOrder.ticket_id}`}>Ticket #{workOrder.ticket_id}</Link></dd></div>
          </dl>
          {final ? (
            <>
              <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <div><dt className="text-xs text-muted-foreground">Status</dt><dd><WorkOrderStatusBadge status={workOrder.status} /></dd></div>
                <div><dt className="text-xs text-muted-foreground">Assigned</dt><dd>{assigneeName(workOrder, directory)}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Due</dt><dd><WorkOrderDue workOrder={workOrder} /></dd></div>
              </dl>
              <WorkOrderFinalState replacementHref={(id) => `/admin/tickets/${workOrder.ticket_id}#work-order-${id}`} workOrder={workOrder} />
              {workOrder.notes && <section aria-labelledby="work-order-notes"><h3 className="text-sm font-medium" id="work-order-notes">Internal notes</h3><WorkOrderNotesEditor onUpdated={onUpdated} workOrder={workOrder} /></section>}
            </>
          ) : (
            <FieldGroup className="gap-4 max-md:[&_[role=combobox]]:h-10! max-md:[&_input]:h-10 max-md:[&_button]:min-h-10">
              <Field>
                <FieldLabel asChild><span>Status</span></FieldLabel>
                <WorkOrderStatusSelect onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
              <Field>
                <FieldLabel asChild><span>Assigned admin</span></FieldLabel>
                <WorkOrderAssigneeSelect directory={directory} onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
              <Field>
                <FieldLabel asChild><span>Due date</span></FieldLabel>
                <WorkOrderDueDateEditor onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
              <Field>
                <FieldLabel asChild><span>Internal notes</span></FieldLabel>
                <WorkOrderNotesEditor onUpdated={onUpdated} workOrder={workOrder} />
              </Field>
            </FieldGroup>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function WorkOrderDesktopRow({ workOrder, directory, onUpdated, showOffice }: WorkOrderRowProps) {
  return (
    <TableRow>
      <TableCell><WorkOrderIdentity workOrder={workOrder} /></TableCell>
      <TableCell><PriorityBadge priorityIndex={workOrder.priority_index} /></TableCell>
      <TableCell><WorkOrderStatusBadge status={workOrder.status} /></TableCell>
      <TableCell><WorkOrderDue workOrder={workOrder} /></TableCell>
      {showOffice && <TableCell>{workOrder.assigned_office}</TableCell>}
      <TableCell className="wrap-anywhere whitespace-normal">{assigneeName(workOrder, directory)}</TableCell>
      <TableCell className="text-right"><WorkOrderDetails directory={directory} onUpdated={onUpdated} workOrder={workOrder} /></TableCell>
    </TableRow>
  );
}

function WorkOrderCard({ workOrder, directory, onUpdated, showOffice }: WorkOrderRowProps) {
  return (
    <article className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <WorkOrderIdentity workOrder={workOrder} />
        <WorkOrderStatusBadge status={workOrder.status} />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div><dt className="text-xs text-muted-foreground">Assigned</dt><dd className="wrap-anywhere">{assigneeName(workOrder, directory)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Due</dt><dd><WorkOrderDue workOrder={workOrder} /></dd></div>
        <div><dt className="text-xs text-muted-foreground">Op. Priority</dt><dd><PriorityBadge priorityIndex={workOrder.priority_index} /></dd></div>
        {showOffice && <div><dt className="text-xs text-muted-foreground">Office</dt><dd>{workOrder.assigned_office}</dd></div>}
      </dl>
      <div className="self-end"><WorkOrderDetails directory={directory} onUpdated={onUpdated} workOrder={workOrder} /></div>
    </article>
  );
}
