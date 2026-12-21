import type { Feature, Geometry, Position } from "geojson";

// Pure point-in-polygon checks against the municipality GeoJSON the report form's map draws
// (public/assets/gis/porac_barangays.json and porac_osm_boundary.json). Coordinates are GeoJSON
// [lng, lat].

function pointInRing(lat: number, lng: number, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const crosses = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lat: number, lng: number, polygon: Position[][]) {
  if (!pointInRing(lat, lng, polygon[0])) return false;
  return polygon.slice(1).every((hole) => !pointInRing(lat, lng, hole));
}

export function featureContainsPoint(feature: Feature<Geometry | null>, lat: number, lng: number) {
  const geometry = feature.geometry;
  if (geometry?.type === "Polygon") return pointInPolygon(lat, lng, geometry.coordinates);
  if (geometry?.type === "MultiPolygon") return geometry.coordinates.some((polygon) => pointInPolygon(lat, lng, polygon));
  return false;
}

// Inside Porac: inside any barangay polygon or the municipal outer boundary, the same envelope the
// server accepts a pin in (PSGC barangays first, then the OSM boundary).
export function insideMunicipality(features: Feature<Geometry | null>[], lat: number, lng: number) {
  return features.some((feature) => featureContainsPoint(feature, lat, lng));
}

// One geometry file as the report form holds it: still loading, failed (or timed out), or loaded.
export type GeoSource = "pending" | "failed" | Feature<Geometry | null>[];

// What the loaded geometry can say about a point. A match in any loaded file is confirmed at once;
// "outside" needs every file loaded and none matching; if a file failed and none matched, coverage
// is missing ("unknown") and the citizen places the pin by hand.
export function checkLocation(sources: GeoSource[], lat: number, lng: number): "inside" | "outside" | "pending" | "unknown" {
  if (sources.some((source) => Array.isArray(source) && insideMunicipality(source, lat, lng))) return "inside";
  if (sources.includes("pending")) return "pending";
  return sources.includes("failed") ? "unknown" : "outside";
}
