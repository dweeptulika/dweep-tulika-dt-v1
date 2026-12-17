"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth/client";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const { error: signInError } = await authClient.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      console.error("[Dweep Tulika auth] Supabase sign-in failed", signInError);
      setError("Sign-in failed. If this is your first login after the newsroom migration, reset your password and try again.");
      setBusy(false);
      return;
    }
    router.replace("/admin");
    router.refresh();
  }

  return (
    <div className="adminLogin">
      <div className="adminLoginCard">
        <div className="kicker">Dweep Tulika Newsroom</div>
        <h1>Editorial Login</h1>
        <p>Sign in to manage drafts and publish reports.</p>
        <form onSubmit={submit}>
          <label>
            Email
            <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          <label>
            Password
            <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {error && <p className="adminError" role="alert">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? "Please wait…" : "Sign In"}</button>
        </form>
        <Link href="/admin/forgot-password">Forgot password?</Link>
        <Link href="/">Return to website</Link>
      </div>
    </div>
  );
}
