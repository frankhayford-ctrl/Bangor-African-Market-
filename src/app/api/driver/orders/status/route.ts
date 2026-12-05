import { updateDriverJobStatus } from "@/lib/driver-actions";
import { requireRole } from "../../../_helpers";

export async function POST(request: Request) {
  const auth = await requireRole(request, ["driver", "admin"]);
  if (auth instanceof Response) return auth;
  return updateDriverJobStatus(
    auth.profile,
    await request.json().catch(() => null),
  );
}
