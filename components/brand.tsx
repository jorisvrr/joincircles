import { ViewTransition, type CSSProperties, type ReactNode } from "react";
import { site } from "@/lib/site";

/**
 * The Orbit, from Shared/OrbitMark.swift: in a 100-unit square, a ring of radius 33 and
 * stroke 10 with a 34° gap centred at −45°, closed by a 12.4-unit blue point.
 * With `draw`, the ring draws itself and the point travels the last part of the orbit
 * into the gap (Motion.orbit, 1.1 s). Static under Reduce Motion.
 */
export function Orbit({
  draw = false,
  delay = 0,
  className,
}: {
  draw?: boolean;
  delay?: number;
  className?: string;
}) {
  return (
    <svg
      className={"orbit" + (className ? " " + className : "")}
      aria-hidden="true"
      viewBox="0 0 100 100"
      data-draw={draw || undefined}
      style={delay ? ({ "--delay": delay + "ms" } as CSSProperties) : undefined}
    >
      <circle
        className="ring"
        cx="50"
        cy="50"
        r="33"
        stroke="currentColor"
        fill="none"
        strokeWidth="10"
        transform="rotate(-28 50 50)"
      />
      <g className="point-path">
        <circle
          className="point"
          cx="73.335"
          cy="26.665"
          r="6.2"
          fill="#7AA2FF"
        />
      </g>
    </svg>
  );
}

/**
 * The Orbit that carries across from the landing page into the application: a named
 * view transition morphs it from the emblem into the introduction. Browsers without
 * view transitions simply show the next page.
 */
export function SharedOrbit({ draw = false }: { draw?: boolean }) {
  return (
    <ViewTransition name="circles-orbit" share="orbit-morph" default="none">
      <Orbit draw={draw} />
    </ViewTransition>
  );
}

/**
 * Serif statement that comes into focus word by word (BlurRevealRenderer in the app).
 * Assistive technology reads the sentence once, as plain text.
 */
export function Reveal({ text, delay = 0 }: { text: string; delay?: number }) {
  const words = text.split(" ");
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) => (
          <span key={i}>
            <span
              className="reveal-word"
              style={{ "--i": i, "--delay": delay + "ms" } as CSSProperties}
            >
              {word}
            </span>
            {i < words.length - 1 ? " " : ""}
          </span>
        ))}
      </span>
    </>
  );
}

function Icon({
  children,
  size = 20,
  stroke = 2,
}: {
  children: ReactNode;
  size?: number;
  stroke?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}
export const Back = () => (
  <Icon stroke={2.2}>
    <path d="m14.5 5-7 7 7 7" />
  </Icon>
);
export const Close = () => (
  <Icon size={18} stroke={2.2}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
);
export const Chevron = () => (
  <Icon size={14} stroke={2.4}>
    <path d="m9 5 7 7-7 7" />
  </Icon>
);
export const Arrow = () => (
  <Icon size={16} stroke={2}>
    <path d="M5 12h14m-6-6 6 6-6 6" />
  </Icon>
);
export const Check = ({ size = 14 }: { size?: number }) => (
  <Icon size={size} stroke={3}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export function Instagram({
  children = "Instagram",
}: {
  children?: ReactNode;
}) {
  return (
    <a href={site.instagram.url} rel="noreferrer" target="_blank">
      <Icon size={16} stroke={1.8}>
        <rect x="3" y="3" width="18" height="18" rx="5.5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.4" cy="6.6" r=".6" fill="currentColor" />
      </Icon>
      {children}
    </a>
  );
}
