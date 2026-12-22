import { useEffect } from "react";
import { useMap } from "react-leaflet";

export function MapViewport() {
  const map = useMap();
  useEffect(() => {
    map.zoomControl.setPosition("bottomright");
    let frame = 0;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ animate: false, pan: false }));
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
