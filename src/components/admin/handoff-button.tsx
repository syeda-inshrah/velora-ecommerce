"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "../api";

export function HandoffButton({ id, state }: { id: string; state: "new" | "resolved" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div>
      <button type="button" className="link-btn" disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try { await api(`/api/admin/handoffs/${id}`, "PATCH", { state: state === "new" ? "resolved" : "new" }); router.refresh(); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
      }}>{state === "new" ? "Mark resolved" : "Reopen"}</button>
      <p className="error" role="alert">{error}</p>
    </div>
  );
}
