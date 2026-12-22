import { renderToStaticMarkup } from "react-dom/server";
import L from "leaflet";
import type { LucideIcon } from "lucide-react";
import { getCategoryMarkerSpec, glyphColor } from "./category-spec";

export { CATEGORY_MARKER_SPEC, getCategoryMarkerSpec, glyphColor, type CategoryMarkerSpec } from "./category-spec";

// Category markers: publicCategoryMarkerIcon/publicClusterIcon serve the citizen map, and the
// staff maps build on them (components/features/admin/map, focal). lib/gis/markerIcon.ts keeps
// the pins for the Ticket Detail and Focal maps.
// Category owns the fill/icon. Operational Priority stays numeric in the
// accessible label, popup and continuous heatmap instead of a marker band.
const iconSvgCache = new Map<string, string>();
function iconSvgMarkup(Icon: LucideIcon, size: number, color = "#ffffff"): string {
  const key = `${Icon.displayName ?? Icon.name}-${size}-${color}`;
  const cached = iconSvgCache.get(key);
  if (cached) return cached;
  const svg = renderToStaticMarkup(<Icon color={color} size={size} strokeWidth={2.25} />);
  iconSvgCache.set(key, svg);
  return svg;
}

/* ── Citizen public map (UI Phase 2B.2) ──────────────────────────────────────
   Same category icons and colours as the admin map, but no Operational
   Priority anywhere: the accessible label names the category only. Colour is
   category identity, never severity or risk, and always paired with the icon. */

const publicIconCache = new Map<string, L.DivIcon>();
// A rounded-square badge with a short pointer and a soft ground shadow: the category glyph reads
// clearly at small sizes and every state shares one outline. The anchor is the pointer's tip.
const PIN_PATH = "M11 2h12a8 8 0 0 1 8 8v12a8 8 0 0 1-8 8h-3.2L17 34.5 14.2 30H11a8 8 0 0 1-8-8V10a8 8 0 0 1 8-8Z";

export function publicCategoryMarkerIcon(category: string, active = false): L.DivIcon {
  const key = `${category}|${active}`;
  const cached = publicIconCache.get(key);
  if (cached) return cached;
  const { color, icon: Glyph } = getCategoryMarkerSpec(category);
  const label = `${category} report`.replace(/"/g, "&quot;");
  const icon = L.divIcon({
    className: active ? "public-pin is-active" : "public-pin",
    html: `<div class="public-pin-body" role="img" aria-label="${label}"><svg class="public-pin-shape" width="34" height="40" viewBox="0 0 34 40" aria-hidden="true"><ellipse class="public-pin-ground" cx="17" cy="37" rx="5" ry="1.6"/><path d="${PIN_PATH}" fill="${color}"/><rect x="6.5" y="5.5" width="21" height="21" rx="6" fill="#fff" fill-opacity="0.16"/></svg><span class="public-pin-glyph">${iconSvgMarkup(Glyph, 15, glyphColor(color))}</span></div>`,
    iconSize: [34, 40],
    iconAnchor: [17, 37],
    // The popup tip stops just above the badge rather than overlapping it.
    popupAnchor: [0, -38],
  });
  publicIconCache.set(key, icon);
  return icon;
}

// Clusters never borrow a category colour, so a mixed group stays neutral (styled in globals.css).
// Three gentle size steps carry volume; colour never does.
export function publicClusterIcon(cluster: L.MarkerCluster, noun = "reports"): L.DivIcon {
  const count = cluster.getChildCount();
  const size = count < 10 ? 32 : count < 100 ? 38 : 44;
  return L.divIcon({
    className: "public-cluster",
    html: `<div class="public-cluster-badge" role="img" aria-label="${count} ${noun} nearby. Zoom in to see them." style="width:${size}px;height:${size}px">${count}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}
