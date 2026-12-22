"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { MapFilterState } from "./MapFilterBar";

// ssr:false must live in a Client Component in this Next.js version — see
// the identical pattern (and the reason) in app/(citizen)/report/page.tsx.
const MapClient = dynamic(() => import("./MapClient"), {
  ssr: false,
  loading: () => (
    <div aria-label="Loading map" className="flex flex-col gap-3">
      <Skeleton className="h-12 w-56" />
      <Skeleton className="h-[calc(100dvh-11rem)] min-h-100 w-full rounded-xl" />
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
