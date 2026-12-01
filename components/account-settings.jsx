"use client";
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { clearPrivateBrowserState } from "./account-boundary";

export function AccountSettings() {
  const [profile, setProfile] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch("/api/account", { cache: "no-store" }).then(async (response) => {
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Sign in to manage your account.");
      if (!cancelled) setProfile(payload.profile);
    }).catch((error) => { if (!cancelled) setMessage(error.message); });
    return () => { cancelled = true; };
  }, []);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await fetch("/api/account", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ studyLanguage: profile.studyLanguage, explanationLanguage: profile.explanationLanguage }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Preferences could not be saved.");
      setProfile(payload.profile);
      setMessage("Language preferences saved.");
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (confirmation !== "DELETE") return;
    setBusy(true);
    try {
      const response = await fetch("/api/account", { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Deletion could not complete. Retry to finish cleanup.");
      await clearPrivateBrowserState();
      await signOut({ redirectUrl: "/" });
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto w-full max-w-xl space-y-6 p-6">
    <h1 className="text-2xl font-semibold">Account & languages</h1>
    {message ? <p role="status">{message}</p> : null}
    {profile ? <form onSubmit={save} className="grid gap-4">
      <label>Study language<select aria-label="Study language" value={profile.studyLanguage} onChange={(event) => setProfile({ ...profile, studyLanguage: event.target.value })} className="block w-full rounded border p-2">
        <option value="">Choose a language</option>{[["zh", "Chinese"], ["hi", "Hindi"], ["es", "Spanish"], ["fr", "French"], ["ja", "Japanese"], ["ko", "Korean"], ["ar", "Arabic"], ["en", "English"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Explanation language<select aria-label="Explanation language" value={profile.explanationLanguage} onChange={(event) => setProfile({ ...profile, explanationLanguage: event.target.value })} className="block w-full rounded border p-2">
        {[["en", "English"], ["zh", "Chinese"], ["hi", "Hindi"], ["es", "Spanish"], ["fr", "French"], ["ja", "Japanese"], ["ko", "Korean"], ["ar", "Arabic"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <p className="text-sm">These preferences are saved to your account. Lesson generation continues to use the language selected in the editor.</p>
      <button disabled={busy} className="rounded border p-2">Save preferences</button>
    </form> : null}
    <section className="space-y-3 border-t pt-6">
      <h2 className="font-semibold">Delete account</h2>
      <p>This removes your account, saved lessons and uploaded audio. Active work must finish first. Your Google account is unaffected. Existing payment and accounting records are retained separately.</p>
      <label>Type DELETE to confirm<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="block w-full rounded border p-2" autoComplete="off" /></label>
      <button disabled={busy || confirmation !== "DELETE"} onClick={remove} className="rounded border border-red-600 p-2 text-red-700 disabled:opacity-40">Delete account</button>
    </section>
  </main>;
}
