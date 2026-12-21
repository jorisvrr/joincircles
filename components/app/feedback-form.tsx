"use client";
import { useEffect, useRef, useState } from "react";
import { sendFeedback } from "@/lib/actions/member";
import type { FormState } from "@/lib/actions/auth";
import { feedbackKinds } from "@/lib/platform";
import { ActionForm } from "./form";
import { Added } from "./photos";
import { usePhotos } from "./upload";
import { Icon } from "./icons";

export function Rating({ legend }: { legend: string }) {
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="stars">
        {[1, 2, 3, 4, 5].map((n) => (
          <label className="chip" key={n}>
            <input type="radio" name="rating" value={n} aria-label={`${n} out of 5`} />
            {n}
          </label>
        ))}
      </div>
      <small className="hint">1 is not good, 5 is wonderful. Optional.</small>
    </fieldset>
  );
}

/** Where the member was before coming here. Only the kind of screen is kept, never whose or which. */
export function FeedbackForm({ from }: { from: string }) {
  const photos = usePhotos("feedback", 3);
  const [screen, setScreen] = useState(from);
  const sent = useRef(0);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!from) setScreen(sessionStorage.getItem("circles.screen") ?? "");
  }, [from]);
  async function send(state: FormState, form: FormData) {
    const result = await sendFeedback(state, form);
    if (result?.ok) {
      photos.clear();
      sent.current += 1;
      setRound(sent.current);
    }
    return result;
  }
  return (
    <ActionForm action={send} submit="Send" pending="Sending…">
      <div key={round} className="form">
        <label className="field">
          <span>About</span>
          <select name="kind" defaultValue="general">
            {Object.entries(feedbackKinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Your feedback</span>
          <textarea name="body" maxLength={4000} rows={5} required />
        </label>
        <Rating legend="How is Circles so far?" />
      </div>
      <div className="field">
        <button type="button" className="btn small" style={{ justifySelf: "start" }} onClick={photos.choose} disabled={photos.busy || photos.full}>
          <Icon name="photo" />
          {photos.busy ? "Preparing…" : "Add a screenshot"}
        </button>
        <Added photos={photos.photos} onRemove={photos.remove} />
        <input {...photos.field} />
        {photos.error && <small className="hint bad" role="alert">{photos.error}</small>}
        {photos.photos.map((p) => <input key={p.path} type="hidden" name="screenshot" value={p.path} />)}
      </div>
      <input type="hidden" name="screen" value={screen} />
      <p className="footnote">Sent along: the kind of device and browser, the version of Circles, and which screen you came from. Nothing about other members.</p>
    </ActionForm>
  );
}
