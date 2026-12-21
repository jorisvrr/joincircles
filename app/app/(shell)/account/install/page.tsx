import type { Metadata } from "next";
import { Head } from "@/components/app/blocks";
import { requireMember } from "@/lib/server/viewer";

export const metadata: Metadata = { title: "Add to Home Screen" };

export default async function Install() {
  await requireMember("/app/account/install");
  return (
    <div className="page">
      <Head title="Add Circles to your Home Screen" back={{ href: "/app/account", label: "Account" }} />
      <section className="card stack">
        <h2 className="title3">iPhone and iPad (Safari)</h2>
        <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
          <li>Tap Share (the square with an arrow).</li>
          <li>Choose Add to Home Screen, then Add.</li>
          <li>Open Circles from the Home Screen. Sign in once more there.</li>
          <li>To get notifications, turn them on in Account, under Notifications and messages (iOS 16.4 or later).</li>
        </ol>
      </section>
      <section className="card stack">
        <h2 className="title3">Android (Chrome)</h2>
        <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
          <li>Open the ⋮ menu.</li>
          <li>Choose Install app or Add to Home screen.</li>
        </ol>
      </section>
      <section className="card stack">
        <h2 className="title3">Computer (Chrome, Edge, Safari)</h2>
        <p style={{ margin: 0 }}>Use Install in the address bar, or File › Add to Dock in Safari.</p>
      </section>
      <p className="list-foot">The installed app keeps no member information offline. Without a connection it shows a short offline page.</p>
    </div>
  );
}
