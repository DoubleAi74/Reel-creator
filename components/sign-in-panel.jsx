"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";

export function SignInPanel({ error = false }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(error ? "Sign-in did not complete. Please try again." : "");
  async function login() {
    setBusy(true); setMessage("");
    try { await signIn("google", { redirectTo: "/" }); }
    catch { setMessage("Sign-in is temporarily unavailable. Please try again."); setBusy(false); }
  }
  return <section className="w-full max-w-sm space-y-4 rounded-xl border p-6">
    <h1 className="text-2xl font-semibold">Sign in to Cross Lang</h1>
    <p>Keep your lessons and audio together across devices. Your first sign-in creates your account.</p>
    {message ? <p role="alert">{message}</p> : null}
    <button onClick={login} disabled={busy} className="w-full rounded border p-3 font-semibold disabled:opacity-50">{busy ? "Opening Google…" : "Continue with Google"}</button>
    <p className="text-sm">Use your Google account to sign in or recover access. Cross Lang does not store your password.</p>
  </section>;
}
