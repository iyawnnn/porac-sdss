"use client";

import { useState, type ReactNode } from "react";
import { CheckIcon, ChevronsUpDownIcon, LayersIcon, MapPinIcon, XIcon } from "lucide-react";
import { getCategoryMarkerSpec } from "@/lib/gis/categoryMarker";
import { TICKET_CATEGORIES, TICKET_STATUSES } from "@/lib/types/admin-ticket-constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MAP_GLASS } from "./MapControls";

// The Hazard Urgency filter was removed in manuscript revision Phase 1, step 5,
// matching the Ticket Queue (step 4). An old ?urgency= link is ignored by
// app/admin/map/page.tsx's parseMapFilters.
export interface MapFilterState { search: string; category: string; barangayName: string; status: string; }
export const EMPTY_MAP_FILTERS: MapFilterState = { search: "", category: "", barangayName: "", status: "" };
// Search sits on the toolbar in plain sight; the Filters button counts the panel's own filters.
export function countPanelFilters(filters: MapFilterState): number {
  return [filters.category, filters.status, filters.barangayName].filter((value) => value !== "").length;
}

interface PanelProps {
  filters: MapFilterState;
  onChange: (patch: Partial<MapFilterState>) => void;
  onReset: () => void;
  barangayOptions: string[];
}

// Desktop: a panel that slides out under the toolbar, inside the map. Phones: a bottom sheet.
export function MapFilterPanel({ open, onOpenChange, isMobile, ...props }: PanelProps & { open: boolean; onOpenChange: (open: boolean) => void; isMobile: boolean }) {
  const active = countPanelFilters(props.filters) > 0 || props.filters.search !== "";
  const reset = active && (
    <Button className="h-8 px-2 text-xs" onClick={props.onReset} size="sm" variant="ghost">
      Reset filters
    </Button>
  );

  if (isMobile) {
    return (
      <Sheet onOpenChange={onOpenChange} open={open}>
        <SheetContent aria-describedby={undefined} className="max-h-[85dvh] gap-0 rounded-t-2xl" side="bottom">
          <SheetHeader className="flex-row items-center gap-2 border-b border-border pr-12">
            <SheetTitle className="flex-1">Map Filters</SheetTitle>
            {reset}
          </SheetHeader>
          <div className="overflow-y-auto px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_[role=combobox]]:h-11!">
            <FilterGroups {...props} />
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  if (!open) return null;
  return (
    <section
      aria-labelledby="map-filters-heading"
      className={cn(MAP_GLASS, "flex max-h-full w-80 flex-col overflow-hidden rounded-xl bg-card/95 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-left-2")}
      id="map-filters"
    >
      <header className="flex min-h-11 items-center gap-1 border-b border-border py-1 pr-1.5 pl-4">
        <h2 className="flex-1 text-sm font-medium" id="map-filters-heading">
          Filters
        </h2>
        {reset}
        <Button aria-label="Close filters" className="size-8" onClick={() => onOpenChange(false)} size="icon" variant="ghost">
          <XIcon aria-hidden="true" className="size-4" />
        </Button>
      </header>
      <div className="min-h-0 overflow-y-auto p-4">
        <FilterGroups {...props} />
      </div>
    </section>
  );
}

function FilterGroups({ filters, onChange, barangayOptions }: PanelProps) {
  const categorySpec = filters.category ? getCategoryMarkerSpec(filters.category) : null;
  const CategoryIcon = categorySpec?.icon ?? LayersIcon;
  return (
    <div className="flex flex-col gap-5">
      <Group title="Ticket">
        <Field label="Category">
          <SearchableSelect
            emptyText="No category matches."
            icon={<CategoryIcon aria-hidden="true" className="size-4 shrink-0" style={categorySpec ? { color: categorySpec.color } : { color: "var(--muted-foreground)" }} />}
            label="Category"
            onChange={(category) => onChange({ category })}
            options={TICKET_CATEGORIES.map((category) => {
              const { icon: Icon, color } = getCategoryMarkerSpec(category);
              return { value: category, icon: <Icon aria-hidden="true" className="size-4 shrink-0" style={{ color }} /> };
            })}
            placeholder="All categories"
            searchPlaceholder="Search categories…"
            value={filters.category}
          />
        </Field>
        <Field label="Status">
          <Select onValueChange={(value) => onChange({ status: value === "all" ? "" : value })} value={filters.status || "all"}>
            <SelectTrigger aria-label="Status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {TICKET_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {status}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </Group>
      <Group title="Location">
        <Field label="Barangay">
          <SearchableSelect
            emptyText="No barangay matches."
            icon={<MapPinIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
            label="Barangay"
            onChange={(barangayName) => onChange({ barangayName })}
            options={barangayOptions.map((name) => ({ value: name }))}
            placeholder="All barangays"
            searchPlaceholder="Search barangays…"
            value={filters.barangayName}
          />
        </Field>
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2.5 text-[10px] font-bold tracking-[0.09em] text-muted-foreground uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span aria-hidden="true" className="text-xs font-medium">
        {label}
      </span>
      {children}
    </div>
  );
}

// A select with a search box: the trigger reads the current choice ("All …" when none) and the
// list filters as you type. Choosing the current value again keeps it.
function SearchableSelect({
  label,
  value,
  placeholder,
  searchPlaceholder,
  emptyText,
  options,
  icon,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  options: { value: string; icon?: ReactNode }[];
  icon: ReactNode;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const choose = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button aria-expanded={open} aria-label={label} className="w-full justify-start gap-2 px-3 font-normal" role="combobox" type="button" variant="outline">
          {icon}
          <span className={cn("min-w-0 flex-1 truncate text-left", !value && "text-muted-foreground")}>{value || placeholder}</span>
          <ChevronsUpDownIcon aria-hidden="true" className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        <Command>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList className="max-h-[min(18rem,45vh)]">
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              <CommandItem onSelect={() => choose("")} value={`__all ${placeholder}`}>
                <CheckIcon aria-hidden="true" className={cn("size-4", value ? "opacity-0" : "opacity-100")} />
                {placeholder}
              </CommandItem>
              {options.map((option) => (
                <CommandItem key={option.value} onSelect={() => choose(option.value)} value={option.value}>
                  <CheckIcon aria-hidden="true" className={cn("size-4", option.value === value ? "opacity-100" : "opacity-0")} />
                  {option.icon}
                  <span className="min-w-0 flex-1 leading-snug">{option.value}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
