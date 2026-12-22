"use client";
import { useRef, type ReactNode } from "react";
import { Icon } from "./icons";

/**
 * The membership card, held: it leans a little toward the finger or pointer, and a tap shows it
 * full screen. Still under Reduce Motion.
 */
export function CardStage({ children, label }: { children: ReactNode; label: string }) {
  const card = useRef<HTMLDivElement>(null);
  const big = useRef<HTMLDialogElement>(null);
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lean = (x: number, y: number, el: HTMLElement | null) => {
    if (!el || still()) return;
    const r = el.getBoundingClientRect();
    const dx = (x - r.left) / r.width - 0.5;
    const dy = (y - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", (-dy * 8).toFixed(2) + "deg");
    el.style.setProperty("--ry", (dx * 10).toFixed(2) + "deg");
    el.style.setProperty("--gx", (50 + dx * 60).toFixed(1) + "%");
  };
  const rest = (el: HTMLElement | null) => {
    el?.style.setProperty("--rx", "0deg");
    el?.style.setProperty("--ry", "0deg");
    el?.style.setProperty("--gx", "50%");
  };
  return (
    <>
      <div
        ref={card}
        role="button"
        tabIndex={0}
        className="card-stage"
        aria-label={"Show " + label + " full screen"}
        onPointerMove={(e) => lean(e.clientX, e.clientY, card.current)}
        onPointerLeave={() => rest(card.current)}
        onPointerUp={() => rest(card.current)}
        onClick={() => big.current?.showModal()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); big.current?.showModal(); } }}
      >
        {children}
      </div>
      <dialog
        ref={big}
        className="card-full"
        aria-label={label}
        onClick={(e) => { if (e.target === e.currentTarget) big.current?.close(); }}
        onPointerMove={(e) => lean(e.clientX, e.clientY, e.currentTarget.querySelector<HTMLElement>(".card-stage"))}
      >
        <form method="dialog"><button className="round" aria-label="Close"><Icon name="close" /></button></form>
        <div className="card-stage">{children}</div>
      </dialog>
    </>
  );
}
