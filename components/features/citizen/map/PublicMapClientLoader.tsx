"use client";

import dynamic from "next/dynamic";
import type { FeatureCollection } from "geojson";
import type { PublicTicketGeoRow } from "@/lib/types/citizens-public-map";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Leaflet needs window, so the map is client-only. Until its chunk arrives the frame shows a skeleton
// of the same size instead of an empty box.
const PublicMapClient = dynamic(() => import("./PublicMapClient"), {
  ssr: false,
  loading: () => <Skeleton aria-label="Loading map" className="min-h-0 flex-1 rounded-none motion-reduce:animate-none" />,
});

export default function PublicMapClientLoader({
  barangays,
  tickets,
  heightClassName,
  preview,
}: {
  barangays: FeatureCollection;
  tickets: PublicTicketGeoRow[];
  heightClassName: string;
  preview?: boolean;
}) {
  return (
    <div className={cn(heightClassName, "flex w-full flex-col")}>
      <PublicMapClient barangays={barangays} tickets={tickets} heightClassName="min-h-0 flex-1" preview={preview} />
    </div>
  );
}
