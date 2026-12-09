"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Role } from "@/lib/types";

export function AddDriverForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function onSubmit(formData: FormData) {
    setError("");
    setOk("");
    const res = await fetch("/api/admin/drivers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: String(formData.get("email") || ""),
        vehicleInfo: String(formData.get("vehicleInfo") || ""),
        active: true,
      }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(data?.error || "Could not add driver");
      return;
    }
    setOk("Driver added");
    startTransition(() => router.refresh());
  }

  return (
    <form action={onSubmit} className="space-y-3">
      <label className="field">
        <span>Driver email</span>
        <input name="email" type="email" required placeholder="driver@email.com" />
      </label>
      <label className="field">
        <span>Vehicle</span>
        <input name="vehicleInfo" placeholder="Blue Honda Civic" />
      </label>
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Adding…" : "Add driver"}
      </button>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {ok ? <p className="text-sm text-emerald-700">{ok}</p> : null}
    </form>
  );
}

export function AssignRoleForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");

  async function onSubmit(formData: FormData) {
    setError("");
    setOk("");
    const res = await fetch("/api/admin/roles", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: String(formData.get("email") || ""),
        role: String(formData.get("role") || "") as Role,
      }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    if (!res.ok) {
      setError(data?.error || "Could not assign role");
      return;
    }
    setOk("Role updated");
    startTransition(() => router.refresh());
  }

  return (
    <form action={onSubmit} className="space-y-3">
      <label className="field">
        <span>User email</span>
        <input name="email" type="email" required />
      </label>
      <label className="field">
        <span>Role</span>
        <select name="role" defaultValue="shopper">
          <option value="shopper">Shopper</option>
          <option value="store_owner">Store owner</option>
          <option value="driver">Driver</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      <button type="submit" disabled={pending} className="btn-secondary">
        {pending ? "Saving…" : "Assign role"}
      </button>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {ok ? <p className="text-sm text-emerald-700">{ok}</p> : null}
    </form>
  );
}

export function TemporaryPasswordForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");

  async function onSubmit(formData: FormData) {
    setError("");
    setPassword("");
    setPending(true);
    try {
      const res = await fetch("/api/admin/password-reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: String(formData.get("email") || "") }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        temporaryPassword?: string;
      } | null;
      if (!res.ok || !data?.temporaryPassword) {
        setError(data?.error || "Could not set a password");
        return;
      }
      setPassword(data.temporaryPassword);
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={onSubmit} className="space-y-3">
      <label className="field">
        <span>Email</span>
        <input name="email" type="email" required placeholder="shopper@email.com" />
      </label>
      <button type="submit" disabled={pending} className="btn-secondary">
        {pending ? "Saving…" : "Set temporary password"}
      </button>
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {password ? (
        <div className="rounded-xl bg-[var(--wash)] px-3 py-3 text-sm">
          <p className="text-[var(--muted)]">
            Shown once. Share it directly — it is not emailed. This also signs
            that person out of email sessions.
          </p>
          <p className="mt-2 break-all font-mono text-base text-[var(--ink)]">{password}</p>
        </div>
      ) : null}
    </form>
  );
}

export function DriverActiveToggle({
  profileId,
  active,
}: {
  profileId: string;
  active: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  async function toggle() {
    await fetch("/api/admin/drivers", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profileId, active: !active }),
    });
    startTransition(() => router.refresh());
  }

  return (
    <button
      type="button"
      disabled={pending}
      onClick={toggle}
      className="btn-secondary !px-3 !py-2 text-xs"
    >
      {active ? "Deactivate" : "Activate"}
    </button>
  );
}
