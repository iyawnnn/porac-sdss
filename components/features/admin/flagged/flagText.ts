import type { StaffReportAttachment } from "@/lib/types/admin-tickets";

// Labels for the flag-type filter dropdown (bare prefixes, no instance
// data) — distinct from flagLabel below, which formats one flag instance
// off an actual report (may carry a `:`-delimited suffix).
export const FLAG_TYPE_LABELS: Record<string, string> = {
  LOCATION_MISMATCH: "Location mismatch (> 50 m)",
  STALE_EVIDENCE: "Stale evidence",
  MISSING_METADATA: "Missing metadata",
  TIMESTAMP_ANOMALY: "Timestamp anomaly",
  DUPLICATE_IMAGE: "Duplicate image",
  BOUNDARY_FALLBACK: "Boundary fallback",
};

export function moderationStatusLabel(status: string | null): string {
  if (status === null) return "Pending";
  if (status === "quarantined") return "Quarantined";
  if (status === "dismissed") return "Dismissed";
  if (status === "duplicate") return "Duplicate";
  return status;
}

export function flagLabel(flag: string): string {
  if (flag.startsWith("DUPLICATE_IMAGE:")) return "Duplicate image";
  if (flag.startsWith("BOUNDARY_FALLBACK:")) return "Barangay boundary fallback";
  return FLAG_TYPE_LABELS[flag] ?? flag;
}

type FlagPhoto = Pick<StaffReportAttachment, "position" | "location_mismatch_m" | "exif_captured_at">;

// The same explanation without the photo number, e.g. "81 m from the pin". Capture times are
// measured against the submission (submittedAt), as the check itself is.
export function photoFlagDetail(flag: string, photo: FlagPhoto, submittedAt: string): string {
  const hoursBefore = photo.exif_captured_at
    ? Math.round((new Date(submittedAt).getTime() - new Date(photo.exif_captured_at).getTime()) / 3_600_000)
    : null;
  let detail = flagLabel(flag).toLowerCase();
  if (flag === "LOCATION_MISMATCH" && photo.location_mismatch_m !== null) {
    detail = `${photo.location_mismatch_m.toFixed(0)} m from the pin`;
  } else if (flag === "STALE_EVIDENCE" && hoursBefore !== null) {
    detail = `captured ${hoursBefore} h before submission`;
  } else if (flag === "TIMESTAMP_ANOMALY" && hoursBefore !== null) {
    detail = `capture time ${-hoursBefore} h after submission`;
  } else if (flag === "MISSING_METADATA") {
    detail = "no capture time in the photo";
  } else if (flag.startsWith("DUPLICATE_IMAGE:")) {
    detail = `looks like a photo in report #${flag.split(":")[1]}`;
  }
  return detail;
}

// Every explanation for one of a report's flags, with what it was found on: one entry per photo
// that carries it ("Photo 2"), or the report-level boundary note ("Pin"). Empty when no photo row
// explains it (a legacy fallback row).
export function flagExplanations(
  flag: string,
  report: { attachments: StaffReportAttachment[]; created_at: string },
): { source: string; detail: string }[] {
  if (flag.startsWith("BOUNDARY_FALLBACK:")) {
    const [, barangayName, distanceM] = flag.split(":");
    return [{ source: "Pin", detail: `Snapped to ${barangayName}, ${distanceM} m outside its boundary` }];
  }
  return report.attachments
    .filter((photo) => photo.flags.includes(flag))
    .sort((a, b) => a.position - b.position)
    .map((photo) => {
      const detail = photoFlagDetail(flag, photo, report.created_at);
      return { source: `Photo ${photo.position}`, detail: detail.charAt(0).toUpperCase() + detail.slice(1) };
    });
}
