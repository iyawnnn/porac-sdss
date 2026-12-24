import { useEffect } from "react";
import { useMap } from "react-leaflet";

// Leaflet measures its container once; the sidebar collapsing, the full-screen layer and window
// resizes all change it, so re-measure (and load the newly exposed tiles) whenever it resizes,
// keeping the same centre so entering or leaving full screen does not shift the view.
export function MapViewport() {
  const map = useMap();
  useEffect(() => {
    let frame = 0;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ animate: false, pan: true }));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(map.getContainer());
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [map]);
  return null;
}
