"use client";

import React from "react";
import Link from "next/link";
import { Moon, Sun, ShieldCheck } from "lucide-react";
import { usePrototype } from "./PrototypeProvider";
import { ROLES } from "@/lib/mock-data";
import { Role } from "@/lib/types";

export function TopNav({
  rightSlot,
}: {
  rightSlot?: React.ReactNode;
}) {
  const { role, setRole, dark, toggleDark } = usePrototype();

  return (
    <header className="sticky top-0 z-30 bg-[#FDFAF5]/90 dark:bg-[#131B0A]/90 backdrop-blur-md hairline-b">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-slate-900 dark:text-white font-semibold tracking-tight hover:opacity-80 transition-opacity"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#24330F] text-[#FDFAF5] text-xs font-bold">
              FA
            </span>
            <span className="hidden sm:inline">FSA MiniApp Platform</span>
          </Link>
          <span className="hidden md:inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            UI Prototype
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {rightSlot}

          {/* Role switcher for testing RBAC */}
          <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-2.5 py-1">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-500 shrink-0" />
            <select
              aria-label="Active Prototype Role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="bg-transparent text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
            >
              {ROLES.map((r) => (
                <option
                  key={r.id}
                  value={r.id}
                  className="bg-white dark:bg-slate-900"
                >
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={toggleDark}
            aria-label="Toggle dark mode"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
