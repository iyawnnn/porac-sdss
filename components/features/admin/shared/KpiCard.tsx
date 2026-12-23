import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Area, AreaChart } from "recharts";
import type { KpiDelta } from "@/lib/types/admin-dashboard";
import { Card } from "@/components/ui/card";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";

// KPI sparklines share one series key ("value") so the three cards can feed
// KpiCard from differently-named API fields without three near-identical
// configs — the label is generic because each card's own heading names it.
const sparklineChartConfig = { value: { label: "Recent trend", color: "var(--chart-bar-peak)" } } satisfies ChartConfig;

// What a change means for the card it sits on. Backlog counts (Active Tickets, Pending Work
// Orders) improve when they fall, so a rise reads red and a fall green. Arrival volumes (reports)
// are neither good nor bad, so they stay muted. Earlier revisions coloured by sign alone, which
// made a growing backlog read green; the owner asked for meaningful colours instead.
export type DeltaMeaning = "lower-is-better" | "neutral";

// Never colour-only (docs/design-system.md anti-patterns): the arrow glyph and the signed number
// carry the direction independently of hue.
export function DeltaIndicator({ delta, comparison = "vs 7 days ago", meaning = "neutral" }: { delta: KpiDelta | null | undefined; comparison?: string; meaning?: DeltaMeaning }) {
  if (!delta) return null;

  const { changeAbs, changePct } = delta;
  const rising = changeAbs > 0;
  const flat = changeAbs === 0;
  const tone = flat || meaning === "neutral" ? "var(--delta-flat)" : rising ? "var(--delta-down)" : "var(--delta-up)";
  // changePct is null when the baseline was 0 — "+infinity%" helps nobody,
  // so fall back to the absolute change, which is always well defined.
  const magnitude = changePct === null
    ? `${rising ? "+" : ""}${changeAbs.toLocaleString()}`
    : `${changePct > 0 ? "+" : ""}${changePct.toFixed(1)}%`;
  const Arrow = rising ? ArrowUpRight : ArrowDownRight;

  // The qualifier is a constant label, never tinted; only the arrow and figure carry the tone.
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1 text-xs tabular-nums">
      <span className="flex items-center gap-0.5 font-medium" style={{ color: tone }}>
        {!flat && <Arrow aria-hidden="true" className="size-3.5 shrink-0" />}
        {magnitude}
      </span>
      <span className="text-muted-foreground">{comparison}</span>
    </span>
  );
}

export function KpiCard({ label, value, sparkline, delta, comparison, meaning }: { label: string; value: string; sparkline?: { date: string; value: number }[]; delta?: KpiDelta | null; comparison?: string; meaning?: DeltaMeaning }) {
  return (
    <Card className="gap-1 p-4">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-2xl font-semibold tabular-nums">{value}</p>
          <DeltaIndicator comparison={comparison} delta={delta} meaning={meaning} />
        </div>
        {sparkline && sparkline.length > 0 && (
          <ChartContainer aria-hidden="true" className="h-9 w-20 shrink-0" config={sparklineChartConfig}>
            <AreaChart data={sparkline} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
              <Area dataKey="value" dot={false} fill="var(--chart-bar-peak)" fillOpacity={0.08} isAnimationActive={false} stroke="var(--chart-bar-peak)" strokeWidth={1.5} type="monotone" />
            </AreaChart>
          </ChartContainer>
        )}
      </div>
    </Card>
  );
}
