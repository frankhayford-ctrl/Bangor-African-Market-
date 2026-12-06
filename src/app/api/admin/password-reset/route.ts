import { adminSetTemporaryPassword } from "@/lib/app-auth";
import { sameOrigin } from "@/lib/auth-http";
import { jsonOk, requireRole } from "../../_helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "That request could not be verified." }, { status: 403 });
  }
  const auth = await requireRole(request, ["admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as { email?: string } | null;
  const result = await adminSetTemporaryPassword(String(body?.email ?? ""));
  if (!result.ok) {
    const status = result.code === "missing" ? 404 : 400;
    const error =
      result.code === "missing"
        ? "No account with that email has signed in yet."
        : "Enter a valid email address.";
    return Response.json({ error }, { status });
  }
  return jsonOk({ temporaryPassword: result.temporaryPassword });
}
