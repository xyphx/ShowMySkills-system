"use client";

import { Crown, GraduationCap } from "lucide-react";

/**
 * Simplified student community honors:
 * - Regular Student: Normal/default student community status (never Admin).
 * - Ambassador: Primary assignable campus community honor.
 *
 * Obsolete or legacy tags (Admin, Maintainer, Promoter, Contributor, Regular)
 * display safely as "Regular Student".
 */
export const STUDENT_ROLE_TAGS = {
  "Regular Student": {
    label: "Regular Student",
    icon: GraduationCap,
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
    dot: "bg-slate-500",
    ring: "ring-slate-500/20",
    desc: "Standard verified student member",
  },
  Ambassador: {
    label: "Ambassador",
    icon: Crown,
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200",
    dot: "bg-amber-500",
    ring: "ring-amber-500/20",
    desc: "Campus community & outreach lead",
  },
};

/**
 * Maps legacy stored tags (Admin, Maintainer, Promoter, Contributor, Regular)
 * to the supported community tags without changing the account role.
 */
export function resolveStudentRoleTag(tag) {
  const normalized = String(tag || "").trim().toLowerCase();
  return normalized === "ambassador" ? "Ambassador" : "Regular Student";
}

export default function StudentRoleTag({
  tag,
  size = "sm",
  showIcon = true,
  className = "",
}) {
  if (!tag) return null;

  const config = STUDENT_ROLE_TAGS[resolveStudentRoleTag(tag)];

  const Icon = config.icon;

  const sizeClasses = {
    xs: "px-1.5 py-0.2 text-[9px] gap-1",
    sm: "px-2 py-0.5 text-[10px] gap-1",
    md: "px-2.5 py-1 text-xs gap-1.5",
    lg: "px-3 py-1.5 text-sm gap-2",
  };

  const iconSizes = {
    xs: "w-2.5 h-2.5",
    sm: "w-3 h-3",
    md: "w-3.5 h-3.5",
    lg: "w-4 h-4",
  };

  return (
    <span
      title={`Community Honor: ${config.label} — ${config.desc}`}
      className={`inline-flex items-center font-bold tracking-tight rounded-full border shadow-2xs transition-all ${
        config.bg
      } ${config.text} ${config.border} ${sizeClasses[size] || sizeClasses.sm} ${className}`}
    >
      {showIcon && <Icon className={`${iconSizes[size] || iconSizes.sm} shrink-0`} />}
      <span>{config.label}</span>
    </span>
  );
}
