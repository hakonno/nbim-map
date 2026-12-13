import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Popup, type Map as MapLibreMap } from "maplibre-gl";
import { ArrowRight, X } from "lucide-react";
import { nameOf, type Holding } from "@/lib/atlas";

// Only mounted inside the client-only map. MapLibre positions the container
// during pans and zooms. React owns its content and escapes NBIM text.
export function PropertyPopup({
  map,
  point,
  onDetails,
  onDismiss,
}: {
  map: MapLibreMap;
  point: Holding;
  onDetails: () => void;
  onDismiss: () => void;
}) {
  const [host] = useState(() => document.createElement("div"));
  const { lng, lat } = point;
  useEffect(() => {
    const popup = new Popup({
      className: "property-popup",
      closeButton: false,
      closeOnClick: false,
      focusAfterOpen: false,
      offset: 18,
      maxWidth: "none",
    })
      .setLngLat([lng, lat])
      .setDOMContent(host)
      .addTo(map);
    return () => {
      popup.remove();
    };
  }, [map, host, lng, lat]);
  return createPortal(
    <div className="pin-card">
      <div>
        <b>{nameOf(point)}</b>
        <span>
          {point.sector} · {point.ownership}% stake
        </span>
      </div>
      <button aria-label="Close map card" onClick={onDismiss}>
        <X />
      </button>
      <button className="pin-details" onClick={onDetails}>
        View details <ArrowRight />
      </button>
    </div>,
    host,
  );
}
