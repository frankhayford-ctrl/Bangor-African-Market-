import { sql } from "@/lib/db";
import type { Role } from "@/lib/types";
import { jsonOk, requireRole } from "../../_helpers";

const ROLES: Role[] = ["shopper", "store_owner", "driver", "admin"];

export async function POST(request: Request) {
  const auth = await requireRole(request, ["admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    email?: string;
    role?: Role;
  } | null;
  const email = (body?.email || "").trim().toLowerCase();
  const role = body?.role;
  if (!email || !role || !ROLES.includes(role)) {
    return Response.json({ error: "Email and role are required" }, { status: 400 });
  }

  const profiles = await sql<{ id: string }>(
    "select id from profiles where lower(email) = $1",
    [email],
  );
  if (!profiles[0]) {
    return Response.json(
      { error: "User has not signed in yet. Ask them to open the app first." },
      { status: 404 },
    );
  }

  await sql("update profiles set role = $2 where id = $1", [profiles[0].id, role]);
  if (role === "driver") {
    await sql(
      `insert into drivers (profile_id, active, vehicle_info)
       values ($1, true, '')
       on conflict (profile_id) do update set active = true`,
      [profiles[0].id],
    );
  }

  return jsonOk({ ok: true });
}
