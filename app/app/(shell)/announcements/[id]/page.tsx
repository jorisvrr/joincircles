import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Icon } from "@/components/app/icons";
import { requireMember } from "@/lib/server/viewer";
import { longWhen } from "@/lib/server/data";

export const metadata: Metadata = { title: "From Circles" };

export default async function Announcement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireMember("/app/announcements/" + id);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const { data } = await v.supabase.from("announcements").select("title, body, created_at").eq("id", id).maybeSingle();
  if (!data) notFound();
  /* Read here is read in the notification list as well. */
  await v.supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("link", "/app/announcements/" + id).is("read_at", null);
  return (
    <article className="page">
      <Link className="back" href="/app/today"><Icon name="back" />Today</Link>
      <p className="eyebrow" style={{ marginTop: 16 }}>From Circles</p>
      <h1 className="gathering-title">{data.title}</h1>
      <p className="footnote">{longWhen(data.created_at)}</p>
      <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.5 }}>{data.body}</p>
    </article>
  );
}
