"use client";
import { useEffect } from "react";

/**
 * After signing out, forget what this browser kept for the member: recent searches and unsent
 * drafts. They are kept per member, but a shared device should not hold them for the next person.
 */
export function Forget() {
  useEffect(() => {
    for (const store of [localStorage, sessionStorage]) {
      try {
        for (const key of Object.keys(store)) if (key.startsWith("circles.")) store.removeItem(key);
      } catch {}
    }
  }, []);
  return null;
}
