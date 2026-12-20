"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError, messageOf } from "../api";
import { Field } from "../field";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError(""); setFields({});
    try {
      await api("/api/admin/session", "POST", { email: f.get("email"), password: f.get("password") });
      router.replace("/admin");
      router.refresh();
    } catch (x) {
      const fe = x instanceof ApiError ? x.fields : {};
      setFields(fe);
      if (!Object.keys(fe).length) setError(messageOf(x));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate>
      <Field label="Email" name="email" type="email" autoComplete="username" error={fields.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" error={fields.password} />
      <button className="btn wide" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <p className="error" role="alert">{error}</p>
    </form>
  );
}
