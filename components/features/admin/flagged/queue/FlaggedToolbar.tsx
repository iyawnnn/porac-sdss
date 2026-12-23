"use client";

import { Columns3Icon, RotateCcwIcon, SearchIcon, XIcon } from "lucide-react";
import { Hint } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  HIDEABLE_FLAGGED_COLUMNS,
  isColumnVisible,
  type FlaggedColumnKey,
  type FlaggedColumnVisibility,
} from "./columns";
import { FlaggedFiltersPopover, type FlaggedFilterValues } from "./FlaggedFiltersPopover";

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
// "+N more", so a long filter set never takes over the toolbar.
const INLINE_CHIP_LIMIT = 3;

interface Barangay {
  id: number;
  name: string;
}

// There is deliberately no sort control here, unlike the Ticket Queue's.
// GET /admin/moderation has one ORDER BY (r.created_at DESC) and accepts no
// sort param, so a picker would either do nothing or imply an ordering the
// server cannot produce. The Ticket Queue offers one because parseTicketQuery
// actually parses it.
export function FlaggedToolbar({
  searchInput,
  onSearchInput,
  filters,
  filterChips,
  activeFilterCount,
  barangays,
  isSystemAdmin,
  sessionOffice,
  onFilterChange,
  onRemoveChip,
  onClearAll,
  columnVisibility,
  onToggleColumn,
}: {
  searchInput: string;
  onSearchInput: (value: string) => void;
  filters: FlaggedFilterValues;
  filterChips: FilterChip[];
  activeFilterCount: number;
  barangays: Barangay[];
  isSystemAdmin: boolean;
  sessionOffice?: string;
  onFilterChange: (patch: Partial<FlaggedFilterValues>) => void;
  onRemoveChip: (key: string) => void;
  onClearAll: () => void;
  columnVisibility: FlaggedColumnVisibility;
  onToggleColumn: (key: FlaggedColumnKey) => void;
}) {
  const inlineChips = filterChips.length > INLINE_CHIP_LIMIT ? filterChips.slice(0, INLINE_CHIP_LIMIT - 1) : filterChips;
  const foldedChips = filterChips.slice(inlineChips.length);
  return (
    <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-2.5">
      <div className="relative w-full max-w-[340px] min-w-[200px] flex-1 max-md:max-w-none max-md:basis-full">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          aria-label="Search flagged reports"
          className="h-10 bg-card pl-8 text-[13px] md:h-8"
          onChange={(e) => onSearchInput(e.target.value)}
          placeholder="Title or citizen name"
          type="search"
          value={searchInput}
        />
      </div>

      <FlaggedFiltersPopover
        activeCount={activeFilterCount}
        barangays={barangays}
        isSystemAdmin={isSystemAdmin}
        onChange={onFilterChange}
        sessionOffice={sessionOffice}
        values={filters}
      />

      {activeFilterCount > 0 && (
        <Button className="h-10 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground md:h-8" onClick={onClearAll} size="sm" variant="ghost">
          <RotateCcwIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
          Reset filters
        </Button>
      )}

      {/* Chips name what the collapsed popover is doing; each one removes its own filter. */}
      {filterChips.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {inlineChips.map((chip) => (
            <FilterChipButton chip={chip} key={chip.key} onRemove={onRemoveChip} />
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
                  <FilterChipButton chip={chip} key={chip.key} onRemove={onRemoveChip} />
                ))}
              </PopoverContent>
            </Popover>
          )}
        </div>
      )}

      {/* Columns only shape the desktop table; the phone list has none. */}
      <div className="ml-auto flex items-center gap-1.5 max-md:hidden">
        <DropdownMenu>
          <Hint label="Show or hide columns">
            <DropdownMenuTrigger asChild>
              <Button aria-label="Choose columns" className="size-10 bg-card md:size-8" size="icon" variant="outline">
              <Columns3Icon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              </Button>
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>Columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {HIDEABLE_FLAGGED_COLUMNS.map((column) => (
              <DropdownMenuCheckboxItem
                checked={isColumnVisible(columnVisibility, column.key)}
                key={column.key}
                onCheckedChange={() => onToggleColumn(column.key)}
                onSelect={(e) => e.preventDefault()}
              >
                {column.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

      </div>
    </div>
  );
}
