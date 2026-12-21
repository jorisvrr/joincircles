"use client";
import { Icon } from "@/components/app/icons";

export default function PageError({ retry }: { error: Error; retry: () => void }) {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return (
    <div className="page">
      <div className="empty" role="alert">
        <Icon name={offline ? "offline" : "close"} />
        <h2>{offline ? "You're offline" : "This didn't load"}</h2>
        <p>{offline ? "Circles needs a connection to show members' information." : "Something went wrong on our side. Your information is safe."}</p>
        <button className="btn primary" onClick={retry}>Try again</button>
      </div>
    </div>
  );
}
