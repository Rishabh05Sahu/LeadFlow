"use client";

import { Eye, EyeOff } from "lucide-react";
import * as React from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A password field that can be read back.
 *
 * Typing a password you cannot see is where sign-up attempts quietly fail —
 * a mistyped character in a field that also demands a confirmation means two
 * invisible mistakes to find. Showing it is the single change that removes
 * both.
 *
 * The toggle is `type="button"` deliberately: inside a form, a button without
 * one submits it, so revealing the password would attempt a sign-in.
 */
function PasswordInput({
  className,
  disabled,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        disabled={disabled}
        type={visible ? "text" : "password"}
        // Room for the button, so a long password never runs underneath it.
        className={cn("pr-9", className)}
      />

      <button
        type="button"
        onClick={() => {
          setVisible((shown) => !shown);
        }}
        disabled={disabled}
        // The state is announced rather than drawn: a sighted user reads the
        // icon, a screen reader reads this.
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        // Skipped when tabbing between fields — someone filling the form with
        // a keyboard is heading for the next input, not this.
        tabIndex={-1}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-lg transition-colors focus-visible:ring-3 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
      >
        {visible ? (
          <EyeOff className="size-4" aria-hidden />
        ) : (
          <Eye className="size-4" aria-hidden />
        )}
      </button>
    </div>
  );
}

export { PasswordInput };
