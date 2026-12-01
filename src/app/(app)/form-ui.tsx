"use client";
import { createContext, useContext, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { errorText, hint, label as labelClass, primaryButton, secondaryButton } from "./ui";

const PendingContext = createContext(false);

/**
 * Pengganti `<form action>`: mengirim lewat onSubmit + transisi. React 19 mereset form secara otomatis
 * sesudah `<form action>` selesai, sehingga input terkontrol (checkbox, radio) kembali kosong di DOM
 * sementara state masih menyimpan pilihan (mis. "Also template" tampil terpilih tapi tidak terkirim).
 * Dengan pengiriman manual, isian dan pilihan tetap utuh saat server mengembalikan error.
 */
export function ActionForm({
  action,
  children,
  ...props
}: Omit<React.FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit"> & { action: (formData: FormData) => void }) {
  const [pending, start] = useTransition();
  return (
    <form
      {...props}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(() => action(data));
      }}
    >
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
    </form>
  );
}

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
  const { pending: formPending } = useFormStatus();
  const manualPending = useContext(PendingContext);
  const pending = formPending || manualPending;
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
