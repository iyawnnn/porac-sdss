"use client";

import { FilterIcon, LayersIcon, XIcon } from "lucide-react";
import { getCategoryMarkerSpec } from "@/lib/gis/categoryMarker";
import { TICKET_CATEGORIES, TICKET_STATUSES } from "@/lib/types/admin-ticket-constants";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

// The Hazard Urgency filter was removed in manuscript revision Phase 1, step 5,
// matching the Ticket Queue (step 4). An old ?urgency= link is ignored by
// app/admin/map/page.tsx's parseMapFilters.
export interface MapFilterState { search: string; category: string; barangayName: string; status: string; }
export const EMPTY_MAP_FILTERS: MapFilterState = { search: "", category: "", barangayName: "", status: "" };
function countActive(filters: MapFilterState): number { return Object.values(filters).filter((value) => value !== "").length; }

function FilterControls({ filters, onChange, barangayOptions }: { filters: MapFilterState; onChange: (patch: Partial<MapFilterState>) => void; barangayOptions: string[] }) {
  const categorySpec = filters.category ? getCategoryMarkerSpec(filters.category) : null;
  const CategoryIcon = categorySpec?.icon ?? LayersIcon;
  return (
    <div className="flex flex-col gap-2">
      <Input
        aria-label="Search tickets on the map"
        onChange={(event) => onChange({ search: event.target.value })}
        placeholder="Search title, barangay…"
        type="search"
        value={filters.search}
      />
      <Select onValueChange={(value) => onChange({ category: value === "all" ? "" : value })} value={filters.category || "all"}>
        <SelectTrigger aria-label="Category" className="w-full justify-start [&>svg:last-child]:ml-auto [&_.filter-option-icon]:hidden">
          <CategoryIcon aria-hidden="true" className="size-4 shrink-0" style={categorySpec ? { color: categorySpec.color } : undefined} />
          <SelectValue placeholder="All categories" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all"><LayersIcon aria-hidden="true" className="filter-option-icon" />All categories</SelectItem>
          {TICKET_CATEGORIES.map((category) => {
            const { icon: Icon, color } = getCategoryMarkerSpec(category);
            return <SelectItem key={category} value={category}><Icon aria-hidden="true" className="filter-option-icon" style={{ color }} />{category}</SelectItem>;
          })}
        </SelectContent>
      </Select>
      <Select onValueChange={(value) => onChange({ barangayName: value === "all" ? "" : value })} value={filters.barangayName || "all"}>
        <SelectTrigger aria-label="Barangay" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All barangays</SelectItem>
          {barangayOptions.map((barangay) => <SelectItem key={barangay} value={barangay}>{barangay}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select onValueChange={(value) => onChange({ status: value === "all" ? "" : value })} value={filters.status || "all"}>
        <SelectTrigger aria-label="Status" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All statuses</SelectItem>
          {TICKET_STATUSES.map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function MapFilterBar({ filters, onChange, onReset, barangayOptions }: { filters: MapFilterState; onChange: (patch: Partial<MapFilterState>) => void; onReset: () => void; barangayOptions: string[] }) {
  const isMobile = useIsMobile();
  const activeCount = countActive(filters);
  const trigger = (
    <Button className="h-11 bg-card shadow-sm md:h-9" variant="outline">
      <FilterIcon aria-hidden="true" />
      Filters{activeCount > 0 && <span className="text-xs text-muted-foreground tabular-nums">({activeCount})</span>}
    </Button>
  );
  const body = <>
    <FilterControls barangayOptions={barangayOptions} filters={filters} onChange={onChange} />
    {activeCount > 0 && <Button className="self-start" onClick={onReset} size="sm" variant="ghost"><XIcon aria-hidden="true" />Reset filters</Button>}
  </>;

  if (isMobile) {
    return (
      <Sheet>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent aria-describedby={undefined} className="gap-0 rounded-t-2xl" side="bottom">
          <SheetHeader className="border-b border-border"><SheetTitle>Map Filters</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-2 [&_[role=combobox]]:h-11! [&_button]:min-h-10 [&_input]:h-11 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{body}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="flex w-72 flex-col gap-2" sideOffset={6}>{body}</PopoverContent>
    </Popover>
  );
}
