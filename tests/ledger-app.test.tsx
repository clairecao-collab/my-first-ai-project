import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LedgerApp } from "../src/components/LedgerApp";
import { createEntriesApi } from "../src/lib/api";
import { sql } from "../src/lib/db";

const api = createEntriesApi(async () => ({ kind: "person", sub: "user:1", stage: "production" }));

async function serverFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("sec-fetch-site", "same-origin");
  const request = new Request(new URL(path, "http://localhost"), { ...init, headers });
  if (request.method === "POST") return api.create(request);
  if (request.method === "DELETE") return api.remove(request, path.split("/").pop() ?? "");
  return api.list(request);
}

const fetchMock = vi.fn(serverFetch);

beforeEach(async () => {
  await sql("delete from entries");
  fetchMock.mockReset();
  fetchMock.mockImplementation(serverFetch);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function openLedger() {
  const view = render(<LedgerApp />);
  await screen.findByRole("button", { name: "记一笔" });
  return { ...view, user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;

function field(label: string) {
  return screen.getByLabelText<HTMLInputElement>(label);
}

function total(label: string) {
  return screen.getByText(label).nextElementSibling?.textContent;
}

function totals() {
  return { 总收入: total("总收入"), 总支出: total("总支出"), 余额: total("余额") };
}

async function addEntry(user: User, kind: "收入" | "支出", amount: string, note = "", date?: string) {
  await user.click(screen.getByRole("radio", { name: kind }));
  await user.type(field("金额"), amount);
  if (date) fireEvent.change(field("日期"), { target: { value: date } });
  if (note) await user.type(field("备注"), note);
  await user.click(screen.getByRole("button", { name: "记一笔" }));
  await screen.findByText("已保存");
}

describe("LedgerApp", () => {
  it("shows loading, then an empty ledger", async () => {
    render(<LedgerApp />);
    expect(screen.getByRole("status").textContent).toBe("正在加载账本…");
    expect(await screen.findByText("还没有记录")).toBeTruthy();
    expect(totals()).toEqual({ 总收入: "¥0.00", 总支出: "¥0.00", 余额: "¥0.00" });
    expect(screen.getByRole<HTMLInputElement>("radio", { name: "支出" }).checked).toBe(true);
  });

  it("defaults the date to the local day", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-16T03:00:00Z") });
    await openLedger();
    expect(field("日期").value).toBe("2026-03-15");
  });

  it("records income and expense and updates the totals", async () => {
    const { user } = await openLedger();

    await addEntry(user, "收入", "5000", "工资");
    expect(totals()).toEqual({ 总收入: "¥5,000.00", 总支出: "¥0.00", 余额: "¥5,000.00" });
    expect(field("金额").value).toBe("");
    expect(field("备注").value).toBe("");

    await addEntry(user, "支出", "1234.5", "房租");
    expect(totals()).toEqual({ 总收入: "¥5,000.00", 总支出: "¥1,234.50", 余额: "¥3,765.50" });

    await addEntry(user, "支出", "4000");
    expect(totals()).toEqual({ 总收入: "¥5,000.00", 总支出: "¥5,234.50", 余额: "-¥234.50" });
  });

  it("lists the newest date first", async () => {
    const { user } = await openLedger();
    await addEntry(user, "支出", "10", "中间", "2026-03-10");
    await addEntry(user, "支出", "10", "最早", "2026-03-01");
    await addEntry(user, "支出", "10", "最新", "2026-03-20");
    await addEntry(user, "支出", "10", "同日后记", "2026-03-10");
    const notes = screen.getAllByRole("listitem").map((row) => row.querySelector("p")?.textContent);
    expect(notes).toEqual(["最新", "同日后记", "中间", "最早"]);
  });

  it("explains invalid input and saves nothing", async () => {
    const { user } = await openLedger();
    await user.type(field("金额"), "12.345");
    await user.click(screen.getByRole("button", { name: "记一笔" }));
    expect(screen.getByRole("alert").textContent).toBe(
      "请输入大于 0 的金额，最多两位小数，且不超过 999,999,999.99。",
    );
    expect(document.activeElement).toBe(field("金额"));

    await user.clear(field("金额"));
    await user.type(field("金额"), "12");
    fireEvent.change(field("备注"), { target: { value: "长".repeat(101) } });
    await user.click(screen.getByRole("button", { name: "记一笔" }));
    expect(screen.getByRole("alert").textContent).toBe("备注不能超过 100 个字。");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("disables submit while saving and keeps input when saving fails", async () => {
    const { user } = await openLedger();
    let finish: (response: Response) => void = () => {};
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));

    await user.type(field("金额"), "30");
    await user.type(field("备注"), "打车");
    const submit = screen.getByRole<HTMLButtonElement>("button", { name: "记一笔" });
    await user.click(submit);
    expect(submit.disabled).toBe(true);

    finish(Response.json({ error: "internal_error" }, { status: 500 }));
    expect((await screen.findByRole("alert")).textContent).toBe("保存失败，请稍后重试。");
    expect(submit.disabled).toBe(false);
    expect(field("金额").value).toBe("30");
    expect(field("备注").value).toBe("打车");
  });

  it("deletes an entry only after inline confirmation", async () => {
    const { user } = await openLedger();
    await addEntry(user, "收入", "100", "红包");
    await addEntry(user, "支出", "40", "电影");
    const row = within(screen.getByText("电影").closest("li")!);

    await user.click(row.getByRole("button", { name: "删除" }));
    await user.click(row.getByRole("button", { name: "取消" }));
    expect(document.activeElement).toBe(row.getByRole("button", { name: "删除" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    await user.click(row.getByRole("button", { name: "删除" }));
    await user.click(row.getByRole("button", { name: "确认删除" }));
    await waitFor(() => expect(screen.queryByText("电影")).toBeNull());
    expect(totals()).toEqual({ 总收入: "¥100.00", 总支出: "¥0.00", 余额: "¥100.00" });
  });

  it("keeps the entry when deleting fails", async () => {
    const { user } = await openLedger();
    await addEntry(user, "支出", "40", "电影");
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await user.click(screen.getByRole("button", { name: "删除" }));
    await user.click(screen.getByRole("button", { name: "确认删除" }));
    expect((await screen.findByRole("alert")).textContent).toBe("删除失败，请重试。");
    expect(total("总支出")).toBe("¥40.00");
  });

  it("shows saved entries after a remount", async () => {
    const first = await openLedger();
    await addEntry(first.user, "收入", "88.8", "兼职");
    first.unmount();

    await openLedger();
    expect(screen.getByText("兼职")).toBeTruthy();
    expect(totals()).toEqual({ 总收入: "¥88.80", 总支出: "¥0.00", 余额: "¥88.80" });
  });

  it("recovers from a load error with retry", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "internal_error" }, { status: 500 }));
    render(<LedgerApp />);
    expect((await screen.findByRole("alert")).textContent).toContain("账本加载失败");
    await userEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByText("还没有记录")).toBeTruthy();
  });

  it("explains that the app must be private when signed out", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "unauthorized" }, { status: 401 }));
    render(<LedgerApp />);
    expect(await screen.findByText("无法确认你的身份")).toBeTruthy();
    expect(screen.getByText(/发布为私有/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "记一笔" })).toBeNull();
  });
});
