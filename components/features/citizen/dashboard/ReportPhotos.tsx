import type { MyReportDetail } from "@/lib/types/citizens-reports";
import { PhotoGallery } from "@/components/ui/PhotoGallery";

// The citizen's own report photos on Report Detail: a full-bleed carousel (arrows and an "n / N"
// counter when there are several, just the photo when there is one) and the full-screen viewer.
// Browsing never changes which photo is the report's main one. A report from before multiple
// photos (or a response without attachments) shows its single image_url as before.
export function ReportPhotos({ report }: { report: Pick<MyReportDetail, "title" | "image_url" | "attachments"> }) {
  const sources = report.attachments?.length
    ? [...report.attachments].sort((a, b) => a.position - b.position).map((a) => a.image_url)
    : [report.image_url];
  const photos = sources.map((src, index) => ({
    src,
    alt: sources.length > 1 ? `${report.title}, photo ${index + 1} of ${sources.length}` : report.title,
  }));
  return <PhotoGallery photos={photos} label="Report photos" layout="carousel" mainClassName="h-full" className="size-full" />;
}
