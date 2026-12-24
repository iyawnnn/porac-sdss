"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { GeoJSON, MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import MarkerClusterGroup from "react-leaflet-cluster";
import type { FeatureCollection } from "geojson";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { configureLeafletMarkerIcons } from "@/lib/gis/leaflet-icons";
import { getCategoryMarkerSpec, glyphColor, publicCategoryMarkerIcon, publicClusterIcon } from "@/lib/gis/categoryMarker";
import { MUNICIPALITY } from "@/lib/municipality-config";
import type { FocalIntakeGeoRow } from "@/lib/types/admin-focal-intake";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { MapLegend } from "../map/MapLegend";
import { MapViewport } from "../map/MapViewport";

configureLeafletMarkerIcons();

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
  const details = [
    ["Barangay", report.barangayName],
    ["Routed office", report.routedOffice],
    ["Intake State", report.intakeState],
    ["Operational Priority", report.operationalPriority === null ? "—" : `${report.operationalPriority}/100`],
  ];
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
        {details.map(([label, value]) => (
          <div className="flex justify-between gap-3 px-2.5 py-1.5" key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={label === "Operational Priority" ? "text-right font-mono font-medium tabular-nums" : "text-right font-medium"}>{value}</dd>
          </div>
        ))}
      </dl>
      <Button asChild className="w-full max-md:min-h-10" size="sm"><Link href={`/admin/focal/intake/${report.reportId}`}>Review report</Link></Button>
    </div>
  );
}

// Porac's outline (a public static asset, no ticket data), framed once when it loads.
function MunicipalityFrame() {
  const map = useMap();
  const [boundary, setBoundary] = useState<FeatureCollection | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/assets/gis/porac_osm_boundary.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: FeatureCollection | null) => {
        if (cancelled || !data) return;
        setBoundary(data);
        map.fitBounds(L.geoJSON(data).getBounds(), { paddingTopLeft: [20, 20], paddingBottomRight: [60, 64], animate: false });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [map]);
  return boundary && <GeoJSON data={boundary} style={{ className: "pm-municipality", weight: 2, fill: false, interactive: false }} />;
}

// Read-only and municipality-wide: uses only the Focal intake rows the route loads
// (GET /admin/intake/geo), never the operational /admin/tickets/geo endpoint.
export function FocalMap({ reports }: { reports: FocalIntakeGeoRow[] }) {
  const isMobile = useIsMobile();
  const [selected, setSelected] = useState<number | null>(null);
  const report = reports.find((entry) => entry.reportId === selected);
  const markerTrigger = useRef<HTMLElement | null>(null);
  const categories = [...new Set(reports.map((entry) => entry.category))].sort();

  return (
    <div className="citizen-map relative isolate h-full w-full">
      <div className="absolute bottom-7 left-3 z-20"><MapLegend categories={categories} heatmap={false} /></div>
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
      <MapContainer center={[MUNICIPALITY.centerLat, MUNICIPALITY.centerLng]} className="relative z-0 h-full w-full" zoom={MUNICIPALITY.defaultZoom}>
        <MapViewport />
        <MunicipalityFrame />
        <TileLayer attribution="&copy; OpenStreetMap contributors" className="map-tile-muted" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MarkerClusterGroup chunkedLoading iconCreateFunction={publicClusterIcon} spiderLegPolylineOptions={{ className: "pm-spider-leg", weight: 1.5, opacity: 1 }}>
          {reports.map((entry) => (
            <Marker
              eventHandlers={{
                click: (event) => { markerTrigger.current = (event.target as L.Marker).getElement() ?? null; setSelected(entry.reportId); },
                popupclose: () => setSelected((current) => current === entry.reportId ? null : current),
              }}
              icon={intakePin(entry, entry.reportId === selected)}
              key={entry.reportId}
              position={[entry.lat, entry.lng]}
              title={`${entry.reportReference}, ${entry.category}`}
            >
              {!isMobile && <Popup maxWidth={280} minWidth={225} offset={[0, -24]}><IntakePopup report={entry} /></Popup>}
            </Marker>
          ))}
        </MarkerClusterGroup>
      </MapContainer>
    </div>
  );
}
