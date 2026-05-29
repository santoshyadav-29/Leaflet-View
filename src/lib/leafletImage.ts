import L from "leaflet";
import iconRetinaUrl from "leaflet/dist/images/marker-icon-2x.png";
import iconUrl from "leaflet/dist/images/marker-icon.png";
import shadowUrl from "leaflet/dist/images/marker-shadow.png";

let iconsFixed = false;

/** Vite does not copy Leaflet default marker assets; point Leaflet at bundled URLs. */
export function fixDefaultLeafletIcons(): void {
  if (iconsFixed) return;
  iconsFixed = true;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete (L.Icon.Default.prototype as any)._getIconUrl;
  L.Icon.Default.mergeOptions({
    iconRetinaUrl,
    iconUrl,
    shadowUrl,
  });
}

export function loadImageDimensions(
  src: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

export function createImageBounds(
  width: number,
  height: number,
): L.LatLngBounds {
  return L.latLngBounds([0, 0], [height, width]);
}

export function getBoundsHalfSpans(bounds: L.LatLngBounds): {
  halfLat: number;
  halfLng: number;
} {
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  return {
    halfLat: (ne.lat - sw.lat) / 2,
    halfLng: (ne.lng - sw.lng) / 2,
  };
}

export function boundsFromCenter(
  center: L.LatLng,
  halfLat: number,
  halfLng: number,
): L.LatLngBounds {
  return L.latLngBounds(
    [center.lat - halfLat, center.lng - halfLng],
    [center.lat + halfLat, center.lng + halfLng],
  );
}

export function clampCenterToImage(
  center: L.LatLng,
  halfLat: number,
  halfLng: number,
  imageBounds: L.LatLngBounds,
): L.LatLng {
  const minLat = imageBounds.getSouth() + halfLat;
  const maxLat = imageBounds.getNorth() - halfLat;
  const minLng = imageBounds.getWest() + halfLng;
  const maxLng = imageBounds.getEast() - halfLng;

  return L.latLng(
    Math.max(minLat, Math.min(maxLat, center.lat)),
    Math.max(minLng, Math.min(maxLng, center.lng)),
  );
}
