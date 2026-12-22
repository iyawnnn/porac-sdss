import type { StaffReportAttachment, TicketReport } from "@/lib/types/admin-tickets";
import { FlagBadge } from "@/components/features/admin/flagged/FlagBadge";
import { photoFlagDetail } from "@/components/features/admin/flagged/flagText";
import { PhotoGallery } from "@/components/ui/PhotoGallery";

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });

// One report's photos on Ticket Detail: the gallery, then each photo's own evidence. The report-level
// distance is the largest of the photo distances, never the main photo's own.
export function ReportPhotoEvidence({ report }: { report: TicketReport }) {
  const photos = [...report.attachments].sort((a, b) => a.position - b.position);
  const reported = new Date(report.created_at).toLocaleDateString();

  return (
    <div className="flex flex-col gap-2">
      <PhotoGallery
        className="overflow-hidden rounded-lg bg-muted"
        label={`Photos for report ${report.tracking_reference}`}
        layout="carousel"
        mainClassName="h-56 sm:h-64"
        photos={photos.map((photo) => ({
          src: photo.image_url,
          alt: `Hazard evidence photo ${photo.position} of ${photos.length} for "${report.title}", reported ${reported}`,
        }))}
      />
      <PhotoEvidenceList reportId={report.id} submittedAt={report.created_at} attachments={photos} />
      {report.max_location_mismatch_m !== null && (
        <p className="text-xs text-ink-500">
          Largest photo distance from pin: {report.max_location_mismatch_m.toFixed(0)} m
        </p>
      )}
    </div>
  );
}

// Every photo's evidence, flagged or not: location from its GPS, capture time, camera, distance
// from the pin, and each check it tripped (its flag badge and what it found). Shared by Ticket
// Detail and the Flagged Reports drawer.
export function PhotoEvidenceList({
  reportId,
  submittedAt,
  attachments,
}: {
  reportId: number;
  submittedAt: string;
  attachments: StaffReportAttachment[];
}) {
  return (
    <ul className="divide-y divide-border text-xs">
      {[...attachments]
        .sort((a, b) => a.position - b.position)
        .map((photo) => {
          const exif = photo.exif_data;
          const lat = typeof exif?.GPSLatitude === "number" ? exif.GPSLatitude : null;
          const lng = typeof exif?.GPSLongitude === "number" ? exif.GPSLongitude : null;
          const camera = [exif?.Make, exif?.Model].filter((part): part is string => typeof part === "string" && part !== "").join(" ");
          const meta = [
            lat !== null && lng !== null ? `GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}` : "No GPS",
            photo.exif_captured_at ? `Captured ${dateTime.format(new Date(photo.exif_captured_at))}` : "No capture time",
            camera,
            photo.location_mismatch_m !== null ? `${photo.location_mismatch_m.toFixed(0)} m from pin` : "",
          ].filter(Boolean);
          return (
            <li className="py-2" key={photo.position} data-testid={`report-photo-${reportId}-${photo.position}`}>
              <span className="font-medium">Photo {photo.position}</span>
              <span className="text-muted-foreground"> · {meta.join(" · ")}</span>
              {photo.flags.map((flag) => (
                <span key={flag} className="mt-1 flex flex-wrap items-center gap-1.5">
                  <FlagBadge flag={flag} size="compact" />
                  <span className="text-muted-foreground">{photoFlagDetail(flag, photo, submittedAt)}</span>
                </span>
              ))}
            </li>
          );
        })}
    </ul>
  );
}
