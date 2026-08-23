"use client";

import { useEffect, useState } from "react";
import { useTheme } from "./theme-provider";
import { MoonIcon, SunIcon } from "./ui-icons";

export default function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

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
      className="group flex h-12 w-12 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--panel)] text-[var(--text)] shadow-[var(--soft-shadow)] backdrop-blur-2xl transition-all hover:-translate-y-0.5 hover:border-[var(--line-strong)] hover:bg-[var(--panel-2)]"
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
