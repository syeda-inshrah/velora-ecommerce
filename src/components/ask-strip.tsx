"use client";

import { useState } from "react";
import { useStore } from "./store";

export function AskStrip({ image }: { image: React.ReactNode }) {
  const { ask } = useStore();
  const [q, setQ] = useState("");
  return (
    <section className="ask" aria-labelledby="ask-title">
      <div className="ask-media">{image}</div>
      <div className="ask-body">
        <h2 id="ask-title">Not sure what to give them?</h2>
        <p>Describe the person, a budget or a material. Velora answers from the real catalogue and stock.</p>
        <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) { ask(q.trim()); setQ(""); } }}>
          <label className="sr" htmlFor="ask-q">What are you looking for?</label>
          <input id="ask-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="A gift for someone who writes, under $50" autoComplete="off" />
          <button className="btn">Ask Velora</button>
        </form>
      </div>
    </section>
  );
}
