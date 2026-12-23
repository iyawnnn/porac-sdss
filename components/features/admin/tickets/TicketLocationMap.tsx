"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, GeoJSON, Marker, Tooltip, useMap } from "react-leaflet";
import type { Geometry } from "geojson";
import "leaflet/dist/leaflet.css";
import { configureLeafletMarkerIcons } from "@/lib/gis/leaflet-icons";
import { styleBarangayFeature } from "@/lib/gis/map-styles";
import { neutralMarkerIcon } from "@/lib/gis/markerIcon";

configureLeafletMarkerIcons();

// Leaflet measures its container once on mount and never re-checks — if
// that measurement races a still-settling flex/grid layout (or the
// container is later resized, e.g. a viewport change), the map keeps a
// stale internal size and its canvas can overflow its own wrapper. A
// ResizeObserver + invalidateSize() is the standard react-leaflet fix.
// MapContainer reads `center` only on mount, so the view also follows the
// ticket location here: after a location correction (new props), and when a
// map that mounted inside a hidden tab (zero size) is first shown.
function MapViewport({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: false });
  }, [map, lat, lng]);
  useEffect(() => {
    const container = map.getContainer();
    let hidden = container.clientWidth === 0;
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      const nowHidden = container.clientWidth === 0;
      if (hidden && !nowHidden) map.setView([lat, lng], map.getZoom(), { animate: false });
      hidden = nowHidden;
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [map, lat, lng]);
  return null;
}

export default function TicketLocationMap({
  lat,
  lng,
  barangayGeoJson,
  citizenPins = [],
}: {
  lat: number;
  lng: number;
  barangayGeoJson: Geometry | null;
  // A citizen's original pin where it differs from the ticket location (after a staff correction).
  citizenPins?: { lat: number; lng: number; label: string }[];
}) {
  // `isolate` makes the map its own stacking context. Leaflet gives its
  // panes z-index 400+ and its controls 1000, and without this those
  // values compete with the page's dialogs (z-50, portalled to <body>) —
  // the barangay outline was drawing over the "Mark resolved" dialog and
  // catching its clicks.
  return (
    // citizen-map: the same zoom-control styling as the citizen report map.
    <div className="citizen-map isolate h-full w-full">
    <MapContainer center={[lat, lng]} zoom={16} className="h-full w-full">
      <MapViewport lat={lat} lng={lng} />
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution="&copy; OpenStreetMap contributors"
        className="map-tile-muted"
      />
      {barangayGeoJson && <GeoJSON data={barangayGeoJson} style={styleBarangayFeature} />}
      {/* Neutral pin: no caller passes a Hazard Urgency band since manuscript
          revision Phase 1, step 6b, and the pulse only ever fired for High. */}
      {citizenPins.map((pin) => (
        <CircleMarker center={[pin.lat, pin.lng]} key={`${pin.lat},${pin.lng},${pin.label}`} pathOptions={{ color: "#55635b", weight: 2, fillColor: "#ffffff", fillOpacity: 1, dashArray: "3 3" }} radius={6}>
          <Tooltip>{pin.label}</Tooltip>
        </CircleMarker>
      ))}
      <Marker position={[lat, lng]} icon={neutralMarkerIcon()} />
    </MapContainer>
    </div>
  );
}
