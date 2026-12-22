import type { Metadata } from "next";
import { JoinForm } from "@/components/app/join-form";

export const metadata: Metadata = { title: "Your invitation" };

export default function Join() {
  return (
    <>
      <h1>Your invitation</h1>
      <p className="lede">Enter the code from your invitation and choose a password. The code works once.</p>
      <JoinForm />
      <div className="links">
        <a href="/app">Already joined? Sign in</a>
      </div>
    </>
  );
}
