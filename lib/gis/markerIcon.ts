import L from "leaflet";

// Map pins stay neutral. Focal pins vary continuously by numeric Operational
// Priority; citizen and Ticket Detail pins carry no score.

const NEUTRAL_HEX = "#808c99";
const NEUTRAL_PIN = { diameter: 12, ringWidth: 1.5 };

function pinIcon(color: string, spec: { diameter: number; ringWidth: number; outerRing?: string }) {
  const outerRing = spec.outerRing ? `box-shadow:0 0 0 1px ${spec.outerRing};` : "";
  return L.divIcon({
    className: "",
    html: `<div style="background:${color};width:${spec.diameter}px;height:${spec.diameter}px;border-radius:50%;border:${spec.ringWidth}px solid white;${outerRing}"></div>`,
    iconSize: [spec.diameter, spec.diameter],
    iconAnchor: [spec.diameter / 2, spec.diameter / 2],
  });
}

// The round grey pin, carrying no score. Used wherever citizens or staff see
// a location without a system score attached.
export function neutralMarkerIcon() {
  return pinIcon(NEUTRAL_HEX, NEUTRAL_PIN);
}

// Used by the Focal map; size is a continuous numeric cue, not a band.
export function priorityMarkerIcon(priorityIndex: number | null) {
  const diameter = priorityIndex === null
    ? NEUTRAL_PIN.diameter
    : 12 + Math.round(Math.max(1, Math.min(100, priorityIndex)) * 0.08);
  return pinIcon(NEUTRAL_HEX, { diameter, ringWidth: diameter >= 18 ? 2 : 1.5 });
}

// The location-selection pin (citizen Report Hazard, staff location correction): a brand-green
// teardrop with a white outline, distinct from the round incident markers and clusters. Its bottom
// tip is the anchor, so the tip sits exactly on the chosen coordinate. Hover, drag and focus states
// live in globals.css (.sdss-select-pin); var(--brand) follows light/dark mode.
const SELECT_PIN = { width: 30, height: 40 };
export function selectionPinIcon() {
  return L.divIcon({
    className: "sdss-select-pin",
    html: `<svg aria-hidden="true" width="${SELECT_PIN.width}" height="${SELECT_PIN.height}" viewBox="0 0 30 40"><path d="M15 38.6C15 38.6 2 24.4 2 14.5 2 7.3 7.8 1.5 15 1.5S28 7.3 28 14.5C28 24.4 15 38.6 15 38.6Z" fill="var(--brand)" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/><circle cx="15" cy="14.5" r="4.75" fill="#fff"/></svg>`,
    iconSize: [SELECT_PIN.width, SELECT_PIN.height],
    iconAnchor: [SELECT_PIN.width / 2, 38.6],
  });
}
