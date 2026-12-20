import type { Metadata } from "next";
import { POLICIES } from "@/lib/assistant/policies";

export const metadata: Metadata = { title: "Help" };
export default function Page() {
  return (
    <div className="wrap page narrow">
      <h1>Help</h1>
      <p className="lead">These are sample policies for a fictional store, not real commitments.</p>
      <dl className="specs roomy">{Object.values(POLICIES).map((p) => <div key={p.title}><dt>{p.title}</dt><dd>{p.text}</dd></div>)}</dl>
    </div>
  );
}
