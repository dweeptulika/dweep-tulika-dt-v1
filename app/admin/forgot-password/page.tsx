"use client";

export const dynamic = "force-dynamic";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const redirectTo = `${window.location.origin}/auth/callback?next=/admin/reset-password`;
    const { error: resetError } = await authClient.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    if (resetError) {
      console.error("[Dweep Tulika auth] Supabase password-reset request failed", resetError);
      setError("Password recovery could not be requested. Check the email address and try again.");
    } else {
      setMessage("If this newsroom account exists, a password-reset link has been sent. Check your inbox and spam folder.");
    }
    setBusy(false);
  }

  return (
    <main className="adminLogin">
      <div className="adminLoginCard">
        <div className="kicker">Dweep Tulika Newsroom</div>
        <h1>Reset password</h1>
        <p>Enter your newsroom email address. We will send a secure password-reset link.</p>
        <form onSubmit={requestReset}>
          <label>
            Email
            <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          {error && <p className="adminError" role="alert">{error}</p>}
          {message && <p className="adminMessage" role="status">{message}</p>}
          <button disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
        </form>
        <Link href="/admin/login">Back to editorial login</Link>
      </div>
    </main>
  );
}
