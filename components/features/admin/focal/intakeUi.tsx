"use client";

import { useState } from "react";
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronsUpDownIcon } from "lucide-react";
import { getCategoryMarkerSpec, glyphColor } from "@/lib/gis/category-spec";
import { INTAKE_STATES, type IntakeState } from "@/lib/types/admin-focal-intake";
import type { FocalNextStep } from "@/lib/utils/focal-next-step";
import { StatusPill } from "@/components/features/admin/shared/StatusPill";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export { INTAKE_STATES };

// Intake states are Focal monitoring steps, never ticket statuses, so they use their own tints.
const INTAKE_STATE_CLASS: Record<IntakeState, string> = {
  New: "bg-info-tint text-info-ink",
  Acknowledged: "bg-muted text-foreground",
  Screened: "bg-status-resolved-tint text-status-resolved-ink",
  Forwarded: "border border-border text-muted-foreground",
  Escalated: "border border-border text-muted-foreground",
};

export function IntakeStatePill({ state }: { state: IntakeState }) {
  return (
    <span className={cn("inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium whitespace-nowrap", INTAKE_STATE_CLASS[state])}>
      {state}
    </span>
  );
}

// Acknowledgment belongs to the ticket and is separate from both intake state and ticket status.
// "Pending" only while the ticket is open; on a closed or merged ticket nothing is due.
export function AckStatus({ acknowledgedAt, open = true }: { acknowledgedAt: string | null; open?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap">
      <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", acknowledgedAt ? "bg-status-resolved-dot" : open ? "bg-info-ink" : "bg-muted-foreground/50")} />
      <span className={cn(!acknowledgedAt && !open && "text-muted-foreground")}>{acknowledgedAt ? "Acknowledged" : open ? "Pending" : "Not acknowledged"}</span>
    </span>
  );
}

export function CategoryLabel({ category, className }: { category: string; className?: string }) {
  const { icon: Icon, color } = getCategoryMarkerSpec(category);
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-md" style={{ background: color }}>
        <Icon color={glyphColor(color)} size={13} strokeWidth={2.25} />
      </span>
      <span className="line-clamp-2 text-[13px] leading-4 whitespace-normal" title={category}>{category}</span>
    </span>
  );
}

