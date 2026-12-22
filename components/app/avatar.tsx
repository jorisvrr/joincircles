import type { CSSProperties } from "react";
import { initials } from "@/lib/platform";

/** A member's photo, or their initials in the blue-tinted circle used on iOS. */
export function Avatar({ name, src, size = 44 }: { name: string; src?: string | null; size?: number }) {
  return (
    <span className="avatar" style={{ "--size": size + "px" } as CSSProperties} aria-hidden="true">
      {src ? <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" /> : initials(name)}
    </span>
  );
}
