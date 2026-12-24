// One [lat, lng] array per coordinate pair, so a Marker's position prop keeps its reference across
// renders. react-leaflet compares position by reference and calls setLatLng when it changes; on a
// marker spread out of a cluster (spiderfied), markercluster treats that as a move, re-adds the
// marker and collapses the cluster before the clicked marker's preview opens.
// shortcut: entries are never evicted; fine for a municipality's few thousand tickets, add an LRU if that grows.
const cache = new Map<string, [number, number]>();

export function markerPosition(lat: number, lng: number): [number, number] {
  const key = `${lat},${lng}`;
  let position = cache.get(key);
  if (!position) {
    position = [lat, lng];
    cache.set(key, position);
  }
  return position;
}
