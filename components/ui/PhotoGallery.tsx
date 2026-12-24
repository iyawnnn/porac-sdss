"use client";

import { useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, ImageOffIcon, Maximize2Icon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface GalleryPhoto {
  src: string;
  alt: string;
}

// A report's photos: the selected one large (opens the lightbox), and either a thumbnail strip
// (staff) or overlaid Previous/Next arrows with a counter (the citizen's carousel) to switch between
// them when there is more than one. Photos arrive in submission order, the first being the main
// photo; switching only changes what is shown here, never the stored order. The lightbox is a Radix
// dialog, so it traps focus, closes on Escape and returns focus.
export function PhotoGallery({
  photos,
  label,
  mainClassName,
  className,
  layout = "thumbnails",
  fit = false,
  expandButton = false,
  onSelectedChange,
}: {
  photos: GalleryPhoto[];
  // Names the set for assistive tech, e.g. "Report photos".
  label: string;
  // Size of the large photo's box, e.g. "aspect-[4/3]" or "h-40".
  mainClassName: string;
  className?: string;
  // "carousel" fills its frame edge to edge and shows the whole photo (no crop).
  layout?: "thumbnails" | "carousel";
  // Carousel only: the frame takes the photo's own proportions instead of a fixed box, so there is
  // no letterboxing; mainClassName then bounds the photo itself (e.g. "max-h-[26rem]").
  fit?: boolean;
  // Carousel only: a small "Expand photo" button in the upper-right corner that opens the lightbox.
  expandButton?: boolean;
  // Called with the shown photo's index, so a caller can describe the photo on screen.
  onSelectedChange?: (index: number) => void;
}) {
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(false);
  // The Expand button opens the lightbox too; closing returns focus to whichever control opened it.
  const opener = useRef<HTMLButtonElement | null>(null);
  const index = Math.min(selected, photos.length - 1);
  const current = photos[index];
  if (!current) return null;
  const many = photos.length > 1;
  const carousel = layout === "carousel";
  const select = (next: number) => {
    setSelected(next);
    onSelectedChange?.(next);
  };
  const step = (by: number) => select((index + by + photos.length) % photos.length);

  return (
    // The large photo is the dialog's registered trigger, so closing returns focus to it.
    <Dialog open={open} onOpenChange={setOpen}>
    <div
      className={cn(carousel ? (fit ? "relative mx-auto w-fit max-w-full" : "relative min-w-0") : "flex min-w-0 flex-col gap-2", className)}
      role="group"
      aria-label={label}
      aria-roledescription={carousel ? "carousel" : undefined}
      onKeyDown={(event) => {
        // The lightbox handles its own arrows; its key events still bubble here through the portal.
        if (!carousel || !many || open) return;
        if (event.key === "ArrowRight") step(1);
        else if (event.key === "ArrowLeft") step(-1);
        else return;
        event.preventDefault();
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn(
            "group relative block overflow-hidden bg-muted outline-none",
            fit ? "max-w-full rounded-lg" : "w-full",
            carousel ? "focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset" : "rounded-lg border border-border focus-visible:ring-3 focus-visible:ring-ring/40",
            !fit && mainClassName,
          )}
        >
          <GalleryImage
            key={current.src}
            photo={current}
            className={cn(fit ? cn("block h-auto min-h-40 w-auto max-w-full min-w-64 object-contain", mainClassName) : "size-full", carousel ? "object-contain" : "object-cover")}
          />
        </button>
      </DialogTrigger>

      {carousel && expandButton && (
        <Hint label="Expand photo" side="left">
          <button
            type="button"
            aria-label="Expand photo"
            onClick={(event) => {
              opener.current = event.currentTarget;
              setOpen(true);
            }}
            className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-md bg-background/80 text-foreground shadow-sm ring-1 ring-foreground/10 backdrop-blur-sm transition-colors duration-150 outline-none hover:bg-background focus-visible:ring-3 focus-visible:ring-ring/40 motion-reduce:transition-none max-md:size-10"
          >
            <Maximize2Icon aria-hidden="true" className="size-4" />
          </button>
        </Hint>
      )}

      {carousel && many && (
        <>
          <CarouselButton side="start" label="Previous photo" onClick={() => step(-1)}>
            <ChevronLeftIcon aria-hidden="true" className="size-4" />
          </CarouselButton>
          <CarouselButton side="end" label="Next photo" onClick={() => step(1)}>
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </CarouselButton>
          <span aria-hidden="true" className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white tabular-nums">
            {selected + 1} / {photos.length}
          </span>
          <span className="sr-only" aria-live="polite">
            Photo {selected + 1} of {photos.length}
          </span>
        </>
      )}

      {!carousel && many && (
        <div className="flex gap-2">
          {photos.map((photo, index) => (
            <button
              key={`${photo.src}-${index}`}
              type="button"
              onClick={() => select(index)}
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
          onCloseAutoFocus={(event) => {
            const from = opener.current;
            opener.current = null;
            if (from) {
              event.preventDefault();
              from.focus();
            }
          }}
          onKeyDown={(event) => {
            if (!many) return;
            if (event.key === "ArrowRight") step(1);
            if (event.key === "ArrowLeft") step(-1);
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
              <LightboxButton label="Previous photo" onClick={() => step(-1)}>
                <ChevronLeftIcon aria-hidden="true" className="size-4" />
              </LightboxButton>
              <span className="text-xs text-muted-foreground tabular-nums" aria-hidden="true">
                {selected + 1} / {photos.length}
              </span>
              <LightboxButton label="Next photo" onClick={() => step(1)}>
                <ChevronRightIcon aria-hidden="true" className="size-4" />
              </LightboxButton>
            </div>
          )}
        </DialogContent>
    </div>
    </Dialog>
  );
}

// A round 44 px target around a small translucent disc, so the arrows stay quiet over the photo;
// the global :focus-visible outline then draws as a circle around it.
function CarouselButton({ side, label, onClick, children }: { side: "start" | "end"; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn("group/nav absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full", side === "start" ? "left-1" : "right-1")}
    >
      <span className="flex size-8 items-center justify-center rounded-full bg-background/80 text-foreground shadow-sm ring-1 ring-foreground/10 backdrop-blur-sm transition-colors duration-150 group-hover/nav:bg-background motion-reduce:transition-none">
        {children}
      </span>
    </button>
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
