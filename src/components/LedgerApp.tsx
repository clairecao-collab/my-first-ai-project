"use client";

import { useEffect, useState } from "react";
import { formatCents, summarize, type Entry, type NewEntry } from "../lib/ledger";
import { EntryForm } from "./EntryForm";
import { EntryList } from "./EntryList";

type LedgerState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "signedOut" }
  | { status: "forbidden" }
  | { status: "ready"; entries: Entry[] };

export function LedgerApp() {
  const [state, setState] = useState<LedgerState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    loadEntries().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  function retry() {
    setState({ status: "loading" });
    setAttempt((count) => count + 1);
  }

  function updateEntries(update: (entries: Entry[]) => Entry[]) {
    setState((current) => (current.status === "ready" ? { status: "ready", entries: update(current.entries) } : current));
  }

  async function addEntry(draft: NewEntry): Promise<string | null> {
    try {
      const response = await fetch("/api/entries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (response.status === 409) return "记录数量已达上限，请先删除一些旧记录。";
      if (response.status === 401) return "登录状态已失效，请刷新页面后重试。";
      if (!response.ok) return "保存失败，请稍后重试。";
      const { entry }: { entry: Entry } = await response.json();
      updateEntries((entries) => insertNewestFirst(entries, entry));
      return null;
    } catch {
      return "网络连接失败，请检查网络后重试。";
    }
  }

  async function removeEntry(id: string): Promise<boolean> {
    try {
      const response = await fetch(`/api/entries/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) return false;
      updateEntries((entries) => entries.filter((entry) => entry.id !== id));
      return true;
    } catch {
      return false;
    }
  }

  switch (state.status) {
    case "loading":
      return (
        <div className="loading" role="status">
          <div className="skeleton skeleton-summary" aria-hidden="true" />
          <p>正在加载账本…</p>
        </div>
      );
    case "error":
      return (
        <section className="notice" role="alert">
          <h2>账本加载失败</h2>
          <p>暂时无法读取你的记录，请稍后重试。</p>
          <button type="button" className="button-primary" onClick={retry}>
            重试
          </button>
        </section>
      );
    case "signedOut":
      return (
        <section className="notice">
          <h2>无法确认你的身份</h2>
          <p>账本只对登录后的本人开放。请将此应用发布为私有（private）应用，然后通过发布后的链接访问。</p>
        </section>
      );
    case "forbidden":
      return (
        <section className="notice">
          <h2>无权访问账本</h2>
          <p>账本仅限个人用户使用，请以个人身份登录后访问。</p>
        </section>
      );
    case "ready":
      return (
        <>
          <Summary entries={state.entries} />
          <div className="columns">
            <EntryForm onSave={addEntry} />
            <EntryList entries={state.entries} onDelete={removeEntry} />
          </div>
        </>
      );
  }
}

function Summary({ entries }: { entries: Entry[] }) {
  const { incomeCents, expenseCents, balanceCents } = summarize(entries);
  return (
    <section className="summary" aria-label="账目汇总">
      <dl>
        <div className="summary-item">
          <dt>总收入</dt>
          <dd>{formatCents(incomeCents)}</dd>
        </div>
        <div className="summary-item">
          <dt>总支出</dt>
          <dd>{formatCents(expenseCents)}</dd>
        </div>
        <div className={balanceCents < 0 ? "summary-item summary-balance negative" : "summary-item summary-balance"}>
          <dt>余额</dt>
          <dd>{formatCents(balanceCents)}</dd>
        </div>
      </dl>
    </section>
  );
}

async function loadEntries(): Promise<LedgerState> {
  try {
    const response = await fetch("/api/entries", { cache: "no-store" });
    if (response.status === 401) return { status: "signedOut" };
    if (response.status === 403) return { status: "forbidden" };
    if (!response.ok) return { status: "error" };
    const { entries }: { entries: Entry[] } = await response.json();
    return { status: "ready", entries };
  } catch {
    return { status: "error" };
  }
}

function insertNewestFirst(entries: Entry[], entry: Entry): Entry[] {
  const index = entries.findIndex((existing) => existing.date <= entry.date);
  return index === -1 ? [...entries, entry] : entries.toSpliced(index, 0, entry);
}
