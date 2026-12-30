import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireIdentity } from "../cursor/identity";
import { GET, POST } from "../src/app/api/entries/route";
import { DELETE } from "../src/app/api/entries/[id]/route";
import { createEntriesApi } from "../src/lib/api";
import { sql } from "../src/lib/db";

type Caller = { kind: "person" | "key"; sub: string; stage: "production" | "preview" };

const apiFor = (caller: Caller) => createEntriesApi(async () => caller);
const alice = apiFor({ kind: "person", sub: "user:1", stage: "production" });
const alicePreview = apiFor({ kind: "person", sub: "user:1", stage: "preview" });
const bob = apiFor({ kind: "person", sub: "user:2", stage: "production" });
const apiKey = apiFor({ kind: "key", sub: "key:1", stage: "production" });
const anonymous = createEntriesApi(() => requireIdentity({ "x-cursor-identity-v2": "bogus" }));

const URL_BASE = "http://localhost/api/entries";
const sameOrigin = { "sec-fetch-site": "same-origin" };
const lunch = { kind: "expense", amountCents: 2550, note: "午饭", date: "2026-03-15" };

const getRequest = (headers: Record<string, string> = {}) => new Request(URL_BASE, { headers });

const postRequest = (body: unknown, headers: Record<string, string> = sameOrigin) =>
  new Request(URL_BASE, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const deleteRequest = (headers: Record<string, string> = sameOrigin) =>
  new Request(`${URL_BASE}/x`, { method: "DELETE", headers });

async function create(api = alice): Promise<string> {
  const response = await api.create(postRequest(lunch));
  expect(response.status).toBe(201);
  return (await response.json()).entry.id;
}

async function list(api = alice) {
  return (await (await api.list(getRequest())).json()).entries;
}

beforeEach(async () => {
  await sql("delete from entries");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("entries api", () => {
  it("creates, lists, and deletes an entry", async () => {
    const created = await alice.create(postRequest(lunch));
    expect(created.status).toBe(201);
    const { entry } = await created.json();
    expect(entry).toEqual({
      id: expect.any(String),
      kind: "expense",
      amountCents: 2550,
      note: "午饭",
      date: "2026-03-15",
    });
    expect(await list()).toEqual([entry]);

    const removed = await alice.remove(deleteRequest(), entry.id);
    expect(removed.status).toBe(204);
    expect(await list()).toEqual([]);
  });

  it("marks every response private and uncacheable", async () => {
    const id = await create();
    const responses = [
      await alice.list(getRequest()),
      await alice.create(postRequest(lunch)),
      await alice.create(postRequest({})),
      await alice.remove(deleteRequest(), id),
      await anonymous.list(getRequest()),
      await apiKey.list(getRequest()),
    ];
    expect(responses.map((response) => response.headers.get("cache-control"))).toEqual(
      Array(6).fill("private, no-store"),
    );
  });

  it.each([
    ["another owner", bob],
    ["the preview stage", alicePreview],
  ])("hides entries from %s", async (_, other) => {
    const id = await create();
    expect(await list(other)).toEqual([]);
    expect((await other.remove(deleteRequest(), id)).status).toBe(404);
    expect(await list()).toHaveLength(1);
  });

  it.each([
    ["anonymous callers", anonymous, 401],
    ["api keys", apiKey, 403],
  ])("refuses %s", async (_, api, status) => {
    const id = await create();
    expect((await api.list(getRequest())).status).toBe(status);
    expect((await api.create(postRequest(lunch))).status).toBe(status);
    expect((await api.remove(deleteRequest(), id)).status).toBe(status);
    expect(await list()).toHaveLength(1);
  });

  it.each(["abc", "1", "' or 1=1 --", "00000000-0000-0000-0000-000000000000"])(
    "returns 404 for id %j",
    async (id) => {
      const response = await alice.remove(deleteRequest(), id);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "not_found" });
    },
  );

  it("returns 409 when the owner is at the entry limit", async () => {
    await sql(
      `insert into entries (owner_sub, stage, kind, amount_cents, entry_date)
       select 'user:1', 'production', 'expense', 100, '2026-01-01' from generate_series(1, 10000)`,
    );
    const response = await alice.create(postRequest(lunch));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "entry_limit_reached" });
  });

  it("hides unexpected errors behind a generic 500", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await sql("alter table entries rename to hidden_entries");
    try {
      const response = await alice.list(getRequest());
      expect(response.status).toBe(500);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.text()).toBe('{"error":"internal_error"}');
    } finally {
      await sql("alter table hidden_entries rename to entries");
    }
  });
});

describe("cross-site protection", () => {
  it.each<Record<string, string>>([
    { "sec-fetch-site": "same-origin" },
    { "sec-fetch-site": "none" },
    { origin: "http://localhost" },
    { origin: "https://preview.example.com", host: "internal:3000" },
  ])("allows writes with %j", async (headers) => {
    const created = await alice.create(postRequest(lunch, headers));
    expect(created.status).toBe(201);
    const { entry } = await created.json();
    expect((await alice.remove(deleteRequest(headers), entry.id)).status).toBe(204);
  });

  it.each<Record<string, string>>([
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-site": "same-site" },
    { "sec-fetch-site": "cross-site", origin: "http://localhost" },
    { "sec-fetch-site": "" },
    {},
    { origin: "null" },
  ])("refuses writes with %j", async (headers) => {
    const id = await create();
    expect((await alice.create(postRequest(lunch, headers))).status).toBe(403);
    expect((await alice.remove(deleteRequest(headers), id)).status).toBe(403);
    expect(await list()).toHaveLength(1);
  });
});

describe("bad input", () => {
  it("requires a JSON content type", async () => {
    const response = await alice.create(postRequest(lunch, { ...sameOrigin, "content-type": "text/plain" }));
    expect(response.status).toBe(415);
    expect(await list()).toEqual([]);
  });

  it("accepts a charset parameter", async () => {
    const headers = { ...sameOrigin, "content-type": "application/json; charset=utf-8" };
    expect((await alice.create(postRequest(lunch, headers))).status).toBe(201);
  });

  it("rejects an oversized body", async () => {
    const response = await alice.create(postRequest({ ...lunch, padding: "x".repeat(5000) }));
    expect(response.status).toBe(413);
    expect(await list()).toEqual([]);
  });

  it.each([
    ["{not json", "invalid_json"],
    ["", "invalid_json"],
    [{ ...lunch, amountCents: -1 }, "invalid_amount"],
    [{ ...lunch, date: "2026-02-30" }, "invalid_date"],
    [{ ...lunch, note: "a\u0000" }, "invalid_note"],
  ])("rejects %j", async (body, error) => {
    const response = await alice.create(postRequest(body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(await list()).toEqual([]);
  });
});

describe("route handlers", () => {
  it("serve the simulated local viewer", async () => {
    const created = await POST(postRequest(lunch));
    expect(created.status).toBe(201);
    const { entry } = await created.json();
    expect(await (await GET(getRequest())).json()).toEqual({ entries: [entry] });
    const removed = await DELETE(deleteRequest(), { params: Promise.resolve({ id: entry.id }) });
    expect(removed.status).toBe(204);
  });

  it("return 401 for an unverifiable identity", async () => {
    const response = await GET(getRequest({ "x-cursor-identity-v2": "bogus" }));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
