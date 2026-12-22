import "../app/platform.css";
import type { Metadata, Viewport } from "next";

/**
 * Invitation links. Outside /app on purpose: no member session reaches these pages, and the address is
 * the one someone was sent. Never indexed, never counted by analytics, never cached.
 */
export const metadata: Metadata = {
  title: "You’re invited · Circles",
  description: "A personal invitation to Circles, a private network.",
  robots: { index: false, follow: false },
  openGraph: { title: "You’re invited to Circles", description: "A personal invitation to a private network." },
  twitter: { title: "You’re invited to Circles", description: "A personal invitation to a private network." },
};
export const viewport: Viewport = { themeColor: "#000000", interactiveWidget: "resizes-content" };

export default function InviteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app invite-page">
      <main className="auth">
        <div className="panel">{children}</div>
      </main>
    </div>
  );
}
