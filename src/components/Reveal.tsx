"use client";

import { useEffect, useRef, useState } from "react";

export function Reveal({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(true);
      return;
    }
    setReady(true);
    const showIfVisible = () => {
      const rect = node.getBoundingClientRect();
      if (rect.top < window.innerHeight - 24 && rect.bottom > 24) {
        setShown(true);
        return true;
      }
      return false;
    };
    if (showIfVisible()) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) || showIfVisible()) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.01, rootMargin: "0px 0px -4% 0px" },
    );
    observer.observe(node);
    const onScroll = () => {
      if (showIfVisible()) {
        observer.disconnect();
        window.removeEventListener("scroll", onScroll);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={`reveal ${ready ? "ready" : ""} ${shown ? "in" : ""} ${className}`.trim()}
      style={{ transitionDelay: shown ? `${delay}ms` : "0ms" }}
    >
      {children}
    </div>
  );
}
