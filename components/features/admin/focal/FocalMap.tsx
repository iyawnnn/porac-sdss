"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { GeoJSON, MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import type { FeatureCollection } from "geojson";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { FilterIcon, SearchIcon, XIcon } from "lucide-react";
import { configureLeafletMarkerIcons } from "@/lib/gis/leaflet-icons";
import { getCategoryMarkerSpec, glyphColor, publicCategoryMarkerIcon, publicClusterIcon } from "@/lib/gis/categoryMarker";
import { MUNICIPALITY } from "@/lib/municipality-config";
import type { FocalIntakeGeoRow, IntakeState } from "@/lib/types/admin-focal-intake";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { MapLegend } from "../map/MapLegend";
import { MapViewport } from "../map/MapViewport";
import { FullscreenControl, MAP_CONTROL, MAP_GLASS, MapZoomControls } from "../map/MapControls";
import { markerPosition } from "@/lib/utils/marker-position";
import { FilterField, INTAKE_STATES, IntakeStatePill, priorityText } from "./intakeUi";

configureLeafletMarkerIcons();

const CITY_CENTER: [number, number] = [MUNICIPALITY.centerLat, MUNICIPALITY.centerLng];
const FIT_PADDING = { paddingTopLeft: [20, 64] as [number, number], paddingBottomRight: [60, 64] as [number, number] };

// The citizen-style pin, sized continuously by numeric Operational Priority
// (same 12-20 ratio as lib/gis/markerIcon.ts priorityMarkerIcon; never a band).
// It scales around the pointer tip, so the location stays exact.
const intakePinCache = new Map<string, L.DivIcon>();
function intakePin(report: FocalIntakeGeoRow, active: boolean): L.DivIcon {
  const key = `${report.category}|${report.operationalPriority}|${active}`;
  const cached = intakePinCache.get(key);
  if (cached) return cached;
  const pin = publicCategoryMarkerIcon(report.category, active);
  const priority = report.operationalPriority === null ? 0 : Math.max(1, Math.min(100, report.operationalPriority));
  const icon = L.divIcon({ ...pin.options, html: `<div style="transform:scale(${(12 + priority * 0.08) / 20});transform-origin:50% 92.5%">${pin.options.html}</div>` });
  intakePinCache.set(key, icon);
  return icon;
}

function IntakePopup({ report }: { report: FocalIntakeGeoRow }) {
  const { icon: Icon, color } = getCategoryMarkerSpec(report.category);
  return (
    <div className="flex min-w-0 flex-col gap-3 font-sans text-sm text-popover-foreground">
      <div className="flex items-start gap-2.5 pr-8">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ background: color }}>
          <Icon color={glyphColor(color)} size={16} strokeWidth={2.25} />
        </span>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{report.reportReference}</p>
          <p className="text-sm/5 font-semibold">{report.category}</p>
        </div>
      </div>
      <dl className="divide-y divide-border rounded-lg border border-border text-xs">
        <div className="flex justify-between gap-3 px-2.5 py-1.5"><dt className="text-muted-foreground">Barangay</dt><dd className="text-right font-medium">{report.barangayName}</dd></div>
        <div className="flex justify-between gap-3 px-2.5 py-1.5"><dt className="text-muted-foreground">Routed office</dt><dd className="text-right font-medium">{report.routedOffice}</dd></div>
        <div className="flex items-center justify-between gap-3 px-2.5 py-1.5"><dt className="text-muted-foreground">Intake State</dt><dd><IntakeStatePill state={report.intakeState} /></dd></div>
        <div className="flex justify-between gap-3 px-2.5 py-1.5"><dt className="text-muted-foreground">Operational Priority</dt><dd className="text-right font-mono font-medium tabular-nums">{priorityText(report.operationalPriority)}</dd></div>
      </dl>
      <Button asChild className="w-full max-md:min-h-10" size="sm"><Link href={`/admin/focal/intake/${report.reportId}`}>Review report</Link></Button>
    </div>
  );
}

interface MapFilters { search: string; state: "" | IntakeState; office: "" | "MEO" | "MDRRMO"; category: string }
const NO_FILTERS: MapFilters = { search: "", state: "", office: "", category: "" };

