"use client";

import { LayersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type MapMode = "pins" | "heatmap";
type Office = "MEO" | "MDRRMO";

const OFFICE_OPTIONS: { value: Office | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "MEO", label: "MEO" },
  { value: "MDRRMO", label: "MDRRMO" },
];

function ControlsBody({
  mode,
  onModeChange,
  showBoundaries,
  onToggleBoundaries,
  isSystemAdmin,
  office,
  onOfficeChange,
}: {
  mode: MapMode;
  onModeChange: (mode: MapMode) => void;
  showBoundaries: boolean;
  onToggleBoundaries: () => void;
  isSystemAdmin: boolean;
  office?: Office;
  onOfficeChange: (office: Office | undefined) => void;
}) {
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

export function MapControls({
  mode,
  onModeChange,
  showBoundaries,
  onToggleBoundaries,
  isSystemAdmin,
  office,
  onOfficeChange,
}: {
  mode: MapMode;
  onModeChange: (mode: MapMode) => void;
  showBoundaries: boolean;
  onToggleBoundaries: () => void;
  isSystemAdmin: boolean;
  office?: Office;
  onOfficeChange: (office: Office | undefined) => void;
}) {
  const isMobile = useIsMobile();
  const body = <ControlsBody isSystemAdmin={isSystemAdmin} mode={mode} office={office} onModeChange={onModeChange} onOfficeChange={onOfficeChange} onToggleBoundaries={onToggleBoundaries} showBoundaries={showBoundaries} />;
  const trigger = <Button className="h-11 bg-card shadow-sm md:h-9" variant="outline"><LayersIcon aria-hidden="true" />Layers</Button>;

  if (isMobile) {
    return (
      <Sheet>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent aria-describedby={undefined} className="gap-0 rounded-t-2xl" side="bottom">
          <SheetHeader className="border-b border-border"><SheetTitle>Map Layers</SheetTitle></SheetHeader>
          <div className="flex flex-col gap-4 [&_button]:h-11 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{body}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" className="flex w-56 flex-col gap-3" sideOffset={6}>{body}</PopoverContent>
    </Popover>
  );
}
