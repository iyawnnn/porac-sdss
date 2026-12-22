"use client";

import { useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ImageOffIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface GalleryPhoto {
  src: string;
  alt: string;
}

// A report's photos: the selected one large (opens the lightbox), and a thumbnail strip to switch
// between them when there is more than one. Photos arrive in submission order, the first being the
// main photo. The lightbox is a Radix dialog, so it traps focus, closes on Escape and returns focus.
export function PhotoGallery({
  photos,
  label,
  mainClassName,
  className,
}: {
  photos: GalleryPhoto[];
  // Names the set for assistive tech, e.g. "Report photos".
  label: string;
  // Size of the large photo's box, e.g. "aspect-[4/3]" or "h-40".
  mainClassName: string;
  className?: string;
}) {
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  const current = photos[Math.min(selected, photos.length - 1)];
  if (!current) return null;
  const many = photos.length > 1;

  return (
    // The large photo is the dialog's registered trigger, so closing returns focus to it.
    <Dialog open={open} onOpenChange={setOpen}>
    <div className={cn("flex min-w-0 flex-col gap-2", className)} role="group" aria-label={label}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn(
            "group relative block w-full overflow-hidden rounded-lg border border-border bg-muted outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
            mainClassName,
          )}
        >
          <GalleryImage key={current.src} photo={current} className="size-full object-cover" />
        </button>
      </DialogTrigger>

      {many && (
        <div className="flex gap-2">
          {photos.map((photo, index) => (
            <button
              key={`${photo.src}-${index}`}
              type="button"
              onClick={() => setSelected(index)}
              aria-label={`Show photo ${index + 1} of ${photos.length}`}
              aria-pressed={index === selected}
              className="size-14 shrink-0 overflow-hidden rounded-md border border-border bg-muted outline-none transition-[border-color,box-shadow] duration-150 aria-pressed:border-foreground aria-pressed:ring-2 aria-pressed:ring-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/40 motion-reduce:transition-none"
            >
              <GalleryImage photo={{ src: photo.src, alt: "" }} className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}

        <DialogContent
          className="max-w-[calc(100%-2rem)] gap-3 bg-popover p-3 sm:max-w-4xl motion-reduce:animate-none"
          onKeyDown={(event) => {
            if (!many) return;
            if (event.key === "ArrowRight") setSelected((i) => (i + 1) % photos.length);
            if (event.key === "ArrowLeft") setSelected((i) => (i - 1 + photos.length) % photos.length);
          }}
        >
          <DialogTitle className="pe-10 text-sm font-medium">
            {many ? `Photo ${selected + 1} of ${photos.length}` : "Photo"}
          </DialogTitle>
          <DialogDescription className="sr-only">{current.alt}</DialogDescription>
          <div className="flex min-h-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
            <GalleryImage key={current.src} photo={current} className="max-h-[75vh] w-auto max-w-full object-contain" />
          </div>
          {many && (
            <div className="flex items-center justify-between gap-2">
              <LightboxButton label="Previous photo" onClick={() => setSelected((i) => (i - 1 + photos.length) % photos.length)}>
                <ChevronLeftIcon aria-hidden="true" className="size-4" />
              </LightboxButton>
              <span className="text-xs text-muted-foreground tabular-nums" aria-hidden="true">
                {selected + 1} / {photos.length}
              </span>
              <LightboxButton label="Next photo" onClick={() => setSelected((i) => (i + 1) % photos.length)}>
                <ChevronRightIcon aria-hidden="true" className="size-4" />
              </LightboxButton>
            </div>
          )}
        </DialogContent>
    </div>
    </Dialog>
  );
}

function LightboxButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="flex size-11 items-center justify-center rounded-lg border border-border bg-card text-foreground outline-none transition-colors duration-150 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 motion-reduce:transition-none"
    >
      {children}
    </button>
  );
}

// Same fallback as ReportImage: Cloudinary can be slow or unreachable, and a broken-image glyph in
// an evidence slot reads as lost evidence.
function GalleryImage({ photo, className }: { photo: GalleryPhoto; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span
        role={photo.alt ? "img" : undefined}
        aria-label={photo.alt ? `${photo.alt} — image unavailable` : undefined}
        className={cn("flex min-h-24 items-center justify-center text-muted-foreground", className)}
      >
        <ImageOffIcon aria-hidden="true" className="size-6" />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- remote evidence photos; Cloudinary serves them
  return <img src={photo.src} alt={photo.alt} onError={() => setFailed(true)} className={className} />;
}
