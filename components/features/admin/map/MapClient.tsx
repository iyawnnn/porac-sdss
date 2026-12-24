"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { GeoJSON, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { FilterIcon, LoaderCircleIcon, RotateCwIcon, SearchIcon, XIcon } from "lucide-react";
import MarkerClusterGroup from "react-leaflet-cluster";
import type { Feature, FeatureCollection } from "geojson";
import L from "leaflet";
import "leaflet.heat";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import type { AdminTicketGeoRow } from "@/lib/types/admin-tickets";
import { MUNICIPALITY } from "@/lib/municipality-config";
import { configureLeafletMarkerIcons } from "@/lib/gis/leaflet-icons";
import { bindBarangayInteractions, getBarangayFeatureName } from "@/lib/gis/map-styles";
import { publicClusterIcon, publicCategoryMarkerIcon } from "@/lib/gis/categoryMarker";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MapViewport } from "./MapViewport";
import { FullscreenControl, MAP_CONTROL, MAP_GLASS, MapLayersControl, MapZoomControls } from "./MapControls";
import { MapLegend } from "./MapLegend";
import { countPanelFilters, EMPTY_MAP_FILTERS, MapFilterPanel, type MapFilterState } from "./MapFilterBar";
import { TicketPopup } from "./TicketPopup";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";
import { markerPosition } from "@/lib/utils/marker-position";

configureLeafletMarkerIcons();
const CITY_CENTER: [number, number] = [MUNICIPALITY.centerLat, MUNICIPALITY.centerLng];
type MapMode = "pins" | "heatmap";

// The citizen-style pin with the numeric Operational Priority in its accessible
// label only. Q-13: no ring, size or colour carries priority on this map.
// This map plots tickets (one can hold several reports), so its clusters say "tickets".
const ticketClusterIcon = (cluster: L.MarkerCluster) => publicClusterIcon(cluster, "tickets");

