"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type L from "leaflet";
import { LayersIcon, LocateFixedIcon, Maximize2Icon, Minimize2Icon, MinusIcon, PlusIcon } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Hint } from "@/components/ui/tooltip";

type MapMode = "pins" | "heatmap";
type Office = "MEO" | "MDRRMO";

// The citizen map's floating surfaces (components/features/citizen/map/PublicMapClient.tsx): 44px on
// phones, 36px from sm up, a translucent card with a hairline border.
export const MAP_GLASS = "border border-border bg-card/90 shadow-sm backdrop-blur-md";
export const MAP_CONTROL = cn(
  MAP_GLASS,
  "flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium whitespace-nowrap text-foreground outline-none transition-colors duration-150 hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/40 data-[state=open]:bg-card aria-expanded:bg-card disabled:cursor-default disabled:opacity-50 sm:h-9 sm:px-3",
);
const ICON_CONTROL = cn(MAP_CONTROL, "w-11 justify-center px-0 sm:w-9 sm:px-0");

const OFFICE_OPTIONS: { value: Office | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "MEO", label: "MEO" },
  { value: "MDRRMO", label: "MDRRMO" },
];

interface LayerProps {
  mode: MapMode;
  onModeChange: (mode: MapMode) => void;
  showBoundaries: boolean;
  onToggleBoundaries: () => void;
  isSystemAdmin: boolean;
  office?: Office;
  onOfficeChange: (office: Office | undefined) => void;
}

function LayersBody({ mode, onModeChange, showBoundaries, onToggleBoundaries, isSystemAdmin, office, onOfficeChange }: LayerProps) {
  return (
    <>
      <section>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Display</p>
        <ToggleGroup
          aria-label="Map display mode"
          className="w-full"
          onValueChange={(value) => {
            if (value === "pins" || value === "heatmap") onModeChange(value);
          }}
          size="sm"
          spacing={0}
          type="single"
          value={mode}
          variant="outline"
        >
          <ToggleGroupItem className="flex-1 cursor-pointer" value="pins">
            Pins
          </ToggleGroupItem>
          <ToggleGroupItem className="flex-1 cursor-pointer" value="heatmap">
            Heatmap
          </ToggleGroupItem>
        </ToggleGroup>
      </section>

      <section>
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Boundaries</p>
        <Toggle
          aria-label="Toggle barangay and municipal boundaries"
          className="w-full cursor-pointer justify-start border border-input"
          onPressedChange={onToggleBoundaries}
          pressed={showBoundaries}
          size="sm"
          variant="outline"
        >
          {showBoundaries ? "Shown" : "Hidden"}
        </Toggle>
      </section>

      {isSystemAdmin && (
        <section>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Office</p>
          <div aria-label="Office" className="flex h-8 w-full justify-center overflow-hidden rounded-md border border-input" role="group">
            {OFFICE_OPTIONS.map((option) => {
              const isActive = option.value === null ? !office : office === option.value;
              return (
                <button
                  aria-current={isActive ? "true" : undefined}
                  className={`flex shrink-0 cursor-pointer items-center justify-center px-3 text-[0.8rem] font-medium whitespace-nowrap transition-colors not-first:border-l not-first:border-input ${
                    isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted"
                  }`}
                  key={option.label}
                  onClick={() => onOfficeChange(option.value ?? undefined)}
                  type="button"
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

export function MapLayersControl(props: LayerProps) {
  const isMobile = useIsMobile();
  const body = <LayersBody {...props} />;
  const icon = <LayersIcon aria-hidden="true" className="size-4" />;

  if (isMobile) {
    return (
      <Sheet>
        <SheetTrigger aria-label="Layers" className={ICON_CONTROL}>
          {icon}
        </SheetTrigger>
        <SheetContent aria-describedby={undefined} className="gap-0 rounded-t-2xl" side="bottom">
          <SheetHeader className="border-b border-border">
            <SheetTitle>Map Layers</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:h-11">{body}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover>
      <Hint label="Layers" side="bottom">
        <PopoverTrigger aria-label="Layers" className={ICON_CONTROL}>
          {icon}
        </PopoverTrigger>
      </Hint>
      <PopoverContent align="end" className="flex w-56 flex-col gap-3" sideOffset={6}>
        {body}
      </PopoverContent>
    </Popover>
  );
}

// Full screen is a fixed layer over the admin sidebar and header rather than the browser Fullscreen
// API: popovers, selects and sheets portal to <body>, which the Fullscreen API would hide.
export function FullscreenControl({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  // The two states are different buttons, so hand focus to whichever replaced the one in use
  // (also after Escape), instead of dropping it to the page.
  const buttonRef = useRef<HTMLButtonElement>(null);
  const previous = useRef(expanded);
  useEffect(() => {
    if (previous.current !== expanded) buttonRef.current?.focus({ preventScroll: true });
    previous.current = expanded;
  }, [expanded]);

  if (expanded) {
    return (
      <button className={MAP_CONTROL} onClick={onToggle} ref={buttonRef} type="button">
        <Minimize2Icon aria-hidden="true" className="size-4" />
        Exit full screen
        <kbd className="ml-0.5 hidden rounded border border-border px-1 font-sans text-[10px] text-muted-foreground sm:inline">Esc</kbd>
      </button>
    );
  }
  return (
    <Hint label="Expand map" side="bottom">
      <button aria-label="Expand map" className={ICON_CONTROL} onClick={onToggle} ref={buttonRef} type="button">
        <Maximize2Icon aria-hidden="true" className="size-4" />
      </button>
    </Hint>
  );
}

// Zoom in/out and back to the whole municipality, as one stacked group (replaces Leaflet's control).
export function MapZoomControls({ map, onResetView }: { map: L.Map | null; onResetView: () => void }) {
  const [zoom, setZoom] = useState<{ value: number; min: number; max: number } | null>(null);
  useEffect(() => {
    if (!map) return;
    const sync = () => setZoom({ value: map.getZoom(), min: map.getMinZoom(), max: map.getMaxZoom() });
    map.whenReady(sync);
    map.on("zoomend", sync);
    return () => {
      map.off("zoomend", sync);
    };
  }, [map]);

  return (
    <div aria-label="Map view" className={cn(MAP_GLASS, "flex flex-col overflow-hidden rounded-lg")} role="group">
      <ZoomButton disabled={!map || (zoom !== null && zoom.value >= zoom.max)} label="Zoom in" onClick={() => map?.zoomIn()}>
        <PlusIcon aria-hidden="true" className="size-4" />
      </ZoomButton>
      <ZoomButton disabled={!map || (zoom !== null && zoom.value <= zoom.min)} label="Zoom out" onClick={() => map?.zoomOut()}>
        <MinusIcon aria-hidden="true" className="size-4" />
      </ZoomButton>
      <ZoomButton disabled={!map} label="Reset map view" onClick={onResetView}>
        <LocateFixedIcon aria-hidden="true" className="size-4" />
      </ZoomButton>
    </div>
  );
}

function ZoomButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Hint label={label} side="left">
      <button
        aria-label={label}
        className="flex size-11 cursor-pointer items-center justify-center text-foreground outline-none transition-colors duration-150 not-first:border-t not-first:border-border hover:bg-card focus-visible:bg-card focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-transparent sm:size-9"
        disabled={disabled}
        onClick={onClick}
        type="button"
      >
        {children}
      </button>
    </Hint>
  );
}
