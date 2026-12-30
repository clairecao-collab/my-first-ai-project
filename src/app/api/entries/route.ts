import { requireIdentity } from "../../../../cursor/identity";
import { createEntriesApi } from "../../../lib/api";

export const dynamic = "force-dynamic";

const api = createEntriesApi(requireIdentity);

export function GET(request: Request) {
  return api.list(request);
}

export function POST(request: Request) {
  return api.create(request);
}
