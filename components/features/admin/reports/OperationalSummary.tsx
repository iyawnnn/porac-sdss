"use client";

import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { AlertCircleIcon, InfoIcon, PrinterIcon, RotateCwIcon } from "lucide-react";
import type { WorkOrderPerformanceCounts } from "@/lib/types/admin-work-orders";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Hint } from "@/components/ui/tooltip";

interface SummaryCounts {
  activeTickets: number;
  pending: number;
  inProgress: number;
  overdue: number;
  completedThisWeek: number;
}

// The same definitions the Dashboard used, read from two cheap endpoints instead of the full
// dashboard (whose trend queries took ~17 s): the active Ticket Queue total (Reported, Under
// Review, In Progress; merged tickets excluded) and WorkOrdersService.getOfficePerformanceCounts,
// both clamped to the session's office by the API.
async function loadCounts(): Promise<SummaryCounts> {
  const [tickets, workOrders] = await Promise.all([
    fetch("/api/admin/tickets?status=active&limit=10"),
    fetch("/api/admin/work-orders?limit=10"),
  ]);
  if (!tickets.ok || !workOrders.ok) throw new Error(`Request failed (${tickets.ok ? workOrders.status : tickets.status})`);
  const { total } = (await tickets.json()) as { total: number };
  const { kpis } = (await workOrders.json()) as { kpis: WorkOrderPerformanceCounts };
  return {
    activeTickets: total,
    pending: kpis.pendingWorkOrders,
    inProgress: kpis.inProgressWorkOrders,
    overdue: kpis.overdueWorkOrders,
    completedThisWeek: kpis.completedWorkOrdersThisWeek,
  };
}

const GENERATED = new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Manila" });

export function OperationalSummary({ office, adminName, municipalityName }: { office: string; adminName: string; municipalityName: string }) {
  const [counts, setCounts] = useState<SummaryCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatedAt, setGeneratedAt] = useState<Date | null>(null);

  const fetchCounts = useCallback(() => {
    loadCounts()
      .then((next) => {
        setCounts(next);
        setGeneratedAt(new Date());
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load the summary."));
  }, []);
  useEffect(fetchCounts, [fetchCounts]);

  function retry() {
    setError(null);
    setCounts(null);
    fetchCounts();
  }

  function print() {
    flushSync(() => setGeneratedAt(new Date()));
    window.print();
  }

  const kpis = counts && [
    { label: "Active Tickets", value: counts.activeTickets, hint: "Reported, Under Review or In Progress." },
    {
      label: "Outstanding Work Orders",
      value: counts.pending + counts.inProgress,
      detail: `${counts.pending.toLocaleString()} pending · ${counts.inProgress.toLocaleString()} in progress`,
      hint: "Pending plus in-progress Work Orders.",
    },
    { label: "Overdue Work Orders", value: counts.overdue, hint: "Past their due date and not completed or cancelled." },
    { label: "Completed Work Orders This Week", value: counts.completedThisWeek, hint: "Completed in the last 7 days." },
  ];

  return (
    <>
      <section aria-label="Printable operational summary" className="overflow-hidden rounded-xl border border-border bg-card print:hidden">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div>
            <h2 className="text-base font-semibold">Operational Summary</h2>
            <p className="text-xs text-muted-foreground">{office} office summary</p>
          </div>
          <Button className="max-sm:h-10" disabled={!counts} onClick={print} size="sm" type="button" variant="outline">
            <PrinterIcon aria-hidden="true" />
            Print summary
          </Button>
        </header>
        {error ? (
          <div className="flex flex-wrap items-center gap-3 px-4 py-5 text-sm sm:px-5" role="alert">
            <AlertCircleIcon aria-hidden="true" className="size-4 text-danger-ink" />
            <span>The summary couldn&apos;t load. Exports below still work.</span>
            <Button onClick={retry} size="sm" type="button" variant="outline">
              <RotateCwIcon aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : (
          <dl aria-busy={!kpis} className="grid grid-cols-2 gap-px bg-border lg:grid-cols-4">
            {kpis
              ? kpis.map((kpi) => (
                  <div className="flex flex-col gap-1 bg-card px-4 py-4 sm:px-5" key={kpi.label}>
                    <dt className="flex items-center gap-1 text-xs text-muted-foreground">
                      {kpi.label}
                      <Hint label={kpi.hint}>
                        <button aria-label={`About ${kpi.label}`} className="inline-flex size-5 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none" type="button">
                          <InfoIcon aria-hidden="true" className="size-3.5" />
                        </button>
                      </Hint>
                    </dt>
                    <dd className="text-2xl font-semibold tabular-nums">{kpi.value.toLocaleString()}</dd>
                    {kpi.detail && <dd className="text-xs text-muted-foreground tabular-nums">{kpi.detail}</dd>}
                  </div>
                ))
              : Array.from({ length: 4 }, (_, i) => (
                  <div className="flex flex-col gap-2 bg-card px-4 py-4 sm:px-5" key={i}>
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="h-7 w-14" />
                  </div>
                ))}
          </dl>
        )}
      </section>

      {/* Print-only report (globals.css hides everything else while it is on the page). */}
      {counts && (
        <section className="reports-print hidden text-black print:block">
          <header className="border-b-2 border-black pb-3">
            <p className="text-sm">{municipalityName}</p>
            <h2 className="text-xl font-bold">Operational Summary</h2>
            <p className="text-sm">PORAC-SDSS</p>
          </header>
          <dl className="mt-4 grid grid-cols-3 gap-4 text-sm">
            <div><dt className="font-semibold">Office</dt><dd>{office}</dd></div>
            <div><dt className="font-semibold">Generated</dt><dd>{generatedAt ? `${GENERATED.format(generatedAt)} (Manila)` : ""}</dd></div>
            <div><dt className="font-semibold">Prepared by</dt><dd>{adminName}</dd></div>
          </dl>
          <table className="mt-6 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="py-2 pr-4 font-semibold">Metric</th>
                <th className="py-2 pr-4 text-right font-semibold">Count</th>
                <th className="py-2 font-semibold">Definition</th>
              </tr>
            </thead>
            <tbody>
              <PrintRow definition="Reported, Under Review or In Progress" label="Active tickets" value={counts.activeTickets} />
              <PrintRow
                definition={`${counts.pending.toLocaleString()} pending, ${counts.inProgress.toLocaleString()} in progress`}
                label="Outstanding work orders"
                value={counts.pending + counts.inProgress}
              />
              <PrintRow definition="Past due date, not completed or cancelled" label="Overdue work orders" value={counts.overdue} />
              <PrintRow definition="Completed in the last 7 days" label="Completed work orders this week" value={counts.completedThisWeek} />
            </tbody>
          </table>
          <p className="mt-6 text-xs">Counts cover the {office} office only and reflect the time of generation.</p>
        </section>
      )}
    </>
  );
}

function PrintRow({ label, value, definition }: { label: string; value: number; definition: string }) {
  return (
    <tr className="border-b border-neutral-300">
      <td className="py-2 pr-4">{label}</td>
      <td className="py-2 pr-4 text-right font-semibold tabular-nums">{value.toLocaleString()}</td>
      <td className="py-2">{definition}</td>
    </tr>
  );
}
