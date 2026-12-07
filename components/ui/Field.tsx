import * as React from "react";
import { cn } from "@/lib/utils";

type FieldProps = {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  required?: boolean;
};

export function Field({ label, hint, error, children, required }: FieldProps) {
  return (
    <label className="block">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-sm font-medium text-ink2">
          {label}
          {required && <span className="text-terracotta"> *</span>}
        </span>
        {hint && <span className="text-xs text-ink3">{hint}</span>}
      </div>
      {children}
      {error && <p className="mt-1 text-xs text-crisis">{error}</p>}
    </label>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(function Input({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      {...props}
      className={cn(
        "w-full rounded-md border border-line bg-bone px-3.5 py-2.5",
        "text-[15px] text-ink placeholder:text-ink3",
        "focus:border-terracotta focus:outline-none",
        className
      )}
    />
  );
});

/** A password box with a Show / Hide button, so people can check what they typed. */
export const PasswordInput = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">
>(function PasswordInput({ className, ...props }, ref) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative">
      <Input
        ref={ref}
        {...props}
        type={show ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={cn("pr-20", className)}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-pressed={show}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 px-3.5 text-sm font-medium text-terracotta hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-terracotta rounded-r-md"
      >
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
});

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      {...props}
      className={cn(
        "w-full rounded-md border border-line bg-bone px-3.5 py-2.5",
        "text-[15px] text-ink placeholder:text-ink3",
        "focus:border-terracotta focus:outline-none resize-y min-h-[88px]",
        className
      )}
    />
  );
});

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className, children, ...props }, ref) {
  return (
    <select
      ref={ref}
      {...props}
      className={cn(
        "w-full rounded-md border border-line bg-bone px-3.5 py-2.5",
        "text-[15px] text-ink focus:border-terracotta focus:outline-none",
        className
      )}
    >
      {children}
    </select>
  );
});
