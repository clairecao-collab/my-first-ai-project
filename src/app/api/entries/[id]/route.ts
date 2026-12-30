import { requireIdentity } from "../../../../../cursor/identity";
import { createEntriesApi } from "../../../../lib/api";

export const dynamic = "force-dynamic";

const api = createEntriesApi(requireIdentity);

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api.remove(request, id);
}
