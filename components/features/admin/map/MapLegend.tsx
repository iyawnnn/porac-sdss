"use client";

import { LayersIcon } from "lucide-react";
import { TICKET_CATEGORIES } from "@/lib/types/admin-ticket-constants";
import { getCategoryMarkerSpec, glyphColor } from "@/lib/gis/categoryMarker";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

export function MapLegend({ categories = TICKET_CATEGORIES, heatmap = true }: { categories?: readonly string[]; heatmap?: boolean }) {
  const isMobile = useIsMobile();
  const trigger = <Button className="h-11 bg-card shadow-sm md:h-9" variant="outline"><LayersIcon aria-hidden="true" />Legend</Button>;
  const rows = categories.length > 0 ? (
    <ul className="p-1.5">
      {categories.map((category) => {
        const { icon: Icon, color } = getCategoryMarkerSpec(category);
        return (
          <li className="flex min-h-10 items-center gap-3 px-2.5 py-1.5 text-sm" key={category}>
            <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full" style={{ background: color }}>
              <Icon color={glyphColor(color)} size={14} strokeWidth={2.25} />
            </span>
            <span>{category}</span>
          </li>
        );
      })}
    </ul>
  ) : <p className="p-4 text-sm text-muted-foreground">No mapped reports</p>;
  const note = <p className="border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs leading-4 text-muted-foreground">{heatmap ? "Numbered circles are ticket clusters. Heatmap intensity shows Operational Priority continuously." : "Numbered circles are report clusters. A larger pin means a higher Operational Priority (1 to 100)."}</p>;

  if (isMobile) {
    return (
      <Sheet>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent aria-describedby={undefined} className="max-h-[85dvh] gap-0 rounded-t-2xl" side="bottom">
          <SheetHeader className="border-b border-border"><SheetTitle>Map Legend</SheetTitle></SheetHeader>
          <ScrollArea className="min-h-0 [&>[data-slot=scroll-area-viewport]]:max-h-[calc(85dvh-9rem)]">{rows}</ScrollArea>
          {note}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0" side="top" sideOffset={6}>
        <p className="border-b border-border px-4 py-3 text-sm font-medium">Categories</p>
        <ScrollArea className="[&>[data-slot=scroll-area-viewport]]:max-h-[min(17rem,calc(var(--radix-popover-content-available-height)-7rem))]">{rows}</ScrollArea>
        {note}
      </PopoverContent>
    </Popover>
  );
}
