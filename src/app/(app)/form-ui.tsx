"use client";
import { useFormStatus } from "react-dom";
import { errorText, hint, label as labelClass, primaryButton, secondaryButton } from "./ui";

export function Field({
  label,
  error,
  help,
  children,
}: {
  label: string;
  error?: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={labelClass}>
      {label}
      {children}
      {help && !error && <span className={hint}>{help}</span>}
      {error && (
        <span role="alert" className={errorText}>
          {error}
        </span>
      )}
    </label>
  );
}

export function SubmitButton({ children, pendingText, variant = "primary", disabled = false }: { children: React.ReactNode; pendingText?: string; variant?: "primary" | "danger"; disabled?: boolean }) {
  const { pending } = useFormStatus();
  const cls = variant === "danger" ? `${secondaryButton} text-[#991B1B]` : primaryButton;
  return (
    <button type="submit" disabled={pending || disabled} className={cls}>
      {pending ? (pendingText ?? "Saving…") : children}
    </button>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-2xl bg-[#FFF1D6] px-4 py-3 text-sm font-semibold text-[#7A4A00]">
      {message}
    </p>
  );
}
