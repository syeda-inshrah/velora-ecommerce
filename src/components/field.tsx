import { useId } from "react";

type Props = { label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>;

export function Field({ label, error, hint, ...input }: Props) {
  const id = useId();
  const described = [hint && `${id}-h`, error && `${id}-e`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={described} {...input} />
      {hint && <small id={`${id}-h`}>{hint}</small>}
      {error && <small id={`${id}-e`} className="error">{error}</small>}
    </div>
  );
}
