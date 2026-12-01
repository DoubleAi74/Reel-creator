"use client";

import { SessionProvider, signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";

const AccountContext = createContext({ signedIn: false, userId: null });
export const useAccountIdentity = () => useContext(AccountContext);

const IDENTITY_KEY = "cross-lang:account-boundary";
export async function clearPrivateBrowserState() {
  for (const key of Object.keys(localStorage)) {
    if (key === "reel-creator:autosave:v1" || key.startsWith("reel-creator:autosave:v1:account:")) localStorage.removeItem(key);
  }
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase("reel-creator-audio-v1");
    request.onsuccess = resolve;
    request.onerror = () => reject(new Error("Close other Cross Lang tabs and try again."));
    request.onblocked = () => reject(new Error("Close other Cross Lang tabs and try again."));
  });
}

export function AccountBoundary({ children }) {
  const { data: session, status } = useSession();
  const isLoaded = status !== "loading";
  const user = session?.user;
  const identity = user?.id || "guest";
  const [readyFor, setReadyFor] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    async function prepare() {
      const previous = localStorage.getItem(IDENTITY_KEY);
      if (previous !== identity) await clearPrivateBrowserState();
      if (!cancelled) {
        localStorage.setItem(IDENTITY_KEY, identity);
        setReadyFor(identity);
      }
    }
    void prepare().catch((failure) => { if (!cancelled) setError(failure.message); });
    return () => { cancelled = true; };
  }, [identity, isLoaded]);

  async function logout() {
    setError("");
    setReadyFor(null);
    try {
      const response = await fetch("/api/account/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sign-out could not complete. Please try again.");
      await clearPrivateBrowserState();
      localStorage.setItem(IDENTITY_KEY, "guest");
      await signOut({ redirectUrl: "/" });
    } catch (failure) { setError(failure.message); }
  }
  if (error) return <main className="p-6" role="alert">{error} <button onClick={() => window.location.reload()}>Retry</button></main>;
  if (!isLoaded || readyFor !== identity) return <main className="p-6" aria-busy="true">Opening your workspace…</main>;
  return <AccountContext.Provider value={{ signedIn: Boolean(user), userId: user?.id || null }}>
    <nav aria-label="Account" className="flex flex-wrap items-center justify-end gap-4 border-b border-[var(--border)] bg-[var(--page)] px-4 py-2 text-sm">
      <Link href="/">Editor</Link>
      <Link href="/dashboard">Lessons</Link>
      {user ? <><Link href="/account">Account & languages</Link><button onClick={logout}>Sign out</button></> : <>
        <Link href="/sign-in">Sign in</Link><Link href="/sign-up">Create account</Link>
      </>}
    </nav>
    {children}
  </AccountContext.Provider>;
}

export function AccountProvider({ children }) {
  return <SessionProvider refetchInterval={60} refetchOnWindowFocus><AccountBoundary>{children}</AccountBoundary></SessionProvider>;
}
