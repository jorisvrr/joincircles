import "./review.css";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { isRoom, ready } from "@/lib/server/config";
import { readSession, stage, whoIs, type Stage } from "@/lib/server/session";
import type { Access } from "@/lib/review";
import Room from "./room";
import SignIn from "./sign-in";

type Props = { params: Promise<{ room: string }> };

/**
 * The review room. Its address comes from REVIEW_PATH; every other address here is an ordinary
 * "not found". The address is only a precaution: the dashboard is sent to a verified reviewer or
 * member of staff and to nobody else, and each request for data is authorised again.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  if (!isRoom((await params).room)) notFound();
  return {
    title: "Review — Circles",
    robots: { index: false, follow: false, nocache: true },
  };
}
export default async function Page({ params }: Props) {
  await connection();
  if (!isRoom((await params).room)) notFound();
  let at: Stage = "password";
  let access: Access | undefined;
  try {
    const found = ready() ? await whoIs(await readSession()) : undefined;
    if (found) at = stage(found.user);
    access = found?.access;
  } catch {
    console.error("review.unavailable");
  }
  return at === "ready" && access ? <Room access={access} /> : <SignIn start={at} />;
}
