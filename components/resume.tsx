"use client";
import { useEffect, useState } from "react";
import { hasDraft } from "./draft";

/** Under “Apply now”: the default line, or a note that a saved draft will be resumed. */
export function ResumeHint() {
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(hasDraft()), []);
  return (
    <p className="footnote" aria-live="polite">
      {saved
        ? "Your answers are saved. You’ll pick up where you left off."
        : "About four minutes"}
    </p>
  );
}
