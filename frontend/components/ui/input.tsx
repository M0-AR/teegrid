import type {
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("mb-1.5 block text-xs font-semibold tracking-wide text-ink-soft", className)}
      {...props}
    />
  );
}

const fieldBase =
  "w-full rounded-2xl border border-line bg-paper-soft/80 px-3.5 text-sm text-ink shadow-[0_1px_0_rgba(255,255,255,0.6)_inset] outline-none transition placeholder:text-ink-soft/45 hover:border-line-strong focus:border-pine/40 focus:bg-paper-soft focus:ring-4 focus:ring-pine/8 disabled:cursor-not-allowed disabled:opacity-50";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldBase, "h-11", className)} {...props} />;
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(fieldBase, "h-11 appearance-none pe-9", className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(fieldBase, "min-h-24 py-3", className)} {...props} />;
}

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      {label ? (
        <Label>
          {label}
          {required ? <span className="ms-1 text-clay">*</span> : null}
        </Label>
      ) : null}
      {children}
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-clay">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-soft/70">{hint}</p>
      ) : null}
    </div>
  );
}
