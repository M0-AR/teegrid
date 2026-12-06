import { Loader2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "brass" | "danger" | "subtle";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-pine text-paper-soft shadow-[0_14px_30px_-18px_rgba(11,59,46,0.8)] hover:bg-pine-deep focus-visible:outline-pine",
  secondary:
    "border border-line-strong bg-paper-soft/80 text-ink hover:border-pine/30 hover:bg-paper-soft focus-visible:outline-pine",
  ghost: "text-ink-soft hover:bg-ink/5 hover:text-ink focus-visible:outline-pine",
  brass:
    "bg-brass text-pine-deep shadow-[0_14px_30px_-18px_rgba(200,162,74,0.9)] hover:bg-brass-soft focus-visible:outline-brass",
  danger:
    "bg-clay text-white shadow-[0_14px_30px_-18px_rgba(183,92,59,0.8)] hover:bg-[#9f4d30] focus-visible:outline-clay",
  subtle: "bg-pine/8 text-pine hover:bg-pine/12 focus-visible:outline-pine",
};

const sizes: Record<Size, string> = {
  sm: "h-9 gap-1.5 rounded-xl px-3 text-xs",
  md: "h-11 gap-2 rounded-2xl px-4 text-sm",
  lg: "h-13 gap-2.5 rounded-2xl px-6 text-[15px]",
  icon: "size-10 rounded-2xl",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: Variant;
  size?: Size;
  className?: string;
} = {}) {
  return cn(
    "inline-flex select-none items-center justify-center font-semibold tracking-[-0.01em] transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-45",
    variants[variant],
    sizes[size],
    className,
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  icon,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={buttonClasses({ variant, size, className })}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}
