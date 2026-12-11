"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { animate, motion, MotionConfig, useMotionValue } from "framer-motion";

export default function PageMotion({ children }) {
  const pathname = usePathname();
  const opacity = useMotionValue(1);

  useEffect(() => {
    opacity.set(1);
    if (!pathname) return;

    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (preference.matches) return;

    // Animate opacity only so fixed and sticky UI keeps its viewport positioning.
    const animation = animate(opacity, [0.82, 1], {
      duration: 0.22,
      ease: [0.22, 1, 0.36, 1],
    });
    const stop = () => {
      animation.stop();
      opacity.set(1);
    };

    preference.addEventListener("change", stop);
    return () => {
      preference.removeEventListener("change", stop);
      stop();
    };
  }, [pathname, opacity]);

  // Keep the route tree mounted while the transition plays.
  return (
    <MotionConfig reducedMotion="user">
      <motion.div data-page-motion style={{ opacity }}>
        {children}
      </motion.div>
    </MotionConfig>
  );
}
