"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./ui.module.css";

/**
 * Scales fixed-width paper (the A4 quote) down to the available width, so it is readable
 * on a phone without sideways scrolling. The first render is unscaled, so server and
 * client agree. Printing resets the zoom (see globals.css).
 */
export function FitToWidth({ width, children }: { width: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setZoom(Math.min(1, el.clientWidth / width));
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, [width]);

  return (
    <div ref={ref} className={styles.fit}>
      <div className="fit-inner" style={{ zoom, width: zoom < 1 ? width : undefined, margin: "0 auto" }}>
        {children}
      </div>
    </div>
  );
}
