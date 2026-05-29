import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import {
  boundsFromCenter,
  clampCenterToImage,
  createImageBounds,
  fixDefaultLeafletIcons,
  loadImageDimensions,
} from "../lib/leafletImage";

export type SyncedImageViewerProps = {
  src: string;
  className?: string;
  /** Share of image width/height visible in the detail panel (0–1). */
  viewportFraction?: number;
};

const DRAG_THRESHOLD_PX = 4;

export function SyncedImageViewer({
  src,
  className,
  viewportFraction = 0.20,
}: SyncedImageViewerProps) {
  const overviewRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const overviewMapRef = useRef<L.Map | null>(null);
  const detailMapRef = useRef<L.Map | null>(null);
  const viewportRectRef = useRef<L.Rectangle | null>(null);
  const imageBoundsRef = useRef<L.LatLngBounds | null>(null);
  const draggingRef = useRef(false);
  const dragMovedRef = useRef(false);
  const dragStartRef = useRef<L.Point | null>(null);
  const grabOffsetRef = useRef<{ lat: number; lng: number } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    fixDefaultLeafletIcons();

    const overviewEl = overviewRef.current;
    const detailEl = detailRef.current;
    if (!overviewEl || !detailEl) return;

    let cancelled = false;
    let teardown: (() => void) | undefined;
    setError(null);
    setReady(false);

    const init = async () => {
      try {
        const { width, height } = await loadImageDimensions(src);
        if (cancelled) return;

        const imageBounds = createImageBounds(width, height);
        imageBoundsRef.current = imageBounds;

        const overviewMap = L.map(overviewEl, {
          crs: L.CRS.Simple,
          minZoom: -2,
          maxZoom: 4,
          zoomControl: false,
          attributionControl: false,
          dragging: false,
          scrollWheelZoom: false,
          doubleClickZoom: false,
          boxZoom: false,
          keyboard: false,
          preferCanvas: true,
        });

        const detailMap = L.map(detailEl, {
          crs: L.CRS.Simple,
          minZoom: -2,
          maxZoom: 4,
          zoomControl: false,
          attributionControl: false,
          scrollWheelZoom: false,
          doubleClickZoom: false,
          boxZoom: false,
          preferCanvas: true,
        });

        overviewMapRef.current = overviewMap;
        detailMapRef.current = detailMap;

        L.imageOverlay(src, imageBounds, { interactive: false }).addTo(
          overviewMap,
        );
        L.imageOverlay(src, imageBounds, { interactive: false }).addTo(
          detailMap,
        );

        overviewMap.fitBounds(imageBounds);
        const lockedZoom = overviewMap.getZoom();
        overviewMap.setMinZoom(lockedZoom);
        overviewMap.setMaxZoom(lockedZoom);

        detailMap.setMaxBounds(imageBounds.pad(0.05));

        const halfLat = (height * viewportFraction) / 2;
        const halfLng = (width * viewportFraction) / 2;
        const initialCenter = L.latLng(height * 0.25, width * 0.25);
        const initialViewport = boundsFromCenter(
          initialCenter,
          halfLat,
          halfLng,
        );

        detailMap.fitBounds(initialViewport);
        const lockedDetailZoom = detailMap.getZoom();
        detailMap.setMinZoom(lockedDetailZoom);
        detailMap.setMaxZoom(lockedDetailZoom);

        const viewportRect = L.rectangle(initialViewport, {
          color: "#000",
          weight: 2,
          fillOpacity: 0,
          interactive: true,
        }).addTo(overviewMap);
        viewportRectRef.current = viewportRect;

        const syncRectFromDetail = () => {
          viewportRect.setBounds(
            boundsFromCenter(detailMap.getCenter(), halfLat, halfLng),
          );
        };

        detailMap.on("move", syncRectFromDetail);

        const panDetailToCenter = (center: L.LatLng) => {
          const clamped = clampCenterToImage(
            center,
            halfLat,
            halfLng,
            imageBounds,
          );
          detailMap.panTo(clamped, { animate: false });
          syncRectFromDetail();
        };

        const onOverviewMouseDown = (e: L.LeafletMouseEvent) => {
          const rectBounds = viewportRect.getBounds();
          if (!rectBounds.contains(e.latlng)) return;
          const rectCenter = rectBounds.getCenter();
          draggingRef.current = true;
          dragMovedRef.current = false;
          dragStartRef.current = overviewMap.latLngToContainerPoint(e.latlng);
          grabOffsetRef.current = {
            lat: rectCenter.lat - e.latlng.lat,
            lng: rectCenter.lng - e.latlng.lng,
          };
          L.DomEvent.preventDefault(e.originalEvent);
        };

        const onOverviewMouseMove = (e: L.LeafletMouseEvent) => {
          if (!draggingRef.current || !dragStartRef.current || !grabOffsetRef.current)
            return;

          const point = overviewMap.latLngToContainerPoint(e.latlng);
          const dx = point.x - dragStartRef.current.x;
          const dy = point.y - dragStartRef.current.y;

          if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
            dragMovedRef.current = true;
          }

          const offset = grabOffsetRef.current;
          panDetailToCenter(
            L.latLng(e.latlng.lat + offset.lat, e.latlng.lng + offset.lng),
          );
        };

        const endOverviewDrag = () => {
          draggingRef.current = false;
          dragStartRef.current = null;
          grabOffsetRef.current = null;
        };

        const onOverviewClick = (e: L.LeafletMouseEvent) => {
          if (dragMovedRef.current) return;
          panDetailToCenter(e.latlng);
        };

        overviewMap.on("mousedown", onOverviewMouseDown);
        overviewMap.on("mousemove", onOverviewMouseMove);
        overviewMap.on("mouseup", endOverviewDrag);
        overviewMap.on("mouseleave", endOverviewDrag);
        overviewMap.on("click", onOverviewClick);

        const invalidateBoth = () => {
          overviewMap.invalidateSize();
          detailMap.invalidateSize();
          syncRectFromDetail();
        };

        requestAnimationFrame(invalidateBoth);
        window.addEventListener("resize", invalidateBoth);

        if (!cancelled) setReady(true);

        teardown = () => {
          window.removeEventListener("resize", invalidateBoth);
          detailMap.off("move", syncRectFromDetail);
          overviewMap.off("mousedown", onOverviewMouseDown);
          overviewMap.off("mousemove", onOverviewMouseMove);
          overviewMap.off("mouseup", endOverviewDrag);
          overviewMap.off("mouseleave", endOverviewDrag);
          overviewMap.off("click", onOverviewClick);
          viewportRect.remove();
          viewportRectRef.current = null;
          overviewMap.remove();
          detailMap.remove();
          overviewMapRef.current = null;
          detailMapRef.current = null;
          imageBoundsRef.current = null;
        };
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to initialize viewer");
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      teardown?.();
    };
  }, [src, viewportFraction]);

  return (
    <div className={`relative flex h-full w-full ${className ?? ""}`}>
      <div
        ref={overviewRef}
        className="h-full w-[38%] shrink-0 border-r border-neutral-200 bg-white"
        role="application"
        aria-label="Image overview"
      />
      <div
        ref={detailRef}
        className="h-full min-w-0 flex-1 bg-neutral-50"
        role="application"
        aria-label="Image detail view"
      />

      {!ready && !error && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/80 text-sm text-neutral-500">
          Loading viewer…
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-white p-6 text-center text-sm text-red-600">
          {error}
        </div>
      )}
    </div>
  );
}
