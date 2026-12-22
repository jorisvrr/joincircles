"use client";
import { useId, useState } from "react";
import { Icon } from "./icons";

/**
 * Narrows a list already on the page as you type: nothing is fetched, so it answers at once.
 * Each item to search carries its words in data-find.
 */
export function Filter({ label, list }: { label: string; list: string }) {
  const id = useId();
  const [shown, setShown] = useState<number | null>(null);
  return (
    <div className="filter">
      <label htmlFor={id} className="sr-only">{label}</label>
      <Icon name="search" />
      <input
        id={id}
        type="search"
        placeholder={label}
        autoComplete="off"
        enterKeyHint="search"
        onInput={(e) => {
          const words = e.currentTarget.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
          let count = 0;
          document.querySelectorAll<HTMLElement>(`#${CSS.escape(list)} [data-find]`).forEach((el) => {
            const hit = words.every((w) => el.dataset.find!.includes(w));
            el.hidden = !hit;
            if (hit) count++;
          });
          setShown(words.length ? count : null);
        }}
      />
      <span className="sr-only" role="status">{shown === null ? "" : shown === 1 ? "1 conversation" : `${shown} conversations`}</span>
    </div>
  );
}
