"use client";

import React from "react";
import { CopyButton } from "@/components/motion/copy-button";
import {
  AnimatedBadge,
  type AnimatedBadgeStatus,
} from "@/components/motion/animated-badge";

export function CopyChip({
  value,
  className = "",
}: {
  value: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800/80 pl-2 pr-0.5 py-0.5 font-mono text-xs text-slate-600 dark:text-slate-300 ${className}`}
    >
      <span className="tabular-nums">{value}</span>
      <CopyButton
        value={value}
        className="h-5 w-5 border-0 bg-transparent px-0 py-0 text-slate-500 hover:text-slate-900 dark:hover:text-white"
      />
    </span>
  );
}

const BADGE_STATUS_MAP: Record<string, AnimatedBadgeStatus> = {
  APPROVED: "success",
  PASSED: "success",
  SUCCESS: "success",
  PRODUCTION: "success",
  FAILED: "danger",
  REJECTED: "danger",
  SUSPENDED: "danger",
  TESTING: "info",
  SUBMITTED: "info",
  IN_REVIEW: "warning",
  CHANGES_REQUESTED: "warning",
  RUNNING: "loading",
  BUILDING: "loading",
};

export function StatusPill({
  label,
  prefix,
}: {
  label: string;
  prefix?: string;
}) {
  const status: AnimatedBadgeStatus = BADGE_STATUS_MAP[label] ?? "neutral";
  const text = `${prefix ? `${prefix}: ` : ""}${label.replace(/_/g, " ")}`;

  return (
    <AnimatedBadge status={status} size="sm" contentKey={text}>
      {text}
    </AnimatedBadge>
  );
}
