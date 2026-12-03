import { isSampleDataMode, sql } from "@/lib/db";
import type { Role } from "@/lib/types";
import { jsonOk, requireProfile } from "../../_helpers";

const ROLES: Role[] = ["shopper", "store_owner", "driver", "admin"];

export async function POST(request: Request) {
  if (!isSampleDataMode()) {
    return Response.json(
      { error: "Demo role switching is only available with sample data" },
      { status: 403 },
    );
  }
  const auth = await requireProfile(request);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as { role?: Role } | null;
  if (!body?.role || !ROLES.includes(body.role)) {
    return Response.json({ error: "Invalid role" }, { status: 400 });
  }

  await sql("update profiles set role = $2 where id = $1", [
    auth.profile.id,
    body.role,
  ]);

  if (body.role === "driver") {
    await sql(
      `insert into drivers (profile_id, active, vehicle_info)
       values ($1, true, 'Demo vehicle')
       on conflict (profile_id) do update set active = true`,
      [auth.profile.id],
    );
  }

  return jsonOk({ ok: true, role: body.role });
}
