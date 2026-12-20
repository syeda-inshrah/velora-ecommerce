"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="wrap page empty"><h1>This page didn&apos;t load</h1><p>Your cart is safe. Try again, or come back in a minute.</p><button className="btn" onClick={reset}>Try again</button></div>;
}