// Read-only and municipality-wide: uses only the Focal intake rows the route loads
// (GET /admin/intake/geo), never the operational /admin/tickets/geo endpoint. Same frame and
// controls as the MEO/MDRRMO map (MapClient); filters run on the loaded rows.
export function FocalMap({ reports }: { reports: FocalIntakeGeoRow[] }) {
  const isMobile = useIsMobile();
  const [map, setMap] = useState<L.Map | null>(null);
  const [boundary, setBoundary] = useState<FeatureCollection | null>(null);
  const [filters, setFilters] = useState<MapFilters>(NO_FILTERS);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const markerTrigger = useRef<HTMLElement | null>(null);
  const categories = useMemo(() => [...new Set(reports.map((entry) => entry.category))].sort(), [reports]);
  const update = (patch: Partial<MapFilters>) => setFilters((current) => ({ ...current, ...patch }));

  const visible = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return reports.filter((r) =>
      (!filters.state || r.intakeState === filters.state)
      && (!filters.office || r.routedOffice === filters.office)
      && (!filters.category || r.category === filters.category)
      && (!query || [r.reportReference, r.category, r.barangayName].some((v) => v.toLowerCase().includes(query))));
  }, [reports, filters]);
  const report = visible.find((entry) => entry.reportId === selected);
  const panelCount = [filters.state, filters.office, filters.category].filter(Boolean).length;
  const filtered = panelCount > 0 || filters.search !== "";
  const bounds = useMemo(() => (boundary ? L.geoJSON(boundary).getBounds() : null), [boundary]);

  // Porac's outline (a public static asset, no ticket data), framed once when it loads.
  useEffect(() => {
    let cancelled = false;
    fetch("/assets/gis/porac_osm_boundary.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: FeatureCollection | null) => { if (!cancelled && data) setBoundary(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (map && bounds?.isValid()) map.fitBounds(bounds, { ...FIT_PADDING, animate: false });
  }, [map, bounds]);

  // Full screen: Escape leaves it unless an open popover, select or sheet takes it (as in MapClient).
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!document.querySelector("[data-radix-popper-content-wrapper] > [data-state=open], [role=dialog][data-state=open]")) setExpanded(false);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [expanded]);

  const resetView = useCallback(() => {
    if (!map) return;
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (bounds?.isValid()) map.flyToBounds(bounds, { ...FIT_PADDING, animate, duration: 0.8 });
    else map.setView(CITY_CENTER, MUNICIPALITY.defaultZoom, { animate });
  }, [map, bounds]);

  const countLabel = visible.length === 0
    ? filtered ? "No reports match these filters" : "No intake reports to show"
    : `${visible.length.toLocaleString("en-PH")} ${visible.length === 1 ? "report" : "reports"}`;

  return (
    <section aria-label="Interactive Map" className={cn("citizen-map admin-map isolate min-w-0 overflow-hidden bg-muted", expanded ? "fixed inset-0 z-50" : "relative h-full")}>
      <h1 className="sr-only">Interactive Map</h1>

      <div className="pointer-events-none absolute inset-x-3 top-3 z-[1000] flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className={cn(MAP_GLASS, "pointer-events-auto flex h-11 w-full min-w-0 items-center rounded-lg focus-within:ring-3 focus-within:ring-ring/40 sm:h-9 sm:w-64")}>
            <SearchIcon aria-hidden="true" className="ml-3 size-4 shrink-0 text-muted-foreground" />
            <input
              aria-label="Search reports on the map"
              className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
              onChange={(event) => update({ search: event.target.value })}
              placeholder="Search report, barangay…"
              type="search"
              value={filters.search}
            />
            {filters.search && (
              <button aria-label="Clear search" className="mr-1 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground sm:size-7" onClick={() => update({ search: "" })} type="button">
                <XIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>
          <Popover>
            <PopoverTrigger className={cn(MAP_CONTROL, "pointer-events-auto")}>
              <FilterIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              Filters
              {panelCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 text-[11px] font-semibold text-background tabular-nums">
                  <span className="sr-only">(</span>{panelCount}<span className="sr-only"> active)</span>
                </span>
              )}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-3" sideOffset={6}>
              <FilterField label="Intake state">
                <Select onValueChange={(v) => update({ state: v === "all" ? "" : (v as IntakeState) })} value={filters.state || "all"}>
                  <SelectTrigger aria-label="Intake state" className="w-full bg-card" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">All states</SelectItem>{INTAKE_STATES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </FilterField>
              <FilterField label="Routed office">
                <Select onValueChange={(v) => update({ office: v === "all" ? "" : (v as MapFilters["office"]) })} value={filters.office || "all"}>
                  <SelectTrigger aria-label="Routed office" className="w-full bg-card" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">All offices</SelectItem><SelectItem value="MEO">MEO</SelectItem><SelectItem value="MDRRMO">MDRRMO</SelectItem></SelectContent>
                </Select>
              </FilterField>
              <FilterField label="Category">
                <Select onValueChange={(v) => update({ category: v === "all" ? "" : v })} value={filters.category || "all"}>
                  <SelectTrigger aria-label="Category" className="w-full bg-card" size="sm"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="all">All categories</SelectItem>{categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </FilterField>
              {panelCount > 0 && <Button className="w-full" onClick={() => update({ state: "", office: "", category: "" })} size="sm" variant="outline">Reset filters</Button>}
            </PopoverContent>
          </Popover>
          <p aria-live="polite" className={cn(MAP_GLASS, "pointer-events-auto flex h-11 items-center gap-1.5 rounded-lg px-3 text-xs text-muted-foreground tabular-nums sm:h-9")}>
            {countLabel}
            {visible.length === 0 && filtered && (
              <button className="ml-1 cursor-pointer font-medium text-foreground underline-offset-4 hover:underline" onClick={() => setFilters(NO_FILTERS)} type="button">Reset</button>
            )}
          </p>
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          <FullscreenControl expanded={expanded} onToggle={() => setExpanded((value) => !value)} />
        </div>
      </div>

      <div className="absolute bottom-7 left-3 z-[1000]"><MapLegend categories={categories} heatmap={false} /></div>
      <div className="absolute right-3 bottom-7 z-[1000]"><MapZoomControls map={map} onResetView={resetView} /></div>

      {isMobile && (
        <Sheet onOpenChange={(open) => { if (!open) setSelected(null); }} open={!!report}>
          <SheetContent aria-describedby={undefined} className="max-h-[85dvh] gap-0 rounded-t-2xl p-0" onCloseAutoFocus={(event) => { event.preventDefault(); markerTrigger.current?.focus(); }} side="bottom">
            <SheetTitle className="sr-only">Report details</SheetTitle>
            <ScrollArea className="min-h-0 [&>[data-slot=scroll-area-viewport]]:max-h-[85dvh]">
              <div className="px-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">{report && <IntakePopup report={report} />}</div>
            </ScrollArea>
          </SheetContent>
        </Sheet>
      )}

      <MapContainer center={CITY_CENTER} className="relative z-0 h-full w-full" ref={setMap} zoom={MUNICIPALITY.defaultZoom} zoomControl={false} zoomSnap={0.25}>
        <MapViewport />
        <TileLayer attribution="&copy; OpenStreetMap contributors" className="map-tile-muted" keepBuffer={4} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {boundary && <GeoJSON data={boundary} style={{ className: "pm-municipality", weight: 2, fill: false, interactive: false }} />}
        <MarkerClusterGroup chunkedLoading iconCreateFunction={publicClusterIcon} spiderLegPolylineOptions={{ className: "pm-spider-leg", weight: 1.5, opacity: 1 }}>
          {visible.map((entry) => (
            <Marker
              eventHandlers={{
                click: (event) => { markerTrigger.current = (event.target as L.Marker).getElement() ?? null; setSelected(entry.reportId); },
                popupclose: () => setSelected((current) => current === entry.reportId ? null : current),
              }}
              icon={intakePin(entry, entry.reportId === selected)}
              key={entry.reportId}
              position={markerPosition(entry.lat, entry.lng)}
              title={`${entry.reportReference}, ${entry.category}`}
            >
              {!isMobile && <Popup autoPanPaddingBottomRight={[64, 40]} autoPanPaddingTopLeft={[16, 64]} maxWidth={300} minWidth={240} offset={[0, -24]}><IntakePopup report={entry} /></Popup>}
            </Marker>
          ))}
        </MarkerClusterGroup>
      </MapContainer>
    </section>
  );
}
