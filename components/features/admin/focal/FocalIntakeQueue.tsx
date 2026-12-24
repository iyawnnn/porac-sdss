"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, PanelRightOpenIcon, RotateCcwIcon, SearchIcon, SearchXIcon, ShieldAlertIcon, SlidersHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Hint } from "@/components/ui/tooltip";
import { EmptyState } from "@/components/features/admin/shared/EmptyState";
import { TABLE_HEAD_CLASS } from "@/components/features/admin/shared/tableHead";
import { FlagsCell } from "@/components/features/admin/flagged/queue/FlaggedRow";
import { flagLabel } from "@/components/features/admin/flagged/flagText";
import { getFlagCategory, type FlagCategoryKey } from "@/lib/utils/flag-risk";
import { isActiveTicketStatus, type FocalIntakeRow, type IntakeState } from "@/lib/types/admin-focal-intake";
import { focalNextStep } from "@/lib/utils/focal-next-step";
import { AckStatus, CategoryLabel, FilterField, INTAKE_STATES, IntakePager, IntakeStatePill, NextStepBadge, priorityText, SearchableSelect, SubmittedCell } from "./intakeUi";
import { FocalFlagDrawer } from "./FocalFlagDrawer";

const PAGE_SIZES = [10, 25, 50] as const;

export interface IntakeFilters {
  state: "" | IntakeState;
  ack: "" | "pending" | "done";
  screening: "" | "needed";
  ticket: "" | "active" | "closed";
  office: "" | "MEO" | "MDRRMO";
  category: string;
  barangay: string;
}
export const NO_INTAKE_FILTERS: IntakeFilters = { state: "", ack: "", screening: "", ticket: "", office: "", category: "", barangay: "" };

function matches(report: FocalIntakeRow, f: IntakeFilters, query: string): boolean {
  if (f.state && report.intakeState !== f.state) return false;
  if (f.ack === "pending" && report.acknowledgedAt) return false;
  if (f.ack === "done" && !report.acknowledgedAt) return false;
  if (f.screening === "needed" && !report.needsScreening) return false;
  if (f.ticket && isActiveTicketStatus(report.ticketStatus) !== (f.ticket === "active")) return false;
  if (f.office && report.routedOffice !== f.office) return false;
  if (f.category && report.category !== f.category) return false;
  if (f.barangay && report.barangayName !== f.barangay) return false;
  if (!query) return true;
  return [report.reportReference, report.ticketReference, report.category, report.barangayName].some((v) => v.toLowerCase().includes(query));
}

const FLAG_KPIS: [FlagCategoryKey, string][] = [["location", "Location"], ["authenticity", "Photo authenticity"], ["duplicate", "Duplicate image"]];

