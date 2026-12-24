"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import type { FocalIntakeGeoRow } from "@/lib/types/admin-focal-intake";

const FocalMap = dynamic(() => import("./FocalMap").then((m) => m.FocalMap), {
  ssr: false,
  loading: () => <Skeleton aria-label="Loading map" className="h-full w-full" />,
});

export default function FocalMapLoader({ reports }: { reports: FocalIntakeGeoRow[] }) {
  return <FocalMap reports={reports} />;
}
