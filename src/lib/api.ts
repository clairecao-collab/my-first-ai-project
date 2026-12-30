import type { VerifiedIdentity } from "../../cursor/identity";
import { parseNewEntry, type EntryError } from "./ledger";
import { addEntry, deleteEntry, listEntries, type Owner } from "./store";

type Caller = Pick<VerifiedIdentity, "kind" | "sub" | "stage">;
type IdentityLookup = (request: Request) => Promise<Caller | Response>;

type ApiError =
  | EntryError
  | "forbidden"
  | "cross_site_request"
  | "unsupported_media_type"
  | "body_too_large"
  | "invalid_json"
  | "entry_limit_reached"
  | "not_found"
  | "internal_error";

const MAX_BODY_BYTES = 4096;

export function createEntriesApi(lookupIdentity: IdentityLookup) {
  async function handle(
    request: Request,
    access: "read" | "write",
    run: (owner: Owner) => Promise<Response>,
  ): Promise<Response> {
    let response: Response;
    try {
      const caller = await lookupIdentity(request);
      if (caller instanceof Response) response = caller;
      else if (caller.kind !== "person") response = fail(403, "forbidden");
      else if (access === "write" && !isSameOrigin(request.headers)) response = fail(403, "cross_site_request");
      else response = await run({ sub: caller.sub, stage: caller.stage });
    } catch (error) {
      console.error("entries api failed", error);
      response = fail(500, "internal_error");
    }
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, { status: response.status, headers });
  }

  return {
    list: (request: Request) =>
      handle(request, "read", async (owner) => Response.json({ entries: await listEntries(owner) })),

    create: (request: Request) =>
      handle(request, "write", async (owner) => {
        const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
        if (mediaType !== "application/json") return fail(415, "unsupported_media_type");

        const text = await readBoundedBody(request);
        if (text === null) return fail(413, "body_too_large");

        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          return fail(400, "invalid_json");
        }

        const parsed = parseNewEntry(body);
        if (!parsed.ok) return fail(400, parsed.error);

        const entry = await addEntry(owner, parsed.value);
        if (!entry) return fail(409, "entry_limit_reached");
        return Response.json({ entry }, { status: 201 });
      }),

    remove: (request: Request, id: string) =>
      handle(request, "write", async (owner) =>
        (await deleteEntry(owner, id)) ? new Response(null, { status: 204 }) : fail(404, "not_found"),
      ),
  };
}

function fail(status: number, error: ApiError): Response {
  return Response.json({ error }, { status });
}

function isSameOrigin(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin" || site === "none";
  const origin = headers.get("origin");
  return origin !== null && origin !== "" && origin !== "null";
}

async function readBoundedBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}
