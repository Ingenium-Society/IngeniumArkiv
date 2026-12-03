"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { ProjectedPin } from "@/lib/gyroscope";
import { getNav } from "@/content";
import { localePath, type Locale } from "@/lib/i18n";

const rings = [
  { part: "frame", tilt: 55, roll: -24, scale: 1, anchor: 203 },
  { part: "drive", tilt: 65, roll: 68, scale: .86, anchor: -122 },
  { part: "encoder", tilt: 45, roll: -5, scale: .72, anchor: 20 },
  { part: "cradle", tilt: 38, roll: -68, scale: .55, anchor: 210 },
] as const;

const destinations = {
  about: { part: "frame", en: "Outer frame", id: "Rangka luar", side: "left" },
  programs: { part: "drive", en: "Drive gear", id: "Roda penggerak", side: "right" },
  divisions: { part: "encoder", en: "Encoder ring", id: "Cincin enkoder", side: "right" },
  projects: { part: "cradle", en: "Inner cradle", id: "Dudukan dalam", side: "left" },
  join: { part: "core", en: "Rotor core", id: "Inti rotor", side: "right" },
} as const;

export default function NavMachine({ locale }: { locale: Locale }) {
  const { hub, pages } = getNav(locale);
  const [active, setActive] = useState("frame");
  const [pose, setPose] = useState({ x: 0, y: 0 });
  const diagram = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; pitch: number; yaw: number } | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const requestDraw = useRef<(() => void) | null>(null);
  const view = useRef({ ...pose, active });

  const drawLeaders = useCallback((pins?: ProjectedPin[]) => {
    const root = diagram.current;
    if (!root) return;
    const bounds = root.getBoundingClientRect();
    for (const label of root.querySelectorAll<HTMLElement>("[data-label]")) {
      const part = label.dataset.label;
      const leader = root.querySelector(`[data-leader="${part}"]`);
      if (!leader) continue;
      let target = pins?.find(pin => pin.part === part);
      if (!target) {
        const marker = root.querySelector<HTMLElement>(`[data-pin="${part}"]`);
        if (!marker) continue;
        const rect = marker.getBoundingClientRect();
        target = { part: marker.dataset.pin as ProjectedPin["part"], x: rect.left - bounds.left, y: rect.top - bounds.top };
      }
      const box = label.getBoundingClientRect();
      const left = label.dataset.side === "left";
      const x = (left ? box.right : box.left) - bounds.left;
      const y = box.top + box.height / 2 - bounds.top;
      const elbow = x + (left ? 1 : -1) * Math.min(36, Math.abs(target.x - x) / 2);
      leader.querySelector("path")?.setAttribute("d", `M${x} ${y} H${elbow} L${target.x} ${target.y}`);
      leader.querySelector("circle")?.setAttribute("cx", String(target.x));
      leader.querySelector("circle")?.setAttribute("cy", String(target.y));
    }
  }, []);

  useLayoutEffect(() => {
    view.current = { ...pose, active };
    if (requestDraw.current) requestDraw.current();
    else drawLeaders();
  }, [pose, active, drawLeaders]);

  useEffect(() => {
    const root = diagram.current;
    const surface = canvas.current;
    if (!root || !surface) return;
    let renderer: ReturnType<typeof import("@/lib/gyroscope").createGyroscope> = null;
    let visible = false, disposed = false, attempted = false, dirty = true;
    let frame = 0, last = 0, elapsed = 0;
    let width = root.clientWidth, height = root.clientHeight;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");

    function paint(now: number) {
      frame = 0;
      if (!visible || document.hidden || !renderer || disposed) { last = 0; return; }
      if (last && !motion.matches) elapsed += Math.min((now-last)/1000,.08);
      last = now;
      const { x, y, active: part } = view.current;
      const pins = renderer.render(width,height,x,y,part,elapsed);
      if (dirty) {
        root!.dataset.renderer = "webgl";
        drawLeaders(pins);
        dirty = false;
      }
      if (!motion.matches) frame = requestAnimationFrame(paint);
    }
    function invalidate() {
      dirty = true;
      if (renderer && visible && !document.hidden && !frame) frame = requestAnimationFrame(paint);
      if (!renderer) drawLeaders();
    }
    async function initialize() {
      if (attempted || disposed) return;
      attempted = true;
      try {
        const { createGyroscope } = await import("@/lib/gyroscope");
        if (!disposed) renderer = createGyroscope(surface!);
      } finally {
        if (!disposed) invalidate();
      }
    }
    function lost(event: Event) {
      event.preventDefault();
      renderer?.dispose();
      renderer = null;
      delete root!.dataset.renderer;
      invalidate();
    }
    function restored() { attempted = false; void initialize().catch(invalidate); }
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      last = 0;
      if (visible) void initialize().catch(invalidate);
      invalidate();
    });
    const resize = new ResizeObserver(() => {
      width = root.clientWidth;
      height = root.clientHeight;
      invalidate();
    });
    intersection.observe(root);
    resize.observe(root);
    root.querySelectorAll("[data-label]").forEach(label => resize.observe(label));
    requestDraw.current = invalidate;
    motion.addEventListener("change",invalidate);
    document.addEventListener("visibilitychange",invalidate);
    surface.addEventListener("webglcontextlost",lost);
    surface.addEventListener("webglcontextrestored",restored);
    return () => {
      disposed = true;
      requestDraw.current = null;
      cancelAnimationFrame(frame);
      intersection.disconnect();
      resize.disconnect();
      motion.removeEventListener("change",invalidate);
      document.removeEventListener("visibilitychange",invalidate);
      surface.removeEventListener("webglcontextlost",lost);
      surface.removeEventListener("webglcontextrestored",restored);
      delete root.dataset.renderer;
      renderer?.dispose();
    };
  }, [drawLeaders]);

  return (
    <section id="navigator" className="nav-machine orbital-hub" aria-labelledby="hub-heading">
      <header className="diagram-heading">
        <h2 id="hub-heading" className="drive-hub-title">{hub.title}</h2>
        <span>{hub.drag}</span>
      </header>
      <div className="orbit-diagram" ref={diagram}>
        <div className="orbit-view" aria-hidden="true"
          onPointerDown={e => {
            if (e.button !== 0 || !e.isPrimary) return;
            drag.current = { x: e.clientX, y: e.clientY, pitch: pose.x, yaw: pose.y };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e => {
            const d = drag.current;
            if (!d || !e.isPrimary) return;
            setPose({ x: d.pitch + (e.clientY - d.y) * .45, y: d.yaw + (e.clientX - d.x) * .65 });
          }}
          onLostPointerCapture={() => { drag.current = null; }}>
          <div className="orbit-reticle" />
          <canvas ref={canvas} className="gyro-surface" />
          <div className="gimbal" style={{transform: `rotateX(${pose.x}deg) rotateY(${pose.y}deg)`}}>
            {rings.map(({ part, tilt, roll, scale, anchor }, index) => {
              const radians = anchor * Math.PI / 180;
              return <div key={part} className={`bearing bearing--${part}`} data-lit={part === active}
                style={{ transform: `rotateZ(${roll}deg) rotateX(${tilt}deg) scale(${scale})`,
                  "--period": `${22 + index * 5}s`, "--direction": index % 2 ? "reverse" : "normal" } as CSSProperties}>
                <div className="bearing-rotor">
                  <i className="bearing-wall"/><i className="bearing-crown"/>
                  {[0,120,240].map(angle => <i key={angle} className="bearing-pivot" style={{transform: `rotate(${angle}deg) translateY(-48cqw)`}}/>)}
                </div>
                <i className="model-pin" data-pin={part} style={{left: `${50 + 47 * Math.cos(radians)}%`, top: `${50 + 47 * Math.sin(radians)}%`}}/>
              </div>;
            })}
            <div className="orbit-core" data-lit={active === "core"}><i className="model-pin" data-pin="core"/></div>
          </div>
        </div>
        <svg className="diagram-leaders" aria-hidden="true">
          {Object.values(destinations).map(({ part }) =>
            <g key={part} data-leader={part} data-lit={part === active}><path/><circle r="4"/></g>)}
        </svg>
        <nav className="diagram-nav" aria-labelledby="hub-heading">
          {pages.map(page => {
            const { part, side, ...name } = destinations[page.slug as keyof typeof destinations];
            return <Link key={page.slug} href={localePath(locale, page.slug)} className="diagram-label"
              data-label={part} data-side={side} data-lit={active === part}
              onFocus={() => setActive(part)} onPointerEnter={() => setActive(part)}>
              <strong>{page.label}</strong><small>{name[locale]}</small>
            </Link>;
          })}
        </nav>
      </div>
    </section>
  );
}
