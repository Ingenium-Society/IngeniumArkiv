"use client";

import type { PointerEvent } from "react";
import type { Locale } from "@/lib/i18n";

function tilt(event: PointerEvent<HTMLAnchorElement>) {
  const key = event.currentTarget;
  const rect = key.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width - .5;
  const y = (event.clientY - rect.top) / rect.height - .5;
  key.style.setProperty("--key-x", `${10 - y * 36}deg`);
  key.style.setProperty("--key-y", `${-14 + x * 44}deg`);
}

export default function LogoKey({ locale }: { locale: Locale }) {
  return <div className="key-stage">
    <a className="logo-key" href="#navigator" onPointerMove={tilt}
      onPointerLeave={event => {
        event.currentTarget.style.removeProperty("--key-x");
        event.currentTarget.style.removeProperty("--key-y");
      }}
      aria-label={locale === "id" ? "Jelajahi klub" : "Explore the club"}>
      <span className="key-pose" aria-hidden="true">
        <span className="key-base" />
        <span className="key-rim" />
        <span className="key-face">
          <span className="key-mark" />
          <span className="key-inscription">INGENIUM SOCIETY</span>
        </span>
      </span>
    </a>
  </div>;
}
