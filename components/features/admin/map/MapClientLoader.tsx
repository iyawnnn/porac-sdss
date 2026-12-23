"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { MapFilterState } from "./MapFilterBar";

// ssr:false must live in a Client Component in this Next.js version — see
// the identical pattern (and the reason) in app/(citizen)/report/page.tsx.
const MapClient = dynamic(() => import("./MapClient"), {
  ssr: false,
  loading: () => (
    <div aria-busy="true" aria-label="Loading map" className="relative h-full bg-muted" role="status">
      <div className="absolute inset-x-3 top-3 flex gap-2">
        <Skeleton className="h-9 w-64 bg-card" />
        <Skeleton className="h-9 w-24 bg-card" />
        <Skeleton className="ml-auto size-9 bg-card" />
        <Skeleton className="size-9 bg-card" />
      </div>
      <Skeleton className="absolute right-3 bottom-7 h-27 w-9 bg-card" />
    </div>
  ),
});

export default function MapClientLoader({
  office,
  isSystemAdmin,
  initialFilters,
  initialLayer,
}: {
  office?: "MEO" | "MDRRMO";
  isSystemAdmin: boolean;
  initialFilters: MapFilterState;
  initialLayer: "pins" | "heatmap";
}) {
  return <MapClient initialFilters={initialFilters} initialLayer={initialLayer} isSystemAdmin={isSystemAdmin} office={office} />;
}