const ticketPinCache = new Map<string, L.DivIcon>();
function ticketPin(category: string, priority: number | null, active: boolean): L.DivIcon {
  const key = `${category}|${priority}|${active}`;
  let icon = ticketPinCache.get(key);
  if (!icon) {
    const pin = publicCategoryMarkerIcon(category, active);
    const label = priority === null ? `${category}, operational priority not set` : `${category}, operational priority ${priority} of 100`;
    icon = L.divIcon({ ...pin.options, html: String(pin.options.html).replace(/aria-label="[^"]*"/, `aria-label="${label.replace(/"/g, "&quot;")}"`) });
    ticketPinCache.set(key, icon);
  }
  return icon;
}

function HeatmapLayer({ tickets }: { tickets: AdminTicketGeoRow[] }) {
  const map = useMap();
  useEffect(() => {
    const points: L.HeatLatLngTuple[] = tickets.map((ticket) => [ticket.lat, ticket.lng, Math.max((ticket.priority_index ?? 1) / 100, 0.15)]);
    // Continuous Operational Priority intensity; category owns marker colour.
    const layer = L.heatLayer(points, { radius: 28, blur: 20, maxZoom: MUNICIPALITY.defaultZoom + 2, gradient: { 0.2: "#4338ca", 0.5: "#7c3aed", 0.75: "#c026d3", 1: "#db2777" } }).addTo(map);
    return () => { layer.remove(); };
  }, [map, tickets]);
  return null;
}

// Clear of the toolbar along the top and the zoom group on the right.
const FIT_PADDING: L.FitBoundsOptions = { paddingTopLeft: [24, 72], paddingBottomRight: [72, 40] };

function MapBackgroundReset({ onClear }: { onClear: () => void }) { useMapEvents({ click: onClear }); return null; }

function StaffMapFraming({ overview, selection, resetKey }: { overview: L.LatLngBounds | null; selection: L.LatLngBounds | null; resetKey: number }) {
  const map = useMap();
  const fitted = useRef(false);
  useEffect(() => {
    const bounds = selection ?? overview;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!bounds?.isValid()) {
      if (resetKey > 0) map.setView(CITY_CENTER, MUNICIPALITY.defaultZoom, { animate: !reduceMotion });
      return;
    }
    const padding = FIT_PADDING;
    if (!fitted.current || reduceMotion) map.fitBounds(bounds, { ...padding, animate: false });
    else map.flyToBounds(bounds, { ...padding, duration: 1.15 });
    fitted.current = true;
  }, [map, overview, resetKey, selection]);
  return null;
}

function BarangayBoundaries({ data, selectedName, onSelect }: { data: FeatureCollection; selectedName: string | null; onSelect: (name: string, bounds: L.LatLngBounds) => void }) {
  const onEachFeature = useCallback((feature: Feature, layer: L.Layer) => bindBarangayInteractions(feature, layer, { isSelected: getBarangayFeatureName(feature) === selectedName, onSelect }), [onSelect, selectedName]);
  return (
    <GeoJSON
      data={data}
      key={selectedName ?? "no-barangay-selection"}
      onEachFeature={onEachFeature}
      style={(feature) => ({
        className: getBarangayFeatureName(feature as Feature) === selectedName ? "pm-barangay pm-barangay-selected" : "pm-barangay",
        color: "#000",
        fillColor: "#000",
        fillOpacity: 0,
        weight: 1,
      })}
    />
  );
}

function matchesFilters(ticket: AdminTicketGeoRow, filters: MapFilterState): boolean {
  if (filters.category && ticket.category !== filters.category) return false;
  if (filters.barangayName && ticket.barangay_name !== filters.barangayName) return false;
  if (filters.status && ticket.status !== filters.status) return false;
  if (filters.search) { const needle = filters.search.trim().toLowerCase(); if (needle && !`${ticket.title ?? ""} ${ticket.category} ${ticket.barangay_name}`.toLowerCase().includes(needle)) return false; }
  return true;
}

export default function MapClient({
  office: initialOffice,
  isSystemAdmin,
  initialFilters,
  initialLayer,
}: {
  office?: "MEO" | "MDRRMO";
  isSystemAdmin: boolean;
  initialFilters: MapFilterState;
  initialLayer: MapMode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [tickets, setTickets] = useState<AdminTicketGeoRow[]>([]);
  const [barangays, setBarangays] = useState<FeatureCollection | null>(null);
  const [municipalBoundary, setMunicipalBoundary] = useState<FeatureCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [office, setOffice] = useState<"MEO" | "MDRRMO" | undefined>(initialOffice);
  const [mode, setMode] = useState<MapMode>(initialLayer);
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [filters, setFilters] = useState<MapFilterState>(initialFilters);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const markerTrigger = useRef<HTMLElement | null>(null);
  const selectedByPolygon = useRef(false);
  const [viewportResetKey, setViewportResetKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const loadTickets = async () => {
      setLoading(true);
      setLoadError(false);
      setAccessDenied(false);
      const qs = office ? `?office=${office}` : "";
      try {
        const response = await fetch(`/api/admin/tickets/geo${qs}`, { signal: controller.signal });
        if (response.status === 403) {
          if (!controller.signal.aborted) {
            setTickets([]);
            setAccessDenied(true);
          }
          return;
        }
        if (!response.ok) throw new Error("Unable to load tickets");
        setTickets(await response.json() as AdminTicketGeoRow[]);
      } catch {
        if (!controller.signal.aborted) {
          setTickets([]);
          setLoadError(true);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void loadTickets();
    return () => controller.abort();
  }, [office, retryNonce]);
  useEffect(() => { fetch("/api/admin/barangays/geo").then((res) => res.ok ? res.json() : null).then(setBarangays).catch(() => setBarangays(null)); fetch("/assets/gis/porac_osm_boundary.json").then((res) => res.ok ? res.json() : null).then(setMunicipalBoundary).catch(() => setMunicipalBoundary(null)); }, []);

  // Keeps the URL a shareable snapshot of the current view — mirrors
  // TicketsWorkspace's skip-first-effect pattern (components/features/admin/
  // tickets/TicketsWorkspace.tsx) since the initial state already came from
  // the URL (see app/admin/map/page.tsx), so the first run would just be a
  // no-op replace. `office` only ever changes for a system admin (an office
  // admin's is fixed for the session), so it's the only case that adds
  // ?office= — matching the pre-existing behavior of never showing that
  // param for office-scoped admins.
  const skipUrlSyncRef = useRef(true);
  useEffect(() => {
    if (skipUrlSyncRef.current) { skipUrlSyncRef.current = false; return; }
    const params = new URLSearchParams();
    if (isSystemAdmin) params.set("office", office ?? "all");
    if (mode !== "pins") params.set("layer", mode);
    if (filters.category) params.set("category", filters.category);
    if (filters.status) params.set("status", filters.status);
    if (filters.barangayName) params.set("barangayName", filters.barangayName);
    if (filters.search) params.set("search", filters.search);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [office, mode, filters, isSystemAdmin, pathname, router]);

  const barangayOptions = useMemo(() => [...new Set(tickets.map((t) => t.barangay_name))].sort(), [tickets]);
  const filteredTickets = useMemo(() => tickets.filter((t) => matchesFilters(t, filters)), [tickets, filters]);
  const selectedTicket = filteredTickets.find((ticket) => ticket.id === selectedId);
  const overviewBounds = useMemo(() => municipalBoundary ? L.geoJSON(municipalBoundary).getBounds() : null, [municipalBoundary]);
  const selectedBarangayBounds = useMemo(() => {
    const feature = barangays?.features.find((item) => getBarangayFeatureName(item) === filters.barangayName);
    return feature ? L.geoJSON(feature).getBounds() : null;
  }, [barangays, filters.barangayName]);

  const updateFilters = useCallback((patch: Partial<MapFilterState>) => {
    if (patch.barangayName !== undefined) selectedByPolygon.current = false;
    setFilters((previous) => ({ ...previous, ...patch }));
    if (patch.barangayName === "") setViewportResetKey((current) => current + 1);
  }, []);
  const selectBarangay = useCallback((name: string) => {
    const next = selectedByPolygon.current && filters.barangayName === name ? "" : name;
    updateFilters({ barangayName: next });
    selectedByPolygon.current = !!next;
  }, [filters.barangayName, updateFilters]);
  const isMobile = useIsMobile();
  const [map, setMap] = useState<L.Map | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const panelFilterCount = countPanelFilters(filters);
  const hasAnyFilter = panelFilterCount > 0 || filters.search !== "";

  // Full screen: Escape leaves it, unless an open popover, select or sheet takes that Escape to
  // close itself. Checked in the capture phase, before Radix closes the layer; tooltips (state
  // "delayed-open"/"instant-open") and closing layers do not count, so neither swallows an Escape.
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const openLayer = document.querySelector(
        "[data-radix-popper-content-wrapper] > [data-state=open], [role=dialog][data-state=open]",
      );
      if (!openLayer) setExpanded(false);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [expanded]);

  const resetView = useCallback(() => {
    if (!map) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (overviewBounds?.isValid()) map.flyToBounds(overviewBounds, { ...FIT_PADDING, animate: !reduceMotion, duration: 0.8 });
    else map.setView(CITY_CENTER, MUNICIPALITY.defaultZoom, { animate: !reduceMotion });
  }, [map, overviewBounds]);

  if (accessDenied) return <AdminAccessDenied />;

  const countLabel = loading
    ? "Loading tickets..."
    : loadError
      ? null
      : filteredTickets.length === 0
        ? hasAnyFilter ? "No tickets match these filters" : "No tickets to show"
        : `${filteredTickets.length.toLocaleString("en-PH")} ${filteredTickets.length === 1 ? "ticket" : "tickets"}`;

  return (
    <section
      aria-label="Interactive Map"
      className={cn("citizen-map admin-map isolate min-w-0 overflow-hidden bg-muted", expanded ? "fixed inset-0 z-50" : "relative h-full")}
    >
      <h1 className="sr-only">Interactive Map</h1>

      {/* Top: search, filters and count on the left; layers and full screen on the right. The row
          ignores pointer events so the map stays draggable between controls. */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[1000] flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className={cn(MAP_GLASS, "pointer-events-auto flex h-11 w-full min-w-0 items-center rounded-lg focus-within:ring-3 focus-within:ring-ring/40 sm:h-9 sm:w-64")}>
            <SearchIcon aria-hidden="true" className="ml-3 size-4 shrink-0 text-muted-foreground" />
            <input
              aria-label="Search tickets on the map"
              className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
              onChange={(event) => updateFilters({ search: event.target.value })}
              placeholder="Search title, barangay…"
              type="search"
              value={filters.search}
            />
            {filters.search && (
              <button aria-label="Clear search" className="mr-1 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground sm:size-7" onClick={() => updateFilters({ search: "" })} type="button">
                <XIcon aria-hidden="true" className="size-3.5" />
              </button>
            )}
          </div>
          <button
            aria-controls={isMobile ? undefined : "map-filters"}
            aria-expanded={filtersOpen}
            className={cn(MAP_CONTROL, "pointer-events-auto")}
            onClick={() => setFiltersOpen((open) => !open)}
            type="button"
          >
            <FilterIcon aria-hidden="true" className="size-4 text-muted-foreground" />
            Filters
            {panelFilterCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 text-[11px] font-semibold text-background tabular-nums">
                <span className="sr-only">(</span>
                {panelFilterCount}
                <span className="sr-only"> active)</span>
              </span>
            )}
          </button>
          {countLabel !== null && (
            <p aria-live="polite" className={cn(MAP_GLASS, "pointer-events-auto flex h-11 items-center gap-1.5 rounded-lg px-3 text-xs text-muted-foreground tabular-nums sm:h-9")}>
              {loading && <LoaderCircleIcon aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />}
              {countLabel}
              {!loading && filteredTickets.length === 0 && hasAnyFilter && (
                <button className="ml-1 cursor-pointer font-medium text-foreground underline-offset-4 hover:underline" onClick={() => updateFilters(EMPTY_MAP_FILTERS)} type="button">
                  Reset
                </button>
              )}
            </p>
          )}
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          <MapLayersControl
            isSystemAdmin={isSystemAdmin}
            mode={mode}
            office={office}
            onModeChange={(value) => {
              setMode(value);
              setSelectedId(null);
            }}
            onOfficeChange={setOffice}
            onToggleBoundaries={() => setShowBoundaries((previous) => !previous)}
            showBoundaries={showBoundaries}
          />
          <FullscreenControl expanded={expanded} onToggle={() => setExpanded((value) => !value)} />
        </div>
      </div>

      {/* Desktop filters: a panel under the toolbar, inside the map. Phones get a bottom sheet. */}
      <div className={cn("pointer-events-none absolute bottom-20 left-3 z-[1000] flex items-start", isMobile ? "hidden" : "top-15")}>
        <div className="pointer-events-auto flex max-h-full items-start">
          <MapFilterPanel
            barangayOptions={barangayOptions}
            filters={filters}
            isMobile={isMobile}
            onChange={updateFilters}
            onOpenChange={setFiltersOpen}
            onReset={() => updateFilters(EMPTY_MAP_FILTERS)}
            open={filtersOpen}
          />
        </div>
      </div>

      {loadError && (
        <div className="absolute inset-x-3 top-30 z-[1000] flex justify-center sm:top-16" role="alert">
          <div className={cn(MAP_GLASS, "flex items-center gap-3 rounded-lg py-1.5 pr-1.5 pl-3.5 text-sm")}>
            <span>Tickets couldn&apos;t load.</span>
            <button className={cn(MAP_CONTROL, "h-9 shadow-none sm:h-8")} onClick={() => setRetryNonce((n) => n + 1)} type="button">
              <RotateCwIcon aria-hidden="true" className="size-3.5" />
              Retry
            </button>
          </div>
        </div>
      )}

      <div className="absolute bottom-7 left-3 z-[1000]">
        <MapLegend />
      </div>
      <div className="absolute right-3 bottom-7 z-[1000]">
        <MapZoomControls map={map} onResetView={resetView} />
      </div>

      {isMobile && (
        <Sheet onOpenChange={(open) => { if (!open) setSelectedId(null); }} open={!!selectedTicket}>
          <SheetContent aria-describedby={undefined} className="max-h-[85dvh] gap-0 rounded-t-2xl p-0" onCloseAutoFocus={(event) => { event.preventDefault(); markerTrigger.current?.focus(); }} side="bottom">
            <SheetTitle className="sr-only">{selectedTicket ? `Ticket #${selectedTicket.id}` : "Ticket details"}</SheetTitle>
            <ScrollArea className="min-h-0 [&>[data-slot=scroll-area-viewport]]:max-h-[85dvh]">
              <div className="px-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">{selectedTicket && <TicketPopup key={selectedTicket.id} ticket={selectedTicket} />}</div>
            </ScrollArea>
          </SheetContent>
        </Sheet>
      )}

      {/* zoomSnap 0.25 lets the municipality fit without jumping a whole level too far out. */}
      <MapContainer center={CITY_CENTER} className="relative z-0 h-full w-full" ref={setMap} zoom={MUNICIPALITY.defaultZoom} zoomControl={false} zoomSnap={0.25}>
        <MapViewport />
        <MapBackgroundReset onClear={() => { setSelectedId(null); if (selectedByPolygon.current) updateFilters({ barangayName: "" }); }} />
        <StaffMapFraming overview={overviewBounds} resetKey={viewportResetKey} selection={selectedBarangayBounds} />
        <TileLayer attribution="&copy; OpenStreetMap contributors" className="map-tile-muted" keepBuffer={4} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {showBoundaries && municipalBoundary && <GeoJSON data={municipalBoundary} style={{ className: "pm-municipality", weight: 2, fill: false, interactive: false }} />}
        {showBoundaries && barangays && <BarangayBoundaries data={barangays} onSelect={selectBarangay} selectedName={filters.barangayName || null} />}
        {mode === "heatmap" ? <HeatmapLayer tickets={filteredTickets} /> : (
          <MarkerClusterGroup chunkedLoading iconCreateFunction={ticketClusterIcon} spiderLegPolylineOptions={{ className: "pm-spider-leg", weight: 1.5, opacity: 1 }}>
            {filteredTickets.map((ticket) => (
              <Marker
                eventHandlers={{
                  click: (event) => { markerTrigger.current = (event.target as L.Marker).getElement() ?? null; setSelectedId(ticket.id); },
                  popupclose: () => setSelectedId((current) => current === ticket.id ? null : current),
                }}
                icon={ticketPin(ticket.category, ticket.priority_index, ticket.id === selectedId)}
                key={ticket.id}
                position={markerPosition(ticket.lat, ticket.lng)}
                title={`Ticket #${ticket.id}, ${ticket.category}${ticket.priority_index === null ? "" : `, Operational Priority ${ticket.priority_index} of 100`}`}
              >
                {!isMobile && <Popup autoPanPaddingBottomRight={[64, 40]} autoPanPaddingTopLeft={[16, 64]} maxWidth={300} minWidth={260} offset={[0, -24]}><TicketPopup ticket={ticket} /></Popup>}
              </Marker>
            ))}
          </MarkerClusterGroup>
        )}
      </MapContainer>
    </section>
  );
}
