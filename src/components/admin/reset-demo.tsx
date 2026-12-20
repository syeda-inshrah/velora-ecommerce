"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "../api";
import { Field } from "../field";

export function ResetDemo() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  return (
    <form className="checkout" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError(""); setNote("");
      try { await api("/api/admin/reset", "POST", { confirm: text }); setText(""); setNote("Demo data restored."); router.refresh(); } catch (x) { setError(messageOf(x)); } finally { setBusy(false); }
    }}>
      <p>This deletes every demo order, cart, chat, note and email, undoes product edits, then loads the samples again. It cannot be undone.</p>
      <Field label="Type RESET to confirm" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
      <button className="btn" disabled={busy || text !== "RESET"}>{busy ? "Resetting…" : "Reset demo data"}</button>
      <p className="error" role="alert">{error}</p>
      {note && <p role="status">{note}</p>}
    </form>
  );
}
