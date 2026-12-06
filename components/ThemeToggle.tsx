"use client";

import { useEffect, useState } from "react";
import { useTheme } from "./theme-provider";
import { MoonIcon, SunIcon } from "./ui-icons";

/** plain: a bare circle with a thin sun or moon icon, for button rows. */
export default function ThemeToggle({ variant = 'default' }: { variant?: 'default' | 'plain' }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (variant === 'plain') {
    const isDarkTheme = mounted && resolvedTheme === "dark";
    return (
      <button
        type="button"
        onClick={() => setTheme(isDarkTheme ? "light" : "dark")}
        disabled={!mounted}
        aria-label={isDarkTheme ? "Svetla tema" : "Tamna tema"}
        className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[var(--panel-2)] text-[var(--text)] transition-transform active:scale-[0.94]"
      >
        {mounted && (isDarkTheme ? <SunIcon size={21} strokeWidth={1.5} /> : <MoonIcon size={21} strokeWidth={1.5} />)}
      </button>
    );
  }

  if (!mounted) {
    return (
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--panel)] text-[var(--muted)] shadow-[var(--soft-shadow)] backdrop-blur-2xl">
        <span className="h-3.5 w-3.5 rounded-full bg-[var(--muted)]/50" />
      </div>
    );
  }

  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="group flex h-12 w-12 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--panel)] text-[var(--text)] shadow-[var(--soft-shadow)] backdrop-blur-2xl transition-all active:scale-[0.94]"
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {isDark ? (
        <SunIcon size={20} className="transition-transform group-hover:rotate-12" />
      ) : (
        <MoonIcon size={20} className="transition-transform group-hover:-rotate-12" />
      )}
    </button>
  );
}
