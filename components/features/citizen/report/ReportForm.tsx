"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MapContainer, TileLayer, GeoJSON, Marker, useMap, useMapEvents } from "react-leaflet";
import type { Feature, FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import exifr from "exifr";
import imageCompression from "browser-image-compression";
import { CATEGORIES, MAX_REPORT_PHOTOS, SEVERITIES, SEVERITY_DESCRIPTIONS } from "@/lib/utils/validation";
import { LOCATION_MISMATCH_THRESHOLD_M, isLocationMismatch } from "@/lib/utils/location-mismatch";
import {
  NO_SEVERITY,
  chooseAnotherLevel,
  chooseSeverity,
  confirmCritical,
  needsCriticalConfirmation,
} from "@/lib/utils/severity-selection";
import { CircleAlert, CircleCheck, Ellipsis, ImagePlus, MapPin, Plus, RefreshCw, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { EmergencyNotice } from "@/components/features/citizen/emergency/EmergencyNotice";
import { officeLabel } from "@/lib/utils/citizen-report-copy";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MUNICIPALITY } from "@/lib/municipality-config";
import { selectionPinIcon } from "@/lib/gis/markerIcon";
import { getBarangayFeatureName } from "@/lib/gis/map-styles";
import { apiErrorMessage } from "@/lib/utils/api-error-message";
import { checkLocation, featureContainsPoint, type GeoSource } from "@/lib/utils/geo-contains";

const icon = selectionPinIcon();

const CITY_CENTER: [number, number] = [MUNICIPALITY.centerLat, MUNICIPALITY.centerLng];
const PORAC_BOUNDS: L.LatLngBoundsExpression = [
  [MUNICIPALITY.minLat, MUNICIPALITY.minLng],
  [MUNICIPALITY.maxLat, MUNICIPALITY.maxLng],
];
const PORAC_BOUNDS_OBJ = L.latLngBounds(PORAC_BOUNDS);

const FIELD_CLASS =
  "w-full h-11 px-3.5 text-base rounded-lg border border-input bg-background text-foreground outline-none transition-[border-color,box-shadow] duration-150 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-60";
const LABEL_CLASS = "mb-1.5 block text-sm font-medium text-foreground";
const CARD_CLASS = "rounded-xl border border-border bg-card";

function StepHeading({ step, title, description, aside }: { step: number; title: string; description: string; aside?: ReactNode }) {
  return (
    <div className="flex gap-3 border-b border-border px-5 py-4">
      <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background tabular-nums">
        {step}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-base leading-6 font-semibold text-foreground">{title}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      {aside}
    </div>
  );
}

// Same muted, theme-aware boundaries as the public map (.citizen-map in globals.css).
const MUNICIPALITY_STYLE: L.PathOptions = { className: "pm-municipality", weight: 2, fill: false, interactive: false };
const BARANGAY_STYLE: L.PathOptions = { className: "pm-barangay", weight: 1, color: "#000", fillColor: "#000", fillOpacity: 0 };
function bindBarangayTooltip(feature: Feature, layer: L.Layer) {
  (layer as L.Path).bindTooltip(`Brgy. ${getBarangayFeatureName(feature)}`, { sticky: true, direction: "top", className: "barangay-boundary-tooltip" });
}

type LocationCheck = ReturnType<typeof checkLocation>;
type GeoLoad = "pending" | "ready" | "failed";
type LocationSummary = "idle" | "processing" | "verified" | "missing" | "outside" | "unchecked";
type BarangayFeature = Feature<Polygon | MultiPolygon, { name?: string; NAME_4?: string; ADM4_EN?: string }>;

// One attached photo, identified by a stable key. `original` is what the citizen picked (its GPS is
// read from it); `sent` is the compressed copy that is uploaded, null while preparing or when it
// can't be sent. previewUrl is revoked by writePhotos when the item leaves the list.
interface PhotoItem {
  key: string;
  original: File;
  sent: File | null;
  previewUrl: string;
  status: "processing" | "ready" | "error";
  error: string | null;
  gps: L.LatLng | null;
}

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_PHOTO_BYTES = 10 * 1024 * 1024;
const HEIC_MESSAGE = "This photo format (HEIC) isn't supported. Choose Most Compatible in camera settings, or share the photo as JPG.";
const GEO_TIMEOUT_MS = 15_000;
const UNREADABLE_MESSAGE = "We couldn't read one of these photos. Choose it again.";

function isSupportedPhoto(file: File) {
  return /^image\/(jpeg|png|webp)$/i.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
}

function unsupportedMessage(file: File) {
  return /^image\/hei[cf]$/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
    ? HEIC_MESSAGE
    : "This file type isn't supported. Choose a JPEG, PNG or WebP photo.";
}

// The same file picked twice: same name, size and time, or else byte-identical (the server refuses
// byte-identical photos in one report). Throws if a file can't be read.
async function isSameFile(a: File, b: File) {
  if (a.size !== b.size) return false;
  if (a.name === b.name && a.lastModified === b.lastModified) return true;
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const left = new Uint8Array(x);
  const right = new Uint8Array(y);
  return left.every((byte, i) => byte === right[i]);
}

// Checks each picked file against the photos attached (and the earlier picks): the accepted files,
// and the first problem to show. `attached` is read again after each comparison, so a photo removed
// while the bytes were being read no longer counts as a duplicate.
async function screenPicked(picked: File[], attached: () => File[]) {
  let problem = "";
  const accepted: File[] = [];
  for (const file of picked) {
    if (!isSupportedPhoto(file)) {
      problem ||= unsupportedMessage(file);
      continue;
    }
    try {
      let duplicate = false;
      for (const other of [...attached(), ...accepted]) {
        if ((await isSameFile(file, other)) && (accepted.includes(other) || attached().includes(other))) {
          duplicate = true;
          break;
        }
      }
      if (duplicate) {
        problem ||= "This photo is already attached.";
        continue;
      }
    } catch {
      problem ||= UNREADABLE_MESSAGE;
      continue;
    }
    accepted.push(file);
  }
  return { accepted, problem };
}

function newPhotoItem(file: File): PhotoItem {
  return {
    key: crypto.randomUUID(),
    original: file,
    sent: null,
    previewUrl: URL.createObjectURL(file),
    status: "processing",
    error: null,
    gps: null,
  };
}

function MapController({ target, position }: { target: L.LatLng | null; position: L.LatLng | null }) {
  const map = useMap();

  useEffect(() => {
    map.setMaxBounds(PORAC_BOUNDS);
  }, [map]);

  useEffect(() => {
    const destination = target ?? position;
    if (destination) map.flyTo(destination, Math.max(map.getZoom(), 15));
  }, [target, position, map]);

  return null;
}

function LocationMarker({
  enabled,
  position,
  setPosition,
}: {
  enabled: boolean;
  position: L.LatLng | null;
  setPosition: (p: L.LatLng, source: "manual") => void;
}) {
  useMapEvents({
    click(e) {
      if (enabled) setPosition(e.latlng, "manual");
    },
  });

  if (!position) return null;

  return (
    <Marker
      position={position}
      draggable={enabled}
      icon={icon}
      title="Selected location"
      eventHandlers={{
        dragend(e) {
          if (enabled) setPosition((e.target as L.Marker).getLatLng(), "manual");
        },
      }}
    />
  );
}

function isInsidePoracBounds(point: L.LatLng) {
  return PORAC_BOUNDS_OBJ.contains(point);
}

function getBarangayName(feature: BarangayFeature) {
  return feature.properties?.name ?? feature.properties?.NAME_4 ?? feature.properties?.ADM4_EN ?? "Unknown";
}

function findBarangay(features: BarangayFeature[], point: L.LatLng | null) {
  if (!point) return null;
  const match = features.find((feature) => featureContainsPoint(feature, point.lat, point.lng));
  return match ? getBarangayName(match) : null;
}

function getRingCentroid(ring: Position[]) {
  let twiceArea = 0;
  let weightedLng = 0;
  let weightedLat = 0;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const lng1 = ring[j][0];
    const lat1 = ring[j][1];
    const lng2 = ring[i][0];
    const lat2 = ring[i][1];
    const cross = lng1 * lat2 - lng2 * lat1;
    twiceArea += cross;
    weightedLng += (lng1 + lng2) * cross;
    weightedLat += (lat1 + lat2) * cross;
  }

  if (Math.abs(twiceArea) < 1e-12) return null;
  return { lat: weightedLat / (3 * twiceArea), lng: weightedLng / (3 * twiceArea), area: twiceArea / 2 };
}