// Municipality-wide intake table, filtered client-side over the rows the page loaded (the intake
// API has no query params). Flagged Reports is this same table with flaggedOnly set by the nav
// link's ?flagged=true: a read-only view of the integrity signals, never moderation controls,
// which stay behind ModerationController's OperationalStaffGuard.
export function FocalIntakeQueue({
  initialRows,
  initialFlaggedOnly = false,
  initialFilters = NO_INTAKE_FILTERS,
}: {
  initialRows: FocalIntakeRow[];
  initialFlaggedOnly?: boolean;
  initialFilters?: IntakeFilters;
}) {
  const flaggedOnly = initialFlaggedOnly;
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<IntakeFilters>(initialFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [reviewing, setReviewing] = useState<FocalIntakeRow | null>(null);

  const scoped = useMemo(
    () => [...initialRows].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).filter((r) => !flaggedOnly || r.flags.length > 0),
    [initialRows, flaggedOnly],
  );
  const reports = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scoped.filter((r) => matches(r, filters, query));
  }, [scoped, filters, search]);
  const categories = useMemo(() => [...new Set(initialRows.map((r) => r.category))].sort(), [initialRows]);
  const barangays = useMemo(() => [...new Set(initialRows.map((r) => r.barangayName))].sort(), [initialRows]);

  const activeCount = Object.values(filters).filter(Boolean).length;
  const lastPage = Math.max(1, Math.ceil(reports.length / pageSize));
  const currentPage = Math.min(page, lastPage);
  const offset = (currentPage - 1) * pageSize;

  function update(patch: Partial<IntakeFilters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    setPage(1);
    // Keep the URL shareable (dashboard KPI links land here) without a server round trip.
    const params = new URLSearchParams();
    if (flaggedOnly) params.set("flagged", "true");
    for (const [key, value] of Object.entries(next)) if (value) params.set(key, value);
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }

  const columns = flaggedOnly ? 9 : 10;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <h1 className="text-xl font-semibold tracking-tight">{flaggedOnly ? "Flagged Reports" : "Intake Queue"}</h1>

      {flaggedOnly && (
        <dl className="grid grid-cols-2 rounded-xl border border-border bg-card sm:grid-cols-4" data-testid="focal-flag-kpis">
          {([["Flagged reports", scoped.length], ...FLAG_KPIS.map(([key, label]) => [label, scoped.filter((r) => r.flags.some((f) => getFlagCategory(f).key === key)).length] as const)] as const).map(([label, value]) => (
            <div className="flex flex-col justify-between gap-1 border-border px-4 py-3 odd:border-r nth-[n+3]:max-sm:border-t sm:not-last:border-r" key={label}>
              <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <div className="relative w-full max-w-[340px] min-w-[200px] flex-1">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search intake queue"
              className="h-10 bg-card pl-8 text-[13px] md:h-8"
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Report, ticket, category or barangay"
              type="search"
              value={search}
            />
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button className="h-8 gap-1.5 bg-card px-2.5 text-[13px] max-md:h-10" size="sm" variant="outline">
                <SlidersHorizontalIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                Filters
                {activeCount > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--brand-subtle)] px-1 font-mono text-[10px] font-semibold text-primary">{activeCount}</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <FilterField label="Intake state">
                  <Select onValueChange={(v) => update({ state: v === "all" ? "" : (v as IntakeState) })} value={filters.state || "all"}>
                    <SelectTrigger aria-label="Filter by intake state" className="w-full bg-card max-md:data-[size=sm]:h-10" size="sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All states</SelectItem>
                      {INTAKE_STATES.map((state) => <SelectItem key={state} value={state}>{state}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </FilterField>
                <FilterField label="Routed office">
                  <Select onValueChange={(v) => update({ office: v === "all" ? "" : (v as IntakeFilters["office"]) })} value={filters.office || "all"}>
                    <SelectTrigger aria-label="Filter by routed office" className="w-full bg-card max-md:data-[size=sm]:h-10" size="sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All offices</SelectItem>
                      <SelectItem value="MEO">MEO</SelectItem>
                      <SelectItem value="MDRRMO">MDRRMO</SelectItem>
                    </SelectContent>
                  </Select>
                </FilterField>
              </div>
              <FilterField label="Ticket">
                <Select onValueChange={(v) => update({ ticket: v === "all" ? "" : (v as IntakeFilters["ticket"]) })} value={filters.ticket || "all"}>
                  <SelectTrigger aria-label="Filter by ticket status" className="w-full bg-card max-md:data-[size=sm]:h-10" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any ticket status</SelectItem>
                    <SelectItem value="active">Active tickets</SelectItem>
                    <SelectItem value="closed">Resolved or rejected</SelectItem>
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField label="Acknowledgment">
                <Select onValueChange={(v) => update({ ack: v === "all" ? "" : (v as IntakeFilters["ack"]) })} value={filters.ack || "all"}>
                  <SelectTrigger aria-label="Filter by acknowledgment" className="w-full bg-card max-md:data-[size=sm]:h-10" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any acknowledgment</SelectItem>
                    <SelectItem value="pending">Awaiting acknowledgment</SelectItem>
                    <SelectItem value="done">Acknowledged</SelectItem>
                  </SelectContent>
                </Select>
              </FilterField>
              <FilterField label="Category">
                <SearchableSelect allLabel="All categories" label="Filter by category" onChange={(v) => update({ category: v })} options={categories} searchPlaceholder="Search categories" value={filters.category} />
              </FilterField>
              <FilterField label="Barangay">
                <SearchableSelect allLabel="All barangays" label="Filter by barangay" onChange={(v) => update({ barangay: v })} options={barangays} searchPlaceholder="Search barangays" value={filters.barangay} />
              </FilterField>
              <Button
                aria-pressed={filters.screening === "needed"}
                className={filters.screening ? "w-full" : "w-full bg-card"}
                onClick={() => update({ screening: filters.screening ? "" : "needed" })}
                size="sm"
                variant={filters.screening ? "default" : "outline"}
              >
                {filters.screening ? "Showing needs screening only" : "Needs severity screening"}
              </Button>
            </PopoverContent>
          </Popover>
          {activeCount > 0 && (
            <Button className="h-10 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground md:h-8" onClick={() => update(NO_INTAKE_FILTERS)} size="sm" variant="ghost">
              <RotateCcwIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              Reset filters
            </Button>
          )}
        </div>

        <Table className="min-w-[1100px] table-fixed text-[13px] [&_td]:px-3 [&_th]:px-3 [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4">
          <TableCaption className="sr-only">{flaggedOnly ? "Incoming reports with integrity flags." : "Incoming reports across MEO and MDRRMO."}</TableCaption>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className={`${TABLE_HEAD_CLASS} w-[15%]`} scope="col">Report</TableHead>
              {flaggedOnly && <TableHead className={`${TABLE_HEAD_CLASS} w-[15%]`} scope="col">Signals</TableHead>}
              <TableHead className={`${TABLE_HEAD_CLASS} w-[14%]`} scope="col">Category</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[11%]`} scope="col">Barangay</TableHead>
              {!flaggedOnly && <TableHead className={`${TABLE_HEAD_CLASS} w-[5%] text-center`} scope="col">Office</TableHead>}
              {!flaggedOnly && <TableHead className={`${TABLE_HEAD_CLASS} w-[8%] text-center`} scope="col">Op. Priority</TableHead>}
              <TableHead className={`${TABLE_HEAD_CLASS} w-[11%]`} scope="col">Acknowledgment</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[8%] text-center`} scope="col">Intake State</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[12%]`} scope="col">Next step</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} w-[9%]`} scope="col">Submitted</TableHead>
              <TableHead className={`${TABLE_HEAD_CLASS} ${flaggedOnly ? "w-20" : "w-14"} text-center`} scope="col"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reports.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell className="p-0" colSpan={columns}>
                  {scoped.length === 0
                    ? <EmptyState title={flaggedOnly ? "No flagged reports." : "No incoming reports yet."} />
                    : <EmptyState description="Try widening your search or clearing filters." icon={SearchXIcon} title="No reports match this filter." />}
                </TableCell>
              </TableRow>
            ) : (
              reports.slice(offset, offset + pageSize).map((report) => {
                const href = `/admin/focal/intake/${report.reportId}`;
                return (
                  <TableRow className="h-12 hover:bg-muted/40" key={report.reportId}>
                    <TableCell className="py-1.5">
                      <Link className="block truncate font-medium tabular-nums hover:text-primary hover:underline" href={href}>{report.reportReference}</Link>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-mono tabular-nums">{report.ticketReference}</span>
                        {!flaggedOnly && report.flags.length > 0 && (
                          <Hint label={report.flags.map(flagLabel).join(", ")}>
                            <span aria-label={`Flags: ${report.flags.map(flagLabel).join(", ")}`} className="inline-flex items-center gap-0.5 text-warning-ink" role="img" tabIndex={0}>
                              <ShieldAlertIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                              <span className="font-mono tabular-nums">{report.flags.length}</span>
                            </span>
                          </Hint>
                        )}
                      </span>
                    </TableCell>
                    {flaggedOnly && <TableCell className="py-1.5"><FlagsCell flags={report.flags} /></TableCell>}
                    <TableCell className="py-1.5"><CategoryLabel category={report.category} /></TableCell>
                    <TableCell className="py-1.5"><span className="block truncate" title={report.barangayName}>{report.barangayName}</span></TableCell>
                    {!flaggedOnly && <TableCell className="py-1.5 text-center font-mono text-[11px] text-muted-foreground">{report.routedOffice}</TableCell>}
                    {!flaggedOnly && <TableCell className="py-1.5 text-center font-mono font-semibold tabular-nums">{priorityText(report.operationalPriority)}</TableCell>}
                    <TableCell className="py-1.5"><AckStatus acknowledgedAt={report.acknowledgedAt} open={focalNextStep(report).kind !== "closed" && focalNextStep(report).kind !== "merged"} /></TableCell>
                    <TableCell className="py-1.5 text-center"><IntakeStatePill state={report.intakeState} /></TableCell>
                    <TableCell className="py-1.5 whitespace-normal"><NextStepBadge step={focalNextStep(report)} /></TableCell>
                    <TableCell className="py-1.5"><SubmittedCell at={report.submittedAt} /></TableCell>
                    <TableCell className="py-1.5">
                      <span className="flex items-center justify-center gap-0.5">
                        {flaggedOnly && (
                          <Hint label="Review signals">
                            <Button aria-label={`Review signals for ${report.reportReference}`} className="size-7 text-muted-foreground hover:text-foreground max-md:size-10" onClick={() => setReviewing(report)} size="icon" variant="ghost">
                              <PanelRightOpenIcon aria-hidden="true" className="size-4" strokeWidth={1.75} />
                            </Button>
                          </Hint>
                        )}
                        <Hint label="Open report">
                          <Button asChild className="size-7 text-muted-foreground hover:text-foreground max-md:size-10" size="icon" variant="ghost">
                            <Link aria-label={`Review ${report.reportReference}`} href={href}><ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={1.75} /></Link>
                          </Button>
                        </Hint>
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        <IntakePager
          label="Intake queue pages"
          noun="reports"
          onPage={setPage}
          onPageSize={(size) => { setPageSize(size); setPage(1); }}
          page={currentPage}
          pageSize={pageSize}
          pageSizes={PAGE_SIZES}
          total={reports.length}
        />
      </div>

      <FocalFlagDrawer onOpenChange={(open) => { if (!open) setReviewing(null); }} report={reviewing} />
    </div>
  );
}
