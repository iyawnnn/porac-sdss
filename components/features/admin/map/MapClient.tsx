"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { GeoJSON, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { MapViewport } from "./MapViewport";
import { MapControls } from "./MapControls";
import { MapLegend } from "./MapLegend";
import { MapFilterBar, EMPTY_MAP_FILTERS, type MapFilterState } from "./MapFilterBar";
import { TicketPopup } from "./TicketPopup";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AdminErrorCard } from "@/components/features/admin/shared/AdminErrorCard";
import { AdminAccessDenied } from "@/components/features/admin/shared/AdminAccessDenied";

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
    const padding: L.FitBoundsOptions = { paddingTopLeft: [22, 64], paddingBottomRight: [60, 64] };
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

  if (accessDenied) return <AdminAccessDenied />;

  return (
    <section aria-labelledby="admin-map-heading" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold tracking-tight" id="admin-map-heading">Interactive Incident Map</h1>
        {!isSystemAdmin && <span aria-label="Office" className="text-xs font-medium text-muted-foreground">My Office: {office}</span>}
        <p aria-live="polite" className="w-full text-sm text-muted-foreground tabular-nums">
          {loading ? "Loading tickets..." : !loadError && (filteredTickets.length === 0 ? "No tickets match these filters." : `${filteredTickets.length.toLocaleString("en-PH")} ${filteredTickets.length === 1 ? "ticket" : "tickets"} on the map`)}
        </p>
      </div>
      {loadError && <AdminErrorCard message="Ticket pins couldn't load from the API." onRetry={() => setRetryNonce((n) => n + 1)} title="Tickets Unavailable" />}
      <div className="citizen-map relative isolate h-[calc(100dvh-11rem)] min-h-100 overflow-hidden rounded-xl border border-border">
        <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-start justify-between gap-2">
          <div className="pointer-events-auto"><MapFilterBar barangayOptions={barangayOptions} filters={filters} onChange={updateFilters} onReset={() => updateFilters(EMPTY_MAP_FILTERS)} /></div>
          <div className="pointer-events-auto"><MapControls isSystemAdmin={isSystemAdmin} mode={mode} office={office} onModeChange={(value) => { setMode(value); setSelectedId(null); }} onOfficeChange={setOffice} onToggleBoundaries={() => setShowBoundaries((previous) => !previous)} showBoundaries={showBoundaries} /></div>
        </div>
        <div className="absolute bottom-7 left-3 z-20"><MapLegend /></div>
        {isMobile && (
          <Sheet onOpenChange={(open) => { if (!open) setSelectedId(null); }} open={!!selectedTicket}>
            <SheetContent aria-describedby={undefined} className="max-h-[85dvh] gap-0 rounded-t-2xl p-0" onCloseAutoFocus={(event) => { event.preventDefault(); markerTrigger.current?.focus(); }} side="bottom">
              <SheetTitle className="sr-only">Ticket details</SheetTitle>
              <ScrollArea className="min-h-0 [&>[data-slot=scroll-area-viewport]]:max-h-[85dvh]">
                <div className="px-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))]">{selectedTicket && <TicketPopup key={selectedTicket.id} ticket={selectedTicket} />}</div>
              </ScrollArea>
            </SheetContent>
          </Sheet>
        )}
        <MapContainer center={CITY_CENTER} className="relative z-0 h-full w-full" zoom={MUNICIPALITY.defaultZoom}>
          <MapViewport />
          <MapBackgroundReset onClear={() => { setSelectedId(null); if (selectedByPolygon.current) updateFilters({ barangayName: "" }); }} />
          <StaffMapFraming overview={overviewBounds} resetKey={viewportResetKey} selection={selectedBarangayBounds} />
          <TileLayer attribution="&copy; OpenStreetMap contributors" className="map-tile-muted" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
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
                  position={[ticket.lat, ticket.lng]}
                  title={`Ticket #${ticket.id}, ${ticket.category}${ticket.priority_index === null ? "" : `, Operational Priority ${ticket.priority_index} of 100`}`}
                >
                  {!isMobile && <Popup maxWidth={280} minWidth={225} offset={[0, -24]}><TicketPopup ticket={ticket} /></Popup>}
                </Marker>
              ))}
            </MarkerClusterGroup>
          )}
        </MapContainer>
      </div>
    </section>
  );
}
