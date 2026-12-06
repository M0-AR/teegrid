import { cn } from "@/lib/cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("size-9", className)}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="12" fill="currentColor" />
      <path d="M12 30V10" stroke="#F7F3E9" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M12.8 11.2c5.4-3 8.2 2.8 14.4-.2v9.4c-6.2 3-9-2.8-14.4.2v-9.4Z"
        fill="#C8A24A"
      />
      <path
        d="M17 32.5h6.5M20.25 28.5v4"
        stroke="#F7F3E9"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="27.5" cy="30.5" r="2.5" stroke="#E5CC86" strokeWidth="1.3" />
    </svg>
  );
}

export function Logo({
  className,
  wordmarkClassName,
  light = false,
}: {
  className?: string;
  wordmarkClassName?: string;
  light?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark className={light ? "text-brass" : "text-pine"} />
      <span
        className={cn(
          "font-display text-[1.35rem] leading-none tracking-[-0.045em]",
          light ? "text-paper-soft" : "text-ink",
          wordmarkClassName,
        )}
      >
        Tee<span className="italic text-brass">Grid</span>
      </span>
    </div>
  );
}
