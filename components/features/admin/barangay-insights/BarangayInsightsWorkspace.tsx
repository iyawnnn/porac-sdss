"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon, ChevronsUpDownIcon, SearchIcon, SearchXIcon } from "lucide-react";
import { Hint } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import type { BarangayInsightRow, BarangayInsightsResponse } from "@/lib/types/admin-barangay-insights";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AdminErrorCard } from "../shared/AdminErrorCard";
import { EmptyState } from "../shared/EmptyState";
import { TABLE_HEAD_CLASS } from "../shared/tableHead";

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

// Numeric metric columns only — Resolved and Top Category stay unsortable
// per the issue scope. The list opens on Active, highest first, so the
// barangays needing attention lead; clearing a sort falls back to A-Z (the
// backend returns rows ORDER BY b.name ASC, and the stable sort keeps that
// order for ties). The High Urgency column was removed in manuscript revision
// Phase 1, step 6a; sort state is in-memory only.
type SortableKey = "total_tickets" | "active_tickets" | "last_activity_at";
type SortState = { key: SortableKey; direction: "asc" | "desc" };

// No recorded activity sorts as older than any real date, in both
// directions — a barangay with zero tickets never jumps to the top of a
// "most recent" sort just because -Infinity flips sign under descending.
function lastActivityValue(value: string | null): number {
  return value === null ? -Infinity : new Date(value).getTime();
}

function sortValue(row: BarangayInsightRow, key: SortableKey): number {
  return key === "last_activity_at" ? lastActivityValue(row.last_activity_at) : row[key];
}

function SortIcon({ active, direction }: { active: boolean; direction: "asc" | "desc" }) {
  if (!active) return <ChevronsUpDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground/50" />;
  return direction === "asc"
    ? <ArrowUpIcon aria-hidden="true" className="size-3.5" />
    : <ArrowDownIcon aria-hidden="true" className="size-3.5" />;
}

function SortableHead({
  label,
  sortKey,
  sort,
  onSort,
  className,
  hint,
}: {
  label: string;
  sortKey: SortableKey;
  sort: SortState | null;
  onSort: (key: SortableKey) => void;
  className?: string;
  hint?: string;
}) {
  const active = sort !== null && sort.key === sortKey;
  const button = (
    // The icon hangs outside the label so the label itself lines up with the column's values.
    <button className="relative inline-flex min-h-8 items-center rounded-sm uppercase hover:text-foreground" onClick={() => onSort(sortKey)} type="button">
      {label}
      <span className="absolute top-1/2 left-full ml-1 -translate-y-1/2"><SortIcon active={active} direction={sort?.direction ?? "desc"} /></span>
    </button>
  );
  return (
    <TableHead aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"} className={`${TABLE_HEAD_CLASS} ${className ?? ""}`}>
      {hint ? <Hint label={hint}>{button}</Hint> : button}
    </TableHead>
  );
}

const DEFAULT_SORT: SortState = { key: "active_tickets", direction: "desc" };
const TOTAL_NOTE = "Total excludes Rejected and merged-away tickets.";

// Counts read as numbers: tabular figures, and a zero steps back so the non-zero ones stand out.
function Count({ value, emphasis = false }: { value: number; emphasis?: boolean }) {
  const tone = value === 0 ? "text-muted-foreground/60" : emphasis ? "font-semibold text-foreground" : "text-foreground";
  return <span className={`tabular-nums ${tone}`}>{value.toLocaleString()}</span>;
}

// The phone list has no column headers, so its sort is a small select over the same keys.
const MOBILE_SORTS = {
  active: { label: "Most active", sort: DEFAULT_SORT },
  total: { label: "Most tickets", sort: { key: "total_tickets", direction: "desc" } },
  recent: { label: "Latest activity", sort: { key: "last_activity_at", direction: "desc" } },
  name: { label: "Name (A–Z)", sort: null },
} as const satisfies Record<string, { label: string; sort: SortState | null }>;

function mobileSortKey(sort: SortState | null): string {
  const match = Object.entries(MOBILE_SORTS).find(([, option]) =>
    option.sort === null ? sort === null : sort !== null && option.sort.key === sort.key && option.sort.direction === sort.direction,
  );
  // "" shows the placeholder for an order set from the desktop headers (e.g. Total ascending).
  return match ? match[0] : "";
}

