"use client";

import { XIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface FilterChip {
  key: string;
  label: string;
}

// A dismissable chip: "Category:" muted, the value cut to fit with the full label on hover.
// The accessible name keeps the whole label.
function FilterChipButton({ chip, onRemove }: { chip: FilterChip; onRemove: (key: string) => void }) {
  const split = chip.label.indexOf(": ");
  return (
    <button
      className="inline-flex h-7 max-w-56 items-center gap-1 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-subtle)] pr-2 pl-2.5 text-xs font-medium whitespace-nowrap text-primary transition-colors hover:border-primary"
      onClick={() => onRemove(chip.key)}
      title={chip.label}
      type="button"
    >
      {split > 0 ? (
        <>
          <span className="shrink-0 font-normal text-primary/75">{chip.label.slice(0, split + 1)}</span>{" "}
          <span className="min-w-0 truncate">{chip.label.slice(split + 2)}</span>
        </>
      ) : (
        <span className="min-w-0 truncate">{chip.label}</span>
      )}
      <XIcon aria-hidden="true" className="ml-0.5 size-3 shrink-0" strokeWidth={2} />
      <span className="sr-only">Remove filter</span>
    </button>
  );
}

// Up to three chips sit in the toolbar; past that the first two stay and the rest fold into
// "+N more", so a long filter set never takes over the toolbar. Shared by the Flagged Reports
// and Ticket Queue toolbars; callers order chips most specific first.
const INLINE_CHIP_LIMIT = 3;

export function FilterChipStrip({ chips, onRemove }: { chips: FilterChip[]; onRemove: (key: string) => void }) {
  if (chips.length === 0) return null;
  const inlineChips = chips.length > INLINE_CHIP_LIMIT ? chips.slice(0, INLINE_CHIP_LIMIT - 1) : chips;
  const foldedChips = chips.slice(inlineChips.length);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
      {inlineChips.map((chip) => (
        <FilterChipButton chip={chip} key={chip.key} onRemove={onRemove} />
      ))}
      {foldedChips.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              aria-label={`${foldedChips.length} more active filters`}
              className="inline-flex h-7 items-center rounded-lg border border-border px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              type="button"
            >
              +{foldedChips.length} more
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="flex w-auto max-w-72 flex-col items-start gap-1.5 p-2">
            {foldedChips.map((chip) => (
              <FilterChipButton chip={chip} key={chip.key} onRemove={onRemove} />
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
