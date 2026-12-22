"use client";
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Messages as one screen with two panes. On a phone only one shows: the list, or the open
 * conversation. From 960 px both stay side by side, and the list keeps its place and scroll while
 * conversations change on the right.
 */
export function InboxPane({ main, archived, children }: { main: ReactNode; archived: ReactNode; children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const list = segment === null || segment === "archived";
  const pane = useRef<HTMLElement>(null);
  const router = useRouter();
  useEffect(() => {
    // A pointer resting on a conversation, or a finger landing on it, starts loading it in full.
    const el = pane.current;
    if (!el) return;
    const recent = new Map<string, number>();
    const warm = (e: Event) => {
      const href = (e.target as Element).closest?.("a.row")?.getAttribute("href");
      if (!href?.startsWith("/app/messages/") || Date.now() - (recent.get(href) ?? 0) < 25_000) return;
      recent.set(href, Date.now());
      router.prefetch(href, { kind: "full" });
    };
    el.addEventListener("pointerover", warm);
    el.addEventListener("pointerdown", warm);
    return () => {
      el.removeEventListener("pointerover", warm);
      el.removeEventListener("pointerdown", warm);
    };
  }, [router]);
  useEffect(() => {
    // Mark the open conversation in the list, and take its unread count away at once: opening it
    // has just read it. The list itself is fetched again with the next navigation.
    const here = segment && segment !== "archived" && segment !== "new" ? "/app/messages/" + segment : null;
    for (const a of pane.current?.querySelectorAll<HTMLAnchorElement>("a.row") ?? []) {
      const open = a.getAttribute("href") === here;
      if (open) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
      if (open) {
        a.classList.remove("unread-row");
        a.querySelector(".unread")?.remove();
      }
    }
  }, [segment]);
  return (
    <div className="split" data-open={list ? "list" : "thread"}>
      <section className="inbox-pane" ref={pane} aria-label="Conversations">
        {segment === "archived" ? archived : main}
      </section>
      <section className="thread-pane">{children}</section>
    </div>
  );
}
