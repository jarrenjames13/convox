import { useLayoutEffect, useRef, useState } from "react";
import { Scan, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "./ui/button";
import type { Attachment } from "../lib/message-attachments";

const clampZoom = (value: number) => Math.min(4, Math.max(0.1, value));

export function MediaViewerImage({ attachment, onStep, onClose }: {
  attachment: Attachment;
  onStep: (direction: number) => void;
  onClose: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [pixelScale, setPixelScale] = useState<number | null>(null);
  const zoomRef = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gestureStart = useRef<{ x: number; y: number; pinched: boolean; backdrop: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const centerZoomFrom = useRef<number | null>(null);

  useLayoutEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSpace({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fit = natural.width && space.width
    ? Math.min(space.width * 0.9 / natural.width, Math.max(1, space.height - 34) / natural.height, 3)
    : 0;
  const zoom = pixelScale ?? fit;
  const isFit = pixelScale === null;
  const canPan = !isFit && zoom > fit;

  useLayoutEffect(() => {
    const element = viewport.current;
    const previousZoom = centerZoomFrom.current;
    zoomRef.current = zoom;
    if (!element || !previousZoom) return;
    centerZoomFrom.current = null;
    const ratio = zoom / previousZoom;
    element.scrollLeft = (element.scrollLeft + element.clientWidth / 2) * ratio - element.clientWidth / 2;
    element.scrollTop = (element.scrollTop + element.clientHeight / 2) * ratio - element.clientHeight / 2;
  }, [zoom]);

  function changeZoom(value: number | null) {
    const next = value === null ? fit : clampZoom(value);
    if (next !== zoomRef.current) centerZoomFrom.current ??= zoomRef.current;
    zoomRef.current = next;
    setPixelScale(value === null ? null : next);
  }

  return (
    <>
      <div className="message-media-zoom">
        <Button aria-label="Zoom out" data-media-shortcut="-" disabled={!zoom || zoom <= 0.1} onClick={() => changeZoom(zoom / 1.5)} size="icon" variant="outline"><ZoomOut aria-hidden="true" size={17} /></Button>
        <Button aria-label="Fit to screen" data-media-shortcut="0" aria-pressed={isFit} onClick={() => changeZoom(null)} size="small" variant="outline"><Scan aria-hidden="true" size={15} /> Fit</Button>
        <Button aria-label="Actual size (100%)" title="Show actual size (100%)" onClick={() => changeZoom(1)} size="small" variant="outline">{isFit ? "100%" : `${Math.round(zoom * 100)}%`}</Button>
        <Button aria-label="Zoom in" data-media-shortcut="+" disabled={!zoom || zoom >= 4} onClick={() => changeZoom(zoom * 1.5)} size="icon" variant="outline"><ZoomIn aria-hidden="true" size={17} /></Button>
      </div>
      <div
        aria-label="Image preview. Scroll or drag to pan when zoomed."
        className="message-media-pan"
        data-zoomed={canPan}
        onClick={(event) => {
          if (ignoreClick.current) {
            ignoreClick.current = false;
            return;
          }
          if (event.target === event.currentTarget || (event.target as HTMLElement).classList.contains("message-media-canvas")) onClose();
        }}
        onPointerDown={(event) => {
          ignoreClick.current = false;
          if (event.pointerType === "mouse" && !canPan) return;
          ignoreClick.current = true;
          if (!pointers.current.size) gestureStart.current = {
            x: event.clientX, y: event.clientY, pinched: false,
            backdrop: event.target === event.currentTarget || (event.target as HTMLElement).classList.contains("message-media-canvas"),
          };
          pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const previous = pointers.current.get(event.pointerId);
          if (!previous) return;
          const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
          const next = { x: event.clientX, y: event.clientY };
          pointers.current.set(event.pointerId, next);
          if (other) {
            if (gestureStart.current) gestureStart.current.pinched = true;
            const distance = Math.hypot(previous.x - other.x, previous.y - other.y);
            if (distance > 0) changeZoom(zoomRef.current * Math.hypot(next.x - other.x, next.y - other.y) / distance);
          } else if (zoomRef.current > fit) {
            event.currentTarget.scrollLeft -= next.x - previous.x;
            event.currentTarget.scrollTop -= next.y - previous.y;
          }
        }}
        onPointerUp={(event) => {
          if (!pointers.current.delete(event.pointerId) || pointers.current.size) return;
          const start = gestureStart.current;
          gestureStart.current = null;
          if (event.pointerType === "touch" && isFit && start && !start.pinched) {
            const x = event.clientX - start.x;
            const y = event.clientY - start.y;
            if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y)) onStep(x < 0 ? 1 : -1);
            else if (start.backdrop && Math.hypot(x, y) < 8) onClose();
          }
        }}
        onPointerCancel={(event) => { pointers.current.delete(event.pointerId); }}
        ref={viewport}
      >
        <div className="message-media-canvas">
          <figure className="message-media-figure">
          <img
            alt={attachment.label}
            draggable={false}
            onDoubleClick={() => changeZoom(isFit ? Math.min(4, fit * 1.5) : null)}
            onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            referrerPolicy="no-referrer"
            src={attachment.url}
            style={fit ? { width: natural.width * zoom, height: natural.height * zoom } : undefined}
          />
          <figcaption className="message-media-caption" title={attachment.label}>{attachment.caption || attachment.label}</figcaption>
          </figure>
        </div>
      </div>
    </>
  );
}