function getFeatureCentroid(feature: BarangayFeature) {
  const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  let totalArea = 0;
  let weightedLat = 0;
  let weightedLng = 0;

  for (const polygon of polygons) {
    const centroid = getRingCentroid(polygon[0]);
    if (!centroid) continue;
    const area = Math.abs(centroid.area);
    totalArea += area;
    weightedLat += centroid.lat * area;
    weightedLng += centroid.lng * area;
  }

  if (totalArea > 0) return L.latLng(weightedLat / totalArea, weightedLng / totalArea);

  const coordinates = polygons.flat(2);
  const average = coordinates.reduce(
    (acc, point) => ({ lat: acc.lat + point[1], lng: acc.lng + point[0] }),
    { lat: 0, lng: 0 }
  );
  return L.latLng(average.lat / coordinates.length, average.lng / coordinates.length);
}

// The one location instruction under the photo list. Each row already says what its own photo
// carries, so this only says what to do, and only while nothing is pinned.
function locationHint(status: LocationSummary, photoCount: number) {
  const one = photoCount === 1;
  if (status === "missing") return `${one ? "This photo has" : "These photos have"} no location. Place the pin on the map.`;
  if (status === "outside") return `${one ? "The photo location is" : "No photo location is"} ${one ? "outside" : "inside"} Porac. Place the pin on the map.`;
  if (status === "unchecked") return "We couldn't check the photo locations. Place the pin on the map.";
  return "";
}

function photoStatusText(photo: PhotoItem, check: LocationCheck | null) {
  if (photo.status === "processing") return { text: "Preparing photo…", tone: "text-muted-foreground" };
  if (photo.error) return { text: photo.error, tone: "text-danger-ink" };
  if (check === "inside") return { text: "Location found", tone: "text-status-resolved-ink" };
  if (check === "pending") return { text: "Checking location…", tone: "text-muted-foreground" };
  if (check === "unknown") return { text: "Location couldn't be checked", tone: "text-muted-foreground" };
  if (check === "outside") return { text: "Location outside Porac", tone: "text-danger-ink" };
  return { text: "No location data", tone: "text-muted-foreground" };
}

// "Photo 3's location is", "Photos 2 and 3 are": the subject of the 50 m warning.
function farPhotoSubject(numbers: number[], photoCount: number) {
  if (photoCount === 1) return "The photo's location is";
  if (numbers.length === 1) return `Photo ${numbers[0]}'s location is`;
  return `Photos ${new Intl.ListFormat("en-GB").format(numbers.map(String))} are`;
}

