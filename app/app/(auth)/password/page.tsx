import type { Metadata } from "next";
import { ResetForm } from "@/components/app/join-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default function NewPassword() {
  return (
    <>
      <h1>Choose a new password</h1>
      <p className="lede">Your other devices will be signed out.</p>
      <ResetForm />
      <div className="links">
        <a href="/app">Back to sign in</a>
      </div>
    </>
  );
}
