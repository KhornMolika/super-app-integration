"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, AlertCircle, Info } from "lucide-react";
import { INITIAL_MINIAPPS } from "@/lib/mock-data";
import { MiniAppRecord, Role } from "@/lib/types";

interface ToastItem {
  id: string;
  message: string;
  tone: "success" | "warning" | "info";
}

interface PrototypeContextValue {
  miniApps: MiniAppRecord[];
  role: Role;
  setRole: (role: Role) => void;
  dark: boolean;
  toggleDark: () => void;
  addOrUpdateMiniApp: (app: MiniAppRecord) => void;
  updateMiniApp: (id: string, updater: (prev: MiniAppRecord) => MiniAppRecord) => void;
  notify: (message: string, tone?: ToastItem["tone"]) => void;
}

const PrototypeContext = createContext<PrototypeContextValue | null>(null);

export function PrototypeProvider({ children }: { children: React.ReactNode }) {
  const [miniApps, setMiniApps] = useState<MiniAppRecord[]>(INITIAL_MINIAPPS);
  const [role, setRole] = useState<Role>("SUPER_ADMIN");
  const [dark, setDark] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const notify = (message: string, tone: ToastItem["tone"] = "success") => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  const addOrUpdateMiniApp = (app: MiniAppRecord) => {
    setMiniApps((prev) => {
      const idx = prev.findIndex((x) => x.id === app.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = app;
        return next;
      }
      return [app, ...prev];
    });
  };

  const updateMiniApp = (
    id: string,
    updater: (prev: MiniAppRecord) => MiniAppRecord
  ) => {
    setMiniApps((prev) => prev.map((m) => (m.id === id ? updater(m) : m)));
  };

  return (
    <PrototypeContext.Provider
      value={{
        miniApps,
        role,
        setRole,
        dark,
        toggleDark: () => setDark((d) => !d),
        addOrUpdateMiniApp,
        updateMiniApp,
        notify,
      }}
    >
      {children}

      {/* Stacked floating toasts (beui.dev style) */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none">
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-2.5 text-sm shadow-lg"
            >
              {t.tone === "success" && (
                <CheckCircle2 className="w-4 h-4 text-brand-500 shrink-0" />
              )}
              {t.tone === "warning" && (
                <AlertCircle className="w-4 h-4 text-accent-500 shrink-0" />
              )}
              {t.tone === "info" && (
                <Info className="w-4 h-4 text-slate-500 shrink-0" />
              )}
              <span className="font-medium text-slate-800 dark:text-slate-100">
                {t.message}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </PrototypeContext.Provider>
  );
}

export function usePrototype() {
  const ctx = useContext(PrototypeContext);
  if (!ctx) throw new Error("usePrototype must be used inside PrototypeProvider");
  return ctx;
}
