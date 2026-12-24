"use client";

import { useState } from "react";
import type { StaffReportAttachment, TicketReport } from "@/lib/types/admin-tickets";
import { FlagBadge } from "@/components/features/admin/flagged/FlagBadge";
import { photoFlagDetail } from "@/components/features/admin/flagged/flagText";
import { PhotoGallery } from "@/components/ui/PhotoGallery";

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

// One report's photos on Ticket Detail: the whole photo (never cropped or stretched) letterboxed in
// a frame the same height as the location map beside it, then a compact grid of the shown photo's own evidence (its GPS, capture time, distance
// from the pin, device and the checks it tripped), which follows the photo on screen. Every photo's
// evidence stays in the page, hidden until its photo is shown. The report-level distance is the
// largest of the photo distances, never the main photo's own.
export function ReportPhotoEvidence({ report }: { report: TicketReport }) {
  const photos = [...report.attachments].sort((a, b) => a.position - b.position);
  const [index, setIndex] = useState(0);
  const reported = new Date(report.created_at).toLocaleDateString();

  const heading = <h3 className="text-xs font-medium text-muted-foreground">{photos.length > 1 ? `Photos (${photos.length})` : "Photo"}</h3>;
  if (photos.length === 0)
    return (
      <div className="flex flex-col gap-3">
        {heading}
        <p className="text-sm text-muted-foreground">No photos attached to this report.</p>
      </div>
    );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {heading}
      <PhotoGallery
        className="overflow-hidden rounded-lg border border-border"
        expandButton
        label={`Photos for report ${report.tracking_reference}`}
        layout="carousel"
        mainClassName="h-64 bg-muted sm:h-72 xl:h-80"
        onSelectedChange={setIndex}
        photos={photos.map((photo) => ({
          src: photo.image_url,
          alt: `Hazard evidence photo ${photo.position} of ${photos.length} for "${report.title}", reported ${reported}`,
        }))}
      />
      {photos.map((photo, i) => (
        <PhotoFacts hidden={i !== index} key={photo.position} photo={photo} reportId={report.id} submittedAt={report.created_at} />
      ))}
      {report.max_location_mismatch_m !== null && photos.length > 1 && (
        <p className="text-xs text-muted-foreground">Largest photo distance from pin: {report.max_location_mismatch_m.toFixed(0)} m</p>
      )}
    </div>
  );
}

function PhotoFacts({
  photo,
  hidden,
  reportId,
  submittedAt,
}: {
  photo: StaffReportAttachment;
  hidden: boolean;
  reportId: number;
  submittedAt: string;
}) {
  const exif = photo.exif_data;
  const lat = typeof exif?.GPSLatitude === "number" ? exif.GPSLatitude : null;
  const lng = typeof exif?.GPSLongitude === "number" ? exif.GPSLongitude : null;
  const camera = [exif?.Make, exif?.Model].filter((part): part is string => typeof part === "string" && part !== "").join(" ");
  return (
    <div data-testid={`report-photo-${reportId}-${photo.position}`} hidden={hidden}>
      <dl className="grid grid-cols-2 gap-x-5 gap-y-3">
        <Fact label="GPS">
          {lat !== null && lng !== null ? <span className="font-mono text-xs whitespace-nowrap tabular-nums">{lat.toFixed(5)}, {lng.toFixed(5)}</span> : <Muted>No GPS in the photo</Muted>}
        </Fact>
        <Fact label="Captured">{photo.exif_captured_at ? dateTime.format(new Date(photo.exif_captured_at)) : <Muted>No capture time</Muted>}</Fact>
        <Fact label="Distance from pin">
          {photo.location_mismatch_m !== null ? <span className="tabular-nums">{photo.location_mismatch_m.toFixed(0)} m</span> : <Muted>Not measured</Muted>}
        </Fact>
        <Fact label="Device">{camera || <Muted>Not recorded</Muted>}</Fact>
        <Fact className="col-span-full" label="Integrity flags">
          {photo.flags.length === 0 ? (
            <Muted>None</Muted>
          ) : (
            <ul className="mt-0.5 flex flex-col gap-1">
              {photo.flags.map((flag) => (
                <li className="flex flex-wrap items-center gap-x-2 gap-y-0.5" key={flag}>
                  <FlagBadge flag={flag} size="compact" />
                  <span className="text-xs text-muted-foreground">{photoFlagDetail(flag, photo, submittedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Fact>
      </dl>
    </div>
  );
}

// The space between label and value keeps each field readable as one line of text ("GPS 15.05571, …").
function Fact({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 ${className ?? ""}`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>{" "}
      <dd className="mt-0.5 text-[13px]/5 wrap-break-word">{children}</dd>
    </div>
  );
}

function Muted({ children }: { children: React.ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}
