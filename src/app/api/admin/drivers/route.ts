import { sql } from "@/lib/db";
import { jsonOk, requireRole } from "../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    email?: string;
    active?: boolean;
    vehicleInfo?: string;
    remove?: boolean;
  } | null;

  const email = (body?.email || "").trim().toLowerCase();
  if (!email) {
    return Response.json({ error: "Email is required" }, { status: 400 });
  }

  const profiles = await sql<{ id: string; role: string }>(
    "select id, role from profiles where lower(email) = $1",
    [email],
  );
  if (!profiles[0]) {
    return Response.json(
      {
        error:
          "No signed-in user with that email yet. Ask them to open the app once, then add them.",
      },
      { status: 404 },
    );
  }

  const profileId = profiles[0].id;

  if (body?.remove) {
    await sql("delete from drivers where profile_id = $1", [profileId]);
    if (profiles[0].role === "driver") {
      await sql("update profiles set role = 'shopper' where id = $1", [profileId]);
    }
    return jsonOk({ ok: true });
  }

  await sql("update profiles set role = 'driver' where id = $1", [profileId]);
  await sql(
    `insert into drivers (profile_id, active, vehicle_info)
     values ($1, $2, $3)
     on conflict (profile_id) do update
       set active = excluded.active,
           vehicle_info = excluded.vehicle_info`,
    [profileId, body?.active !== false, (body?.vehicleInfo || "").trim()],
  );

  return jsonOk({ ok: true });
}

export async function PATCH(request: Request) {
  const auth = await requireRole(request, ["admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    profileId?: string;
    active?: boolean;
  } | null;
  if (!body?.profileId) {
    return Response.json({ error: "Missing driver" }, { status: 400 });
  }

  await sql("update drivers set active = $2 where profile_id = $1", [
    body.profileId,
    body.active === true,
  ]);
  return jsonOk({ ok: true });
}
