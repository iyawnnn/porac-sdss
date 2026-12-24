"use client";

import { ArrowUpDownIcon, Columns3Icon, RotateCcwIcon, SearchIcon } from "lucide-react";
import { Hint } from "@/components/ui/tooltip";
import type { TicketSort } from "@/lib/types/admin-ticket-constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FilterChipStrip, type FilterChip } from "../../shared/FilterChipStrip";
import {
  HIDEABLE_QUEUE_COLUMNS,
  isColumnVisible,
  type QueueColumnKey,
  type QueueColumnVisibility,
} from "./columns";
import { QueueFiltersPopover, type QueueFilterValues } from "./QueueFiltersPopover";

export type { FilterChip };

// Sort options are exactly what TicketsService.parseTicketQuery accepts.
// Operational Priority (priority_index — the administrative queue
// recommendation) is the default. The two Hazard Urgency sorts were retired in
// manuscript revision Phase 1, step 4.
const SORT_LABELS: Record<TicketSort, string> = {
  op_priority_desc: "Operational Priority: High to Low",
  op_priority_asc: "Operational Priority: Low to High",
  newest: "Newest first",
};

// The trigger's shorter wording keeps the toolbar on one line with filters active; the menu
// keeps the full names.
const SORT_TRIGGER_LABELS: Record<TicketSort, string> = {
  op_priority_desc: "Priority: High to Low",
  op_priority_asc: "Priority: Low to High",
  newest: "Newest first",
};

interface Barangay {
  id: number;
  name: string;
}

export function QueueToolbar({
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
  sort,
  onSortChange,
  columnVisibility,
  onToggleColumn,
}: {
  searchInput: string;
  onSearchInput: (value: string) => void;
  filters: QueueFilterValues;
  filterChips: FilterChip[];
  activeFilterCount: number;
  barangays: Barangay[];
  isSystemAdmin: boolean;
  sessionOffice?: string;
  onFilterChange: (patch: Partial<QueueFilterValues>) => void;
  onRemoveChip: (key: string) => void;
  onClearAll: () => void;
  sort: TicketSort;
  onSortChange: (sort: TicketSort) => void;
  columnVisibility: QueueColumnVisibility;
  onToggleColumn: (key: QueueColumnKey) => void;
}) {
  // Office is a column only for an account that can see more than one office.
  const hideableColumns = HIDEABLE_QUEUE_COLUMNS.filter((c) => c.key !== "office" || isSystemAdmin);
  return (
    <div className="flex flex-wrap items-center gap-2.5 border-b border-border px-3.5 py-2.5">
      <div className="relative w-full max-w-[340px] min-w-40 flex-1 max-md:max-w-none max-md:basis-full">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          aria-label="Search tickets"
          className="h-10 bg-card pl-8 text-[13px] md:h-8"
          onChange={(e) => onSearchInput(e.target.value)}
          placeholder="Ticket ID, title or barangay"
          type="search"
          value={searchInput}
        />
      </div>

      <QueueFiltersPopover
        activeCount={activeFilterCount}
        barangays={barangays}
        isSystemAdmin={isSystemAdmin}
        onChange={onFilterChange}
        sessionOffice={sessionOffice}
        values={filters}
      />

      {/* Same order as Flagged Reports: Reset sits right beside Filters, then the chips. */}
      {activeFilterCount > 0 && (
        <Button className="h-10 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground md:h-8" onClick={onClearAll} size="sm" variant="ghost">
          <RotateCcwIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
          Reset filters
        </Button>
      )}

      <FilterChipStrip chips={filterChips} onRemove={onRemoveChip} />

      <div className="ml-auto flex items-center gap-1.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button aria-label="Sort tickets" className="h-10 gap-1.5 bg-card px-2.5 text-[13px] font-normal md:h-8" size="sm" variant="outline">
              <ArrowUpDownIcon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              {SORT_TRIGGER_LABELS[sort]}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuRadioGroup onValueChange={(v) => onSortChange(v as TicketSort)} value={sort}>
              {(Object.keys(SORT_LABELS) as TicketSort[]).map((key) => (
                <DropdownMenuRadioItem key={key} value={key}>
                  {SORT_LABELS[key]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Columns only shape the desktop table; the phone list has none. */}
        <DropdownMenu>
          <Hint label="Show or hide columns">
            <DropdownMenuTrigger asChild>
              <Button aria-label="Choose columns" className="size-8 bg-card max-md:hidden" size="icon" variant="outline">
              <Columns3Icon aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              </Button>
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>Columns</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {hideableColumns.map((column) => (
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
