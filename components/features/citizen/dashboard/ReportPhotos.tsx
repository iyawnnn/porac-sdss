import type { MyReportDetail } from "@/lib/types/citizens-reports";
import { PhotoGallery } from "@/components/ui/PhotoGallery";

// The citizen's own report photos on Report Detail: the main photo large, a thumbnail strip and a
// lightbox. A report from before multiple photos (or a response without attachments) shows its
// single image_url as before.
export function ReportPhotos({ report }: { report: Pick<MyReportDetail, "title" | "image_url" | "attachments"> }) {
  const sources = report.attachments?.length
    ? [...report.attachments].sort((a, b) => a.position - b.position).map((a) => a.image_url)
    : [report.image_url];
  const photos = sources.map((src, index) => ({ src, alt: `${report.title}, photo ${index + 1} of ${sources.length}` }));
  return <PhotoGallery photos={photos} label="Report photos" mainClassName="aspect-[16/10] sm:aspect-[4/3]" className="w-full self-start" />;
}