export function submittedAgo(at: string): string {
  const hours = (Date.now() - new Date(at).getTime()) / 3_600_000;
  if (hours < 1) return "under an hour ago";
  if (hours < 24) return `${Math.floor(hours)}h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function SubmittedCell({ at }: { at: string }) {
  return (
    <span className="block tabular-nums">
      <span className="block text-xs">{new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
      <span className="block text-[11px] text-muted-foreground">{submittedAgo(at)}</span>
    </span>
  );
}

export function priorityText(priority: number | null): string {
  return priority === null ? "—" : `${priority}/100`;
}

function pageNumbers(current: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const keep = [...new Set([1, total, current - 1, current, current + 1])].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  return keep.flatMap((p, i) => (i > 0 && p - keep[i - 1] > 1 ? ["gap" as const, p] : [p]));
}

// The Ticket Queue's footer pager (QueuePagination), without its keyboard legend.
export function IntakePager({ label, noun, total, page, pageSize, pageSizes, onPage, onPageSize }: {
  label: string;
  noun: string;
  total: number;
  page: number;
  pageSize: number;
  pageSizes: readonly number[];
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border bg-muted/50 px-4 py-2">
      <span aria-live="polite" className="text-xs text-muted-foreground">
        {total === 0 ? `No ${noun}` : (
          <>Showing <span className="font-mono text-foreground tabular-nums">{from}&ndash;{Math.min(page * pageSize, total)}</span> of <span className="font-mono text-foreground tabular-nums">{total.toLocaleString()}</span> {noun}</>
        )}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-border bg-card px-2 text-xs transition-colors hover:bg-muted max-md:h-10" type="button">
              {pageSize} / page
              <ChevronDownIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-32">
            <DropdownMenuRadioGroup onValueChange={(v) => onPageSize(Number(v))} value={String(pageSize)}>
              {pageSizes.map((size) => <DropdownMenuRadioItem key={size} value={String(size)}>{size} / page</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <nav aria-label={label} className="flex items-center gap-0.5">
          <PagerButton disabled={page <= 1} label="Previous page" onClick={() => onPage(page - 1)}><ChevronLeftIcon aria-hidden="true" className="size-4" strokeWidth={1.75} /></PagerButton>
          {pageNumbers(page, lastPage).map((entry, i) => entry === "gap" ? (
            <span aria-hidden="true" className="flex size-7 items-center justify-center text-xs text-muted-foreground" key={`gap-${i}`}>&hellip;</span>
          ) : (
            <button
              aria-current={entry === page ? "page" : undefined}
              className={cn("flex size-7 items-center justify-center rounded-lg font-mono text-xs tabular-nums transition-colors max-md:size-10", entry === page ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
              key={entry}
              onClick={() => onPage(entry)}
              type="button"
            >
              {entry}
            </button>
          ))}
          <PagerButton disabled={page >= lastPage} label="Next page" onClick={() => onPage(page + 1)}><ChevronRightIcon aria-hidden="true" className="size-4" strokeWidth={1.75} /></PagerButton>
        </nav>
      </div>
    </div>
  );
}

function PagerButton({ disabled, label, onClick, children }: { disabled: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Hint label={label}>
      <button aria-label={label} className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 max-md:size-10" disabled={disabled} onClick={onClick} type="button">
        {children}
      </button>
    </Hint>
  );
}

// Same field shell as the Ticket Queue's Filters popover.
export function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p aria-hidden="true" className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

// Same searchable select as the Activity Log's toolbar filters.
export function SearchableSelect({ label, value, allLabel, searchPlaceholder, options, onChange }: {
  label: string; value: string; allLabel: string; searchPlaceholder: string; options: string[]; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const choose = (next: string) => { onChange(next); setOpen(false); };
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button aria-expanded={open} aria-label={label} role="combobox" type="button" variant="outline"
          className={cn("h-8 w-full justify-start gap-2 bg-card px-2.5 text-[13px] font-normal max-md:h-10", value && "border-[var(--brand-border)] bg-[var(--brand-subtle)] text-primary")}>
          <span className={cn("min-w-0 flex-1 truncate text-left", !value && "text-muted-foreground")}>{value || allLabel}</span>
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
                <CommandItem key={option} onSelect={() => choose(option)} value={option}>
                  <CheckIcon aria-hidden="true" className={cn("size-4", option === value ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1 leading-snug">{option}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const STEP_HINT: Record<FocalNextStep["kind"], string> = {
  todo: "Still needed from Focal",
  complete: "Acknowledged and screened; the ticket itself may still be open",
  closed: "Ticket closed; no intake action is needed",
  merged: "Read-only history",
};

// One rule for every surface (lib/utils/focal-next-step.ts). A closed ticket shows its own status
// pill, so it never reads as the intake being complete.
export function NextStepBadge({ step }: { step: FocalNextStep }) {
  const hint = step.kind === "merged" ? `Merged into Ticket #${step.intoTicketId}; read-only history` : STEP_HINT[step.kind];
  if (step.kind === "closed") return <span title={hint}><StatusPill status={step.label} /></span>;
  return (
    <span
      className={cn(
        "inline-flex min-h-5 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] leading-tight font-medium",
        step.kind === "todo" && "bg-info-tint text-info-ink",
        step.kind === "complete" && "text-status-resolved-ink",
        step.kind === "merged" && "border border-border text-muted-foreground",
      )}
      title={hint}
    >
      {step.kind === "complete" && <CheckIcon aria-hidden="true" className="size-3" strokeWidth={2.5} />}
      {step.label}
    </span>
  );
}
