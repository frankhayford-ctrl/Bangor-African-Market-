import { applyDemoRoleSwitch } from "@/lib/demo-role";
import { jsonOk, requireProfile } from "../../_helpers";

export async function POST(request: Request) {
  const auth = await requireProfile(request);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
  const result = await applyDemoRoleSwitch(auth.profile, body?.role);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return jsonOk({ ok: true, role: result.role });
}
