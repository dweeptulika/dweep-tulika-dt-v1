"use client";

export const dynamic = "force-dynamic";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    authClient.auth.getUser().then(({ data, error: userError }) => {
      if (!active) return;
      if (userError || !data.user) {
        router.replace("/admin/forgot-password?error=recovery_session_missing");
        return;
      }
      setReady(true);
    });
    return () => { active = false; };
  }, [router]);

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    const { error: updateError } = await authClient.auth.updateUser({ password });
    if (updateError) {
      console.error("[Dweep Tulika auth] Supabase password update failed", updateError);
      setError("The password could not be updated. Request a new reset link and try again.");
      setBusy(false);
      return;
    }
    await authClient.auth.signOut();
    setMessage("Password updated. You can now sign in using your new password.");
    setBusy(false);
    router.replace("/admin/login?password_reset=success");
    router.refresh();
  }

  return (
    <main className="adminLogin">
      <div className="adminLoginCard">
        <div className="kicker">Dweep Tulika Newsroom</div>
        <h1>Choose a new password</h1>
        {!ready ? <p>Verifying your password-reset session…</p> : (
          <form onSubmit={updatePassword}>
            <label>
              New password
              <input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label>
              Confirm new password
              <input type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={(event) => setConfirm(event.target.value)} />
            </label>
            {error && <p className="adminError" role="alert">{error}</p>}
            {message && <p className="adminMessage" role="status">{message}</p>}
            <button disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
          </form>
        )}
        <Link href="/admin/login">Back to editorial login</Link>
      </div>
    </main>
  );
}
