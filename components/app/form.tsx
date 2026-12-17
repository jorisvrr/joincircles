"use client";
import { useActionState, useTransition, type ReactNode } from "react";
import type { FormState } from "@/lib/actions/auth";

/**
 * A form for a server action that keeps what was typed when the action returns an error (it is
 * submitted through a transition, so React doesn't reset it) and announces the result.
 */
export function ActionForm({
  action,
  children,
  submit,
  pending = "Saving…",
  className = "form",
  danger = false,
  block = true,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  children: ReactNode;
  submit: string;
  pending?: string;
  className?: string;
  danger?: boolean;
  block?: boolean;
}) {
  const [state, run] = useActionState(action, undefined);
  const [busy, start] = useTransition();
  return (
    <form
      className={className}
      // A submit before the page has hydrated must never put a password in the address bar.
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        start(() => run(data));
      }}
    >
      {children}
      <div role="status" aria-live="polite">
        {state?.error && <p className="notice error">{state.error}</p>}
        {state?.ok && <p className="notice success">{state.ok}</p>}
      </div>
      <button type="submit" className={"btn " + (danger ? "danger" : "primary") + (block ? " block" : "")} disabled={busy}>
        {busy ? pending : submit}
      </button>
    </form>
  );
}

/** A one-button form for a server action that takes no input (accept, decline, leave…). */
export function ActionButton({
  action,
  children,
  className = "btn",
  confirm,
}: {
  action: () => Promise<{ error?: string } | void>;
  children: ReactNode;
  className?: string;
  confirm?: string;
}) {
  const [busy, start] = useTransition();
  const [state, run] = useActionState(async () => (await action()) ?? null, null);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(() => run());
        }}
      >
        {children}
      </button>
      {state?.error && (
        <span className="notice error" role="alert">
          {state.error}
        </span>
      )}
    </>
  );
}