export function BarangayInsightsWorkspace({
  initialData,
  isSystemAdmin = false,
}: {
  initialData: BarangayInsightsResponse;
  sessionOffice?: string;
  isSystemAdmin?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const [office, setOffice] = useState(initialData.office === "ALL" ? "all" : initialData.office);
  const [search, setSearch] = useState("");
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refetchNonce, setRefetchNonce] = useState(0);
  const [sort, setSort] = useState<SortState | null>(DEFAULT_SORT);
  const skipFetchRef = useRef(true);

  useEffect(() => {
    if (!isSystemAdmin) return;
    const params = new URLSearchParams();
    if (office !== "all") params.set("office", office);
    router.replace(`${pathname}${params.toString() ? `?${params.toString()}` : ""}`, { scroll: false });

    if (skipFetchRef.current) {
      skipFetchRef.current = false;
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/admin/barangay-insights${office !== "all" ? `?office=${office}` : ""}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        return res.json();
      })
      .then((json: BarangayInsightsResponse) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load barangay insights.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [office, isSystemAdmin, pathname, router, refetchNonce]);

  function retry() {
    setRefetchNonce((n) => n + 1);
  }

  // Same column again goes desc -> asc -> back to the A-Z order; a different
  // column always restarts at desc, highest values first.
  function handleSort(key: SortableKey) {
    setSort((prev) => {
      if (prev?.key !== key) return { key, direction: "desc" };
      return prev.direction === "desc" ? { key, direction: "asc" } : null;
    });
  }

  // filter() already returns a fresh array, and sort() below runs against
  // that copy — data.barangays (and its ORDER BY b.name ASC from the
  // backend) is never mutated, which is also what keeps the unsorted order
  // alphabetical.
  const filtered = useMemo(() => {
    const rows = data.barangays.filter((b) => b.barangay_name.toLowerCase().includes(search.trim().toLowerCase()));
    if (!sort) return rows;
    const dir = sort.direction === "asc" ? 1 : -1;
    return rows.sort((a, b) => (sortValue(a, sort.key) - sortValue(b, sort.key)) * dir);
  }, [data.barangays, search, sort]);

  // Only a search can empty the list: every barangay is always returned, with zero counts.
  const noResults = (
    <EmptyState
      action={<Button className="mt-1" onClick={() => setSearch("")} size="sm" variant="outline">Clear search</Button>}
      description={`No barangay names match "${search.trim()}".`}
      icon={SearchXIcon}
      title="No barangays found"
    />
  );

  const countLabel = loading
    ? "Loading barangays…"
    : error
      ? ""
      : filtered.length === data.barangays.length
        ? `${data.barangays.length} barangays`
        : `${filtered.length} of ${data.barangays.length} barangays`;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <h1 className="text-xl font-semibold tracking-tight">Barangay Insights</h1>

      <section aria-label="Barangays" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2.5">
          <div className="relative w-full max-w-[320px] min-w-[200px] flex-1 max-md:max-w-none max-md:basis-full">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search barangays"
              className="h-8 bg-card pl-8 max-md:h-10"
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search barangays"
              type="search"
              value={search}
            />
          </div>
          {isSystemAdmin && (
            <Select onValueChange={setOffice} value={office}>
              <SelectTrigger aria-label="Office" size="sm"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All offices</SelectItem>
                <SelectItem value="MEO">MEO</SelectItem>
                <SelectItem value="MDRRMO">MDRRMO</SelectItem>
              </SelectContent>
            </Select>
          )}
          <div className="md:hidden">
            <Select
              onValueChange={(key) => setSort(MOBILE_SORTS[key as keyof typeof MOBILE_SORTS].sort)}
              value={mobileSortKey(sort)}
            >
              <SelectTrigger aria-label="Sort barangays" className="h-10"><SelectValue placeholder="Custom order" /></SelectTrigger>
              <SelectContent>
                {Object.entries(MOBILE_SORTS).map(([key, option]) => (
                  <SelectItem key={key} value={key}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="ml-auto text-xs text-muted-foreground tabular-nums" role="status">{countLabel}</p>
        </div>

        {error ? (
          <div className="p-4">
            <AdminErrorCard message={error} onRetry={retry} title="Couldn't load barangay insights" />
          </div>
        ) : (
          <>
            <div className="hidden md:block">
              <Table aria-label="Ticket activity by barangay" className="min-w-[48rem] table-fixed text-[13px] [&_td]:py-2 [&_th]:h-9">
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={`${TABLE_HEAD_CLASS} w-[20%] pl-4`}>Barangay</TableHead>
                    <SortableHead className="w-[10%] text-center" hint={TOTAL_NOTE} label="Total" onSort={handleSort} sort={sort} sortKey="total_tickets" />
                    <SortableHead className="w-[10%] text-center" label="Active" onSort={handleSort} sort={sort} sortKey="active_tickets" />
                    <TableHead className={`${TABLE_HEAD_CLASS} w-[10%] text-center`}>Resolved</TableHead>
                    <TableHead className={`${TABLE_HEAD_CLASS} w-[10%] text-center`}>Rejected</TableHead>
                    <TableHead className={`${TABLE_HEAD_CLASS} pl-6`}>Top Category</TableHead>
                    <SortableHead className="w-32 pr-5 text-right" label="Last Activity" onSort={handleSort} sort={sort} sortKey="last_activity_at" />
                    <TableHead className="w-10 pr-4"><span className="sr-only">Open</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody aria-busy={loading}>
                  {loading ? (
                    <SkeletonRows />
                  ) : filtered.length === 0 ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell className="p-0" colSpan={8}>
                        {noResults}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filtered.map((b) => (
                      // The name link covers the whole row (after:inset-0), so the row is one target
                      // and keyboard focus lights the row rather than ringing the name alone.
                      <TableRow
                        className="group relative h-11 hover:bg-muted/50 has-[a:focus-visible]:bg-muted/50 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring"
                        key={b.barangay_id}
                      >
                        <TableCell className="truncate pl-4">
                          <Link
                            className="font-medium outline-none! after:absolute after:inset-0 group-hover:text-primary"
                            href={`/admin/barangay-insights/${b.barangay_id}`}
                            title={b.barangay_name}
                          >
                            {b.barangay_name}
                          </Link>
                        </TableCell>
                        <TableCell className="text-center"><Count value={b.total_tickets} /></TableCell>
                        <TableCell className="text-center"><Count emphasis value={b.active_tickets} /></TableCell>
                        <TableCell className="text-center"><Count value={b.resolved_tickets} /></TableCell>
                        <TableCell className="text-center"><Count value={b.rejected_tickets} /></TableCell>
                        <TableCell className="truncate pl-6" title={b.top_category ?? undefined}>
                          {b.top_category ?? <span className="text-muted-foreground/60">—</span>}
                        </TableCell>
                        <TableCell className="pr-5 text-right text-xs text-muted-foreground tabular-nums">{formatDate(b.last_activity_at)}</TableCell>
                        <TableCell className="pr-4 text-right">
                          <ChevronRightIcon aria-hidden="true" className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground motion-reduce:transition-none" />
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Phones: one labelled block per barangay instead of a sideways-scrolling table. */}
            <ul aria-busy={loading} aria-label="Ticket activity by barangay" className="divide-y divide-border md:hidden">
              {loading ? (
                Array.from({ length: 6 }, (_, i) => (
                  <li className="space-y-2 px-4 py-3" key={i}>
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-8 w-full" />
                  </li>
                ))
              ) : filtered.length === 0 ? (
                <li>{noResults}</li>
              ) : (
                filtered.map((b) => (
                  <li key={b.barangay_id}>
                    <Link className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50" href={`/admin/barangay-insights/${b.barangay_id}`}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{b.barangay_name}</p>
                        <dl className="mt-2 grid grid-cols-4 gap-2 text-center">
                          {([
                            ["Total", b.total_tickets, false],
                            ["Active", b.active_tickets, true],
                            ["Resolved", b.resolved_tickets, false],
                            ["Rejected", b.rejected_tickets, false],
                          ] as const).map(([label, value, emphasis]) => (
                            <div key={label}>
                              <dt className="text-[11px] text-muted-foreground">{label}</dt>
                              <dd className="text-sm"><Count emphasis={emphasis} value={value} /></dd>
                            </div>
                          ))}
                        </dl>
                        <p className="mt-2 truncate text-xs text-muted-foreground">
                          {b.top_category ?? "No tickets"}
                          {b.last_activity_at && <> &middot; {formatDate(b.last_activity_at)}</>}
                        </p>
                      </div>
                      <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => (
        <TableRow className="h-11 hover:bg-transparent" key={i}>
          {Array.from({ length: 8 }).map((__, j) => (
            <TableCell key={j}>
              <Skeleton className="h-4 w-full max-w-24" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}
