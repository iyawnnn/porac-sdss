import { apiGet, getCitizenSessionFromApi } from "@/lib/api-client";
import type { PublicTicketGeoRow, BarangayGeoFeatureCollection } from "@/lib/types/citizens-public-map";
import PublicMapClientLoader from "@/components/features/citizen/map/PublicMapClientLoader";
import { CitizenUnauthorized } from "@/components/features/citizen/dashboard/CitizenUnauthorized";

export default async function CitizenPublicMapPage() {
  const session = await getCitizenSessionFromApi();
  // proxy.ts already redirects unauthenticated requests before this
  // renders; this is just defense in depth.
  if (!session) return <CitizenUnauthorized />;

  const { barangays, tickets } = await apiGet<{
    barangays: BarangayGeoFeatureCollection;
    tickets: PublicTicketGeoRow[];
  }>("/public-map");
  // citizen-map-page turns the citizen shell into a viewport-high column (globals.css), so the map
  // fills exactly the space under the header and the document never scrolls.
  return <PublicMapClientLoader barangays={barangays} tickets={tickets} heightClassName="citizen-map-page min-h-0 flex-1" />;
}