export default function ReportForm() {
  const [manualPin, setManualPin] = useState<L.LatLng | null>(null);
  // A pin set from a photo that was then removed or replaced, kept until another photo sets one.
  const [keptPin, setKeptPin] = useState<L.LatLng | null>(null);
  const [searchTarget, setSearchTarget] = useState<L.LatLng | null>(null);
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [picking, setPicking] = useState(false);
  const [photoMessage, setPhotoMessage] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [barangayFeatures, setBarangayFeatures] = useState<BarangayFeature[]>([]);
  const [municipalBoundary, setMunicipalBoundary] = useState<FeatureCollection | null>(null);
  // Each geometry file's load state; photo GPS sets the pin only on a confirmed polygon match.
  const [geoState, setGeoState] = useState<{ barangays: GeoLoad; boundary: GeoLoad }>({ barangays: "pending", boundary: "pending" });
  const [locationError, setLocationError] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  // The last attempt failed in a way the same request may fix (network or server error).
  const [retryable, setRetryable] = useState(false);
  // Critical needs the citizen's confirmation (lib/utils/severity-selection.ts).
  const [severityChoice, setSeverityChoice] = useState(NO_SEVERITY);
  const formRef = useRef<HTMLFormElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  // The photo the replace picker is open for, by key (null when it isn't open).
  const replaceKeyRef = useRef<string | null>(null);
  // Idempotency key for the current payload, in memory only (spec §4.5): reused while the
  // fingerprint is unchanged so a retry replays instead of creating a second report.
  const attemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  // Synchronous guards: state updates land a render later, a second click lands now.
  const submittingRef = useRef(false);
  const pickingRef = useRef(false);
  const mountedRef = useRef(false);
  // The current photo list, read by async work so it never writes back a stale copy.
  const photosRef = useRef<PhotoItem[]>([]);
  // Control to focus after a photo is removed or reordered (its own button may be gone).
  const pendingFocusRef = useRef<{ target: { key: string; control: "menu" | "remove" } | "add"; from: Element | null } | null>(null);

  const geoSources = useMemo<GeoSource[]>(
    () => [
      geoState.barangays === "ready" ? barangayFeatures : geoState.barangays,
      geoState.boundary === "ready" ? (municipalBoundary?.features ?? []) : geoState.boundary,
    ],
    [geoState, barangayFeatures, municipalBoundary],
  );
  // Checked against the same Porac geometry the map draws; the rectangle alone never confirms a point.
  function locationCheck(point: L.LatLng): LocationCheck {
    return isInsidePoracBounds(point) ? checkLocation(geoSources, point.lat, point.lng) : "outside";
  }
  const insidePorac = (point: L.LatLng) => locationCheck(point) === "inside";
  const photoPinIndex = (list: PhotoItem[]) => list.findIndex((photo) => photo.gps !== null && insidePorac(photo.gps));

  // The pin follows the first photo (in order) whose GPS is inside Porac until the citizen moves it.
  const pinPhotoIndex = photoPinIndex(photos);
  const position = manualPin ?? (pinPhotoIndex >= 0 ? photos[pinPhotoIndex].gps : keptPin);
  const locked = status === "submitting";
  const processingPhoto = photos.some((photo) => photo.status === "processing");
  const hasReadyPhoto = photos.some((photo) => photo.status === "ready");
  const mapEnabled = hasReadyPhoto && !locked;
  const detectedBarangay = useMemo(() => findBarangay(barangayFeatures, position), [barangayFeatures, position]);
  // Read by async callbacks, which would otherwise see the render they started in.
  const latestRef = useRef({ manualPin, insidePorac });

  useEffect(() => {
    latestRef.current = { manualPin, insidePorac };
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
      photosRef.current = [];
    };
  }, []);

  // A cancelled replace picker must not leave its target behind for the next pick.
  useEffect(() => {
    const input = replaceInputRef.current;
    const clear = () => {
      replaceKeyRef.current = null;
    };
    input?.addEventListener("cancel", clear);
    return () => input?.removeEventListener("cancel", clear);
  }, []);

  // Moves focus once its target is enabled (Replace and Add are disabled while picking), and only
  // if focus is still where the action left it: on the button that started it, or lost to <body>.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    const active = document.activeElement;
    if (active !== pending.from && active !== document.body && active !== null) {
      pendingFocusRef.current = null;
      return;
    }
    const { target } = pending;
    const element =
      target === "add"
        ? addInputRef.current
        : formRef.current?.querySelector<HTMLElement>(`[data-photo-key="${target.key}"] [data-focus="${target.control}"]`);
    if (element?.matches(":disabled")) return;
    pendingFocusRef.current = null;
    element?.focus();
  }, [photos, picking]);

  // Each file counts as soon as it arrives; a stalled request fails after GEO_TIMEOUT_MS.
  useEffect(() => {
    const load = (url: string) =>
      fetch(url, { signal: AbortSignal.timeout(GEO_TIMEOUT_MS) }).then((res) =>
        res.ok ? (res.json() as Promise<FeatureCollection>) : Promise.reject(new Error(`${url} unavailable`)),
      );
    load("/assets/gis/porac_barangays.json")
      .then((data) => {
        setBarangayFeatures(data.features.filter((feature): feature is BarangayFeature => {
          return feature.geometry?.type === "Polygon" || feature.geometry?.type === "MultiPolygon";
        }));
        setGeoState((state) => ({ ...state, barangays: "ready" }));
      })
      .catch(() => setGeoState((state) => ({ ...state, barangays: "failed" })));
    load("/assets/gis/porac_osm_boundary.json")
      .then((data) => {
        setMunicipalBoundary(data);
        setGeoState((state) => ({ ...state, boundary: "ready" }));
      })
      .catch(() => setGeoState((state) => ({ ...state, boundary: "failed" })));
  }, []);


  const barangayGeoJson = useMemo<FeatureCollection | null>(() => {
    if (barangayFeatures.length === 0) return null;
    return { type: "FeatureCollection", features: barangayFeatures };
  }, [barangayFeatures]);

  const searchOptions = useMemo(() => {
    return barangayFeatures
      .map((feature) => {
        const center = getFeatureCentroid(feature);
        return { label: getBarangayName(feature), lat: center.lat, lng: center.lng };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [barangayFeatures]);

  // Photos whose GPS is more than 50 m from the pin; the server flags each of them for review.
  const farPhotos = photos.flatMap((photo, index) =>
    position && photo.gps && isLocationMismatch(position.distanceTo(photo.gps)) ? [index + 1] : [],
  );

  const pinText = useMemo(() => {
    if (!position) return "No pin selected";
    return `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`;
  }, [position]);

  const pinSourceText = manualPin
    ? "Set manually."
    : pinPhotoIndex === 0
      ? "Set from photo GPS. Drag the pin to fine-tune."
      : pinPhotoIndex > 0
        ? `Set from photo ${pinPhotoIndex + 1}'s location. Drag the pin to fine-tune.`
        : keptPin
          ? "Set from a removed photo. Drag the pin to fine-tune."
          : "Upload a geotagged photo or click inside Porac.";

  const gpsChecks = photos.flatMap((photo) => (photo.gps ? [locationCheck(photo.gps)] : []));
  const locationSummary: LocationSummary =
    photos.length === 0
      ? "idle"
      : pinPhotoIndex >= 0
        ? "verified"
        : processingPhoto || gpsChecks.includes("pending")
          ? "processing"
          : gpsChecks.includes("unknown")
            ? "unchecked"
            : gpsChecks.length > 0
              ? "outside"
              : "missing";

  function setPosition(p: L.LatLng, source: "manual") {
    if ((!mapEnabled || submittingRef.current) && source === "manual") return;
    if (!isInsidePoracBounds(p)) {
      setLocationError("Selected location is outside Porac municipality bounds.");
      return;
    }
    setLocationError("");
    setManualPin(p);
    setSearchTarget(null);
  }

  function handleSearchChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const selected = searchOptions[Number(e.target.value)];
    if (!selected || !mapEnabled) return;
    const target = L.latLng(selected.lat, selected.lng);
    if (!isInsidePoracBounds(target)) return;
    setSearchTarget(target);
  }

  // The one way the photo list changes. It revokes the preview of every photo that leaves the list,
  // and (row 14 of the spec's edge cases) when the photo that set the pin goes and no other photo
  // can set it, keeps the pin where it is rather than dropping it.
  function writePhotos(update: (current: PhotoItem[]) => PhotoItem[]) {
    const current = photosRef.current;
    const next = update(current);
    const nextKeys = new Set(next.map((photo) => photo.key));
    current.filter((photo) => !nextKeys.has(photo.key)).forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    const { manualPin: manual, insidePorac: inside } = latestRef.current;
    const pinPhoto = current.find((photo) => photo.gps !== null && inside(photo.gps));
    if (!manual && pinPhoto?.gps && !next.some((photo) => photo.gps !== null && inside(photo.gps))) {
      setKeptPin(pinPhoto.gps);
    }
    photosRef.current = next;
    setPhotos(next);
  }

  // Applies an async result to a photo still in the CURRENT list; a removed photo's result is dropped.
  function updatePhoto(key: string, patch: Partial<PhotoItem>) {
    if (!mountedRef.current || !photosRef.current.some((photo) => photo.key === key)) return;
    writePhotos((current) => current.map((photo) => (photo.key === key ? { ...photo, ...patch } : photo)));
  }

  // GPS comes from the original (compression keeps EXIF only for JPEG). The compressed copy is sent;
  // if compression fails, the original is sent only when it is within the server's 8 MB limit.
  async function preparePhoto(key: string, file: File) {
    try {
      const gps = await exifr.gps(file);
      if (typeof gps?.latitude === "number" && typeof gps?.longitude === "number") {
        updatePhoto(key, { gps: L.latLng(gps.latitude, gps.longitude) });
      }
    } catch {
      // No readable GPS: the citizen pins the location by hand.
    }

    try {
      const compressed = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1920, preserveExif: true });
      updatePhoto(key, { status: "ready", sent: new File([compressed], file.name, { type: compressed.type || file.type }) });
    } catch {
      updatePhoto(
        key,
        file.size <= MAX_PHOTO_BYTES
          ? { status: "ready", sent: file }
          : { status: "error", error: "This photo is too large. Choose a photo under 8 MB." },
      );
    }
  }

  function resetForPick(problem: string) {
    setPhotoMessage(problem);
    setMessage("");
    setStatus("idle");
    setSearchTarget(null);
    setLocationError("");
  }

  // Picking is serialized (the inputs are disabled until it finishes) and committed against the
  // current list, so a removal or reorder made while files were being compared is never undone.
  function handleAddPhotos(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const picked = Array.from(input.files ?? []);
    // Cleared so choosing the same file again still fires a change.
    input.value = "";
    void addPhotos(picked);
  }

  // Files dropped on the photo area go through the same checks as picked ones.
  function handleDropPhotos(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    if (addInputRef.current?.matches(":disabled")) return;
    void addPhotos(Array.from(e.dataTransfer.files));
  }

  async function addPhotos(picked: File[]) {
    if (picked.length === 0 || pickingRef.current || submittingRef.current) return;
    pickingRef.current = true;
    setPicking(true);
    try {
      const screened = await screenPicked(picked, () => photosRef.current.map((photo) => photo.original));
      if (!mountedRef.current) return;
      const free = MAX_REPORT_PHOTOS - photosRef.current.length;
      const files = screened.accepted.slice(0, Math.max(free, 0));
      const problem = screened.problem || (screened.accepted.length > files.length ? `Only ${MAX_REPORT_PHOTOS} photos can be attached.` : "");
      resetForPick(problem);
      const items = files.map(newPhotoItem);
      if (items.length === 0) return;
      writePhotos((current) => [...current, ...items]);
      items.forEach((item) => void preparePhoto(item.key, item.original));
    } finally {
      pickingRef.current = false;
      if (mountedRef.current) setPicking(false);
    }
  }

  async function handleReplacePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    const targetKey = replaceKeyRef.current;
    replaceKeyRef.current = null;
    if (!file || !targetKey || pickingRef.current || submittingRef.current) return;
    pickingRef.current = true;
    setPicking(true);
    try {
      const others = () => photosRef.current.filter((photo) => photo.key !== targetKey).map((photo) => photo.original);
      const screened = await screenPicked([file], others);
      if (!mountedRef.current) return;
      resetForPick(screened.problem);
      // The photo being replaced may have been removed meanwhile; then there is nothing to replace.
      if (screened.accepted.length === 0 || !photosRef.current.some((photo) => photo.key === targetKey)) return;
      const item = newPhotoItem(screened.accepted[0]);
      writePhotos((current) => current.map((photo) => (photo.key === targetKey ? item : photo)));
      pendingFocusRef.current = { target: { key: item.key, control: "menu" }, from: document.activeElement };
      void preparePhoto(item.key, item.original);
    } finally {
      pickingRef.current = false;
      if (mountedRef.current) setPicking(false);
    }
  }

  function replacePhoto(key: string) {
    replaceKeyRef.current = key;
    replaceInputRef.current?.click();
  }

  function removePhoto(key: string) {
    const current = photosRef.current;
    const index = current.findIndex((photo) => photo.key === key);
    const survivor = current[index + 1] ?? current[index - 1];
    pendingFocusRef.current = { target: survivor ? { key: survivor.key, control: "remove" } : "add", from: document.activeElement };
    setPhotoMessage("");
    writePhotos((list) => list.filter((photo) => photo.key !== key));
  }

  function makeMainPhoto(key: string) {
    pendingFocusRef.current = { target: { key, control: "menu" }, from: document.activeElement };
    writePhotos((list) => [...list.filter((photo) => photo.key === key), ...list.filter((photo) => photo.key !== key)]);
  }

  // When the Critical dialog closes, focus the level that is now selected
  // (the restored one after "Choose another level"), not the Critical option
  // that opened it.
  function focusSelectedSeverity(event: Event) {
    const options = formRef.current?.querySelectorAll<HTMLInputElement>('input[name="citizen_severity"]');
    const selected = Array.from(options ?? []).find((option) => option.checked) ?? options?.[0];
    if (!selected) return;
    event.preventDefault();
    selected.focus();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submittingRef.current || pickingRef.current) return;
    const submitted = photosRef.current;
    if (submitted.length === 0) {
      setStatus("error");
      setMessage("Attach at least one photo.");
      return;
    }
    const failedIndex = submitted.findIndex((photo) => !photo.sent);
    if (failedIndex >= 0) {
      setStatus("error");
      setMessage(`Photo ${failedIndex + 1} can't be sent. Remove or replace it.`);
      return;
    }
    if (submitted.reduce((total, photo) => total + (photo.sent?.size ?? 0), 0) > MAX_TOTAL_PHOTO_BYTES) {
      setStatus("error");
      setMessage("These photos are too large together. Remove one or retake at a lower resolution.");
      return;
    }
    if (!position) {
      setStatus("error");
      setMessage("Please select a hazard location inside Porac.");
      return;
    }
    if (!isInsidePoracBounds(position)) {
      setStatus("error");
      setMessage("Selected location is outside Porac municipality bounds.");
      return;
    }
    if (needsCriticalConfirmation(severityChoice)) {
      setSeverityChoice((s) => ({ ...s, confirming: s.confirming ?? { previous: null } }));
      return;
    }

    // Built before anything is disabled: disabled fields are left out of FormData.
    const form = new FormData(e.currentTarget);
    form.set("lat", String(position.lat));
    form.set("lng", String(position.lng));
    const sent = submitted.map((photo) => photo.sent as File);
    sent.forEach((file) => form.append("images", file));
    const fingerprint = JSON.stringify([
      ...["title", "description", "category", "citizen_severity", "lat", "lng"].map((field) => form.get(field)),
      ...submitted.map((photo, index) => [photo.original.name, photo.original.lastModified, sent[index].size, sent[index].type]),
    ]);
    if (attemptRef.current?.fingerprint !== fingerprint) {
      attemptRef.current = { fingerprint, key: crypto.randomUUID() };
    }
    const attemptKey = attemptRef.current.key;
    form.set("client_submission_id", attemptKey);

    // Every edit (photos, pin, fields) is frozen from here until the request settles.
    submittingRef.current = true;
    setStatus("submitting");
    setRetryable(false);

    let succeeded = false;
    try {
      const res = await fetch("/api/reports", { method: "POST", body: form });
      const data = await res.json().catch(() => null);
      // A 2xx whose body was lost or incomplete is not a receipt: keep everything (and the key) so
      // the retry replays the same submission instead of creating another.
      const receipt = res.ok && typeof data?.reportId === "number" && typeof data?.trackingReference === "string";

      if (receipt) {
        setStatus("success");
        // Flags are internal review signals (EXIF/GPS/staleness/duplicate checks) —
        // never shown as raw codes to the citizen; the report goes through review
        // either way, so a short neutral note is enough here.
        const flagNote: string = data?.needsReview
          ? " This report has been flagged for additional review by city staff."
          : "";
        // The tracking reference and the office's full name (manuscript
        // revision Phase 6, step 6b) — not the internal ticket number or the
        // raw office code.
        setMessage(
          `Report submitted. Tracking reference: ${data?.trackingReference}. Barangay: ${data?.barangay}. Handled by the ${officeLabel(data?.assignedOffice)}.${flagNote}`,
        );
        // Clears what this submission sent: its key, its photos and the pin and fields it used.
        if (attemptRef.current?.key === attemptKey) attemptRef.current = null;
        const sentKeys = new Set(submitted.map((photo) => photo.key));
        if (mountedRef.current) {
          formRef.current?.reset();
          writePhotos((current) => current.filter((photo) => !sentKeys.has(photo.key)));
          setPhotoMessage("");
          setManualPin(null);
          setKeptPin(null);
          setSearchTarget(null);
          setSeverityChoice(NO_SEVERITY);
        }
        succeeded = true;
      } else if (res.ok) {
        setRetryable(true);
        setMessage("We couldn't confirm your report was received. Try again: it won't be submitted twice.");
      } else {
        // The key is kept on every failure; any edit changes the fingerprint and so the key.
        setRetryable(res.status >= 500);
        const fallback =
          res.status === 429
            ? "Too many reports were submitted from this network. Please try again later."
            : res.status === 413
              ? "These photos are too large. Each photo must be under 8 MB and all photos under 10 MB together."
              : "We couldn't submit your report. Please try again.";
        setMessage(apiErrorMessage(data, fallback));
      }
    } catch {
      setRetryable(true);
      setMessage("We couldn't submit your report. Please try again.");
    } finally {
      submittingRef.current = false;
      if (!succeeded) setStatus("error");
    }
  }

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <header>
        <h1 className="text-2xl/8 font-semibold tracking-tight text-foreground">Report a Hazard</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add photos, pin where it is, and describe it. Municipal personnel review every report.
        </p>
      </header>

      <EmergencyNotice />

      {/* Steps follow the real order: a photo unlocks the map, then the details. On desktop the
          photo and map stack on the left while the details stay in view on the right. */}
      <form ref={formRef} onSubmit={handleSubmit} aria-busy={locked} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        {/* Disabled while a submission is in flight, so nothing can change under it. */}
        <fieldset disabled={locked} className="contents">
        <div className="flex min-w-0 flex-col gap-6">
          <section className={CARD_CLASS}>
            <StepHeading
              step={1}
              title="Photos"
              description="Up to 3 photos. The first is the main photo."
              aside={
                <span aria-live="polite" className="shrink-0 self-center text-sm text-muted-foreground tabular-nums">
                  {photos.length > 0 ? (
                    <>
                      {photos.length} of {MAX_REPORT_PHOTOS}
                      <span className="sr-only"> photos attached</span>
                    </>
                  ) : (
                    <span className="sr-only">No photos attached</span>
                  )}
                </span>
              }
            />
            <div className="flex flex-col gap-3 p-5">
              <input
                ref={replaceInputRef}
                type="file"
                accept="image/*"
                tabIndex={-1}
                aria-hidden="true"
                onChange={handleReplacePhoto}
                className="hidden"
              />
              {/* One container: the attached photos as divided rows, then the add row; with no photos,
                  the dashed dropzone. Dropped files go through the same checks as picked ones. */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!addInputRef.current?.matches(":disabled")) setDragOver(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
                }}
                onDrop={handleDropPhotos}
                className={`overflow-hidden rounded-lg border transition-colors duration-150 ${
                  photos.length === 0 ? "border-dashed border-input" : "border-border"
                } ${dragOver ? "border-ring bg-muted/50" : ""}`}
              >
                {photos.length > 0 && (
                  <ol className="divide-y divide-border" aria-label="Attached photos">
                    {photos.map((photo, index) => {
                      const state = photoStatusText(photo, photo.gps ? locationCheck(photo.gps) : null);
                      return (
                        <li
                          key={photo.key}
                          data-photo-key={photo.key}
                          data-testid={`report-photo-tile-${index + 1}`}
                          className="flex items-center gap-3 py-2 pr-1 pl-2"
                        >
                          <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-muted">
                            {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL preview, not an optimizable asset */}
                            <img src={photo.previewUrl} alt={`Photo ${index + 1} of ${photos.length}`} className="size-full object-cover" />
                            {photo.status === "processing" && (
                              <span className="absolute inset-0 flex items-center justify-center bg-card/60">
                                <Spinner aria-label="Preparing photo" className="text-foreground" />
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            {/* Truncated on screen; the full name stays in the text (and the tooltip). */}
                            <span title={photo.original.name} className="block truncate text-sm font-medium text-foreground">
                              {photo.original.name}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {index === 0 && <span className="font-medium text-foreground">Main · </span>}
                              <span className={state.tone}>{state.text}</span>
                            </span>
                          </span>
                          <span className="flex shrink-0">
                            <DropdownMenu modal={false}>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-lg"
                                  className="size-11 shrink-0"
                                  data-focus="menu"
                                  aria-label={`Photo ${index + 1} options`}
                                >
                                  <Ellipsis aria-hidden="true" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="max-w-72 min-w-44">
                                <DropdownMenuLabel className="font-normal break-all text-muted-foreground">{photo.original.name}</DropdownMenuLabel>
                                <DropdownMenuItem className="min-h-11 px-3" disabled={picking} onSelect={() => replacePhoto(photo.key)}>
                                  <RefreshCw aria-hidden="true" />
                                  Replace photo
                                </DropdownMenuItem>
                                {index > 0 && (
                                  <DropdownMenuItem className="min-h-11 px-3" onSelect={() => makeMainPhoto(photo.key)}>
                                    <Star aria-hidden="true" />
                                    Make main photo
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-lg"
                              className="size-11 shrink-0"
                              data-focus="remove"
                              aria-label={`Remove photo ${index + 1}`}
                              title="Remove"
                              onClick={() => removePhoto(photo.key)}
                            >
                              <X aria-hidden="true" />
                            </Button>
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {/* The add input; the dropzone or the add row is its label. */}
                <input
                  ref={addInputRef}
                  id="photo"
                  type="file"
                  accept="image/*"
                  multiple
                  aria-label="Add photos"
                  disabled={picking || photos.length >= MAX_REPORT_PHOTOS}
                  onChange={handleAddPhotos}
                  className="peer sr-only"
                />
                {photos.length === 0 ? (
                  <label
                    htmlFor="photo"
                    className="flex cursor-pointer flex-col items-center gap-1 px-4 py-8 text-center transition-colors duration-150 hover:bg-muted/50 peer-focus-visible:bg-muted/50 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/30 peer-focus-visible:ring-inset peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
                  >
                    <ImagePlus aria-hidden="true" className="mb-1 size-6 text-muted-foreground" />
                    <span className="text-sm font-medium text-foreground">Add photos</span>
                    <span className="text-sm text-muted-foreground">or drop them here. JPG, PNG or WebP.</span>
                  </label>
                ) : photos.length < MAX_REPORT_PHOTOS ? (
                  <label
                    htmlFor="photo"
                    className="flex min-h-11 cursor-pointer items-center gap-2 border-t border-border px-3 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted/50 peer-focus-visible:bg-muted/50 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/30 peer-focus-visible:ring-inset peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
                  >
                    <Plus aria-hidden="true" className="size-4 text-muted-foreground" />
                    Add photos
                    <span className="ml-auto font-normal text-muted-foreground">{MAX_REPORT_PHOTOS - photos.length} more</span>
                  </label>
                ) : null}
              </div>
              {photoMessage && (
                <p role="alert" className="text-sm text-danger-ink">
                  {photoMessage}
                </p>
              )}
              {!position && locationHint(locationSummary, photos.length) && (
                <p className="flex items-start gap-2 text-sm text-warning-ink">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  {locationHint(locationSummary, photos.length)}
                </p>
              )}
            </div>
          </section>

          <section className={CARD_CLASS}>
            <StepHeading step={2} title="Location" description="Pin the exact spot inside Porac, or pick a barangay to jump there." />
            <div className="flex flex-col gap-4 p-5">
              <div>
                <label htmlFor="location-search" className={LABEL_CLASS}>
                  Barangay Search
                </label>
                <select id="location-search" className={FIELD_CLASS} onChange={handleSearchChange} disabled={!mapEnabled} defaultValue="">
                  <option value="">Search Porac barangays</option>
                  {searchOptions.map((option, index) => (
                    <option key={option.label} value={index}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* isolate keeps Leaflet's panes and controls (z-index 400-1000) and
                  the photo-first overlay inside the map box, below the Critical
                  severity dialog (z-50). */}
              <div className={`citizen-map relative isolate h-96 w-full overflow-hidden rounded-lg border border-border sm:h-[28rem] ${!mapEnabled ? "bg-muted" : ""}`}>
                <div className={!mapEnabled ? "h-full w-full opacity-45 grayscale pointer-events-none" : "h-full w-full"}>
                  <MapContainer
                    center={CITY_CENTER}
                    zoom={MUNICIPALITY.defaultZoom}
                    minZoom={11}
                    maxBounds={PORAC_BOUNDS}
                    maxBoundsViscosity={1}
                    className="h-full w-full"
                  >
                    <TileLayer
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      attribution="&copy; OpenStreetMap contributors"
                      className="map-tile-muted"
                    />
                    {municipalBoundary && <GeoJSON data={municipalBoundary} style={() => MUNICIPALITY_STYLE} />}
                    {barangayGeoJson && (
                      <GeoJSON data={barangayGeoJson} style={() => BARANGAY_STYLE} onEachFeature={bindBarangayTooltip} />
                    )}
                    <MapController target={searchTarget} position={position} />
                    <LocationMarker enabled={mapEnabled} position={position} setPosition={setPosition} />
                  </MapContainer>
                </div>
                {!hasReadyPhoto && (
                  <div className="absolute inset-0 z-[500] flex items-center justify-center bg-card/70 px-6 text-center text-sm font-medium text-foreground">
                    Please upload a photo first to enable map location pinning.
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                  <MapPin aria-hidden="true" className="size-4 shrink-0" />
                  <span className="font-mono text-xs text-foreground tabular-nums">{pinText}</span>
                  <span>{pinSourceText}</span>
                </p>
                {detectedBarangay && (
                  <p className="inline-flex w-fit items-center gap-1.5 rounded-md bg-muted px-2.5 py-1 font-medium text-foreground">
                    Detected Barangay: {detectedBarangay}
                  </p>
                )}
                {farPhotos.length > 0 && (
                  <p className="flex items-start gap-2 text-warning-ink">
                    <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {farPhotoSubject(farPhotos, photos.length)} more than {LOCATION_MISMATCH_THRESHOLD_M} m from the pin, so this report will be flagged for review.
                  </p>
                )}
                {!detectedBarangay && position && geoState.barangays === "ready" && (
                  <p className="text-warning-ink">The selected location is outside Porac&apos;s barangay boundaries. Move the pin to a location inside Porac.</p>
                )}
                {locationError && <p className="text-danger-ink">{locationError}</p>}
              </div>
            </div>
          </section>
        </div>

        <section className={`${CARD_CLASS} lg:sticky lg:top-6`}>
          <StepHeading step={3} title="Details" description="What is it, and how serious is it?" />
          <div className="flex flex-col gap-5 p-5">
            <div>
              <label htmlFor="title" className={LABEL_CLASS}>
                Title
              </label>
              <input id="title" name="title" required maxLength={200} placeholder="e.g. Deep pothole near the market" className={FIELD_CLASS} />
            </div>

            <div>
              <label htmlFor="category" className={LABEL_CLASS}>
                Category
              </label>
              <select id="category" name="category" required className={FIELD_CLASS}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="description" className={LABEL_CLASS}>
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <textarea
                id="description"
                name="description"
                rows={3}
                maxLength={2000}
                placeholder="Anything that helps personnel find or understand it"
                className={`${FIELD_CLASS} h-auto min-h-24 resize-y py-2.5`}
              />
            </div>

            <fieldset className="min-w-0">
              <legend className={LABEL_CLASS}>Severity</legend>
              <div className="flex flex-col gap-2">
                {SEVERITIES.map((s) => (
                  <label
                    key={s}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-border px-3.5 py-2.5 transition-colors duration-150 hover:bg-muted/50 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/20"
                  >
                    <input
                      type="radio"
                      name="citizen_severity"
                      value={s}
                      required
                      checked={severityChoice.severity === s}
                      onChange={() => setSeverityChoice((current) => chooseSeverity(current, s))}
                      aria-labelledby={`severity-${s.toLowerCase()}-name`}
                      aria-describedby={`severity-${s.toLowerCase()}-description`}
                      className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                    />
                    <span className="min-w-0">
                      <span id={`severity-${s.toLowerCase()}-name`} className="block text-sm font-medium text-foreground">
                        {s}
                      </span>
                      <span id={`severity-${s.toLowerCase()}-description`} className="mt-0.5 block text-sm text-muted-foreground">
                        {SEVERITY_DESCRIPTIONS[s]}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {photos.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Photos: {photos.length} attached
              </p>
            )}

            <Button
              type="submit"
              disabled={locked || picking || processingPhoto || photos.length === 0}
              aria-busy={status === "submitting"}
              className="h-12 w-full gap-2 text-base hover:bg-primary-hover active:bg-primary-pressed active:not-aria-[haspopup]:translate-y-0"
            >
              {status === "submitting" ? "Uploading photos…" : retryable ? "Try again" : "Submit Report"}
              {status === "submitting" && <Spinner aria-label="Submitting report" />}
            </Button>

            <div role={status === "error" ? "alert" : undefined} aria-live="polite">
              {message && (
                <div
                  className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm ${
                    status === "error"
                      ? "border-danger-edge bg-danger-tint text-danger-ink"
                      : "border-status-resolved-dot/30 bg-status-resolved-tint text-status-resolved-ink"
                  }`}
                >
                  {status === "error" ? (
                    <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  ) : (
                    <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p>{message}</p>
                    {status === "success" && (
                      <a href="/reports" className="mt-1.5 inline-block font-medium underline underline-offset-4">
                        View my reports
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
        </fieldset>
      </form>

      {/* Closing with Escape or the overlay counts as "Choose another level". */}
      <Dialog
        open={severityChoice.confirming !== null}
        onOpenChange={(open) => {
          if (!open) setSeverityChoice(chooseAnotherLevel);
        }}
      >
        <DialogContent className="sm:max-w-md" showCloseButton={false} onCloseAutoFocus={focusSelectedSeverity}>
          <DialogHeader>
            <DialogTitle>Confirm Critical severity</DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-2">
                <p>
                  Critical means immediate serious danger, or the area or service is effectively blocked or unusable.
                  Is that what you&apos;re seeing?
                </p>
                <p className="font-medium text-danger-ink">
                  If you or someone else is in immediate danger, contact the appropriate emergency service right away.
                  Submitting a report does not dispatch help.
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSeverityChoice(chooseAnotherLevel)}>
              Choose another level
            </Button>
            <Button onClick={() => setSeverityChoice(confirmCritical)}>Yes, it&apos;s Critical</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
