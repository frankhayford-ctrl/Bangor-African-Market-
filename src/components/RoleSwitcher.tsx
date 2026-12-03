"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Role } from "@/lib/types";
import { roleLabel } from "@/lib/format";

const ROLES: Role[] = ["shopper", "store_owner", "driver", "admin"];

export function RoleSwitcher({
  current,
  sampleMode,
}: {
  current: Role;
  sampleMode: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  if (!sampleMode) return null;

  async function onChange(role: Role) {
    setError("");
    const res = await fetch("/api/profile/role", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(data?.error || "Could not switch role");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
        <span className="hidden sm:inline">Demo role</span>
        <select
          className="rounded-md border border-[var(--line)] bg-white/80 px-2 py-1 text-sm text-[var(--ink)]"
          value={current}
          disabled={pending}
          onChange={(e) => onChange(e.target.value as Role)}
        >
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {roleLabel(role)}
            </option>
          ))}
        </select>
      </label>
      {error ? <p className="text-xs text-rose-700">{error}</p> : null}
    </div>
  );
}
