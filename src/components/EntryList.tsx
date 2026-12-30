import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ENTRY_KINDS, formatCents, type Entry } from "../lib/ledger";

type DeleteHandler = (id: string) => Promise<boolean>;
type RowState = "idle" | "confirming" | "deleting" | "failed";

export function EntryList({ entries, onDelete }: { entries: Entry[]; onDelete: DeleteHandler }) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  async function handleDelete(id: string) {
    const deleted = await onDelete(id);
    if (deleted) titleRef.current?.focus({ preventScroll: true });
    return deleted;
  }

  return (
    <section className="panel list-panel" aria-labelledby="list-title">
      <div className="panel-head">
        <h2 id="list-title" ref={titleRef} tabIndex={-1}>
          收支明细
        </h2>
        {entries.length > 0 && <span className="hint">共 {entries.length} 笔</span>}
      </div>
      {entries.length === 0 ? (
        <div className="empty">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect x="14" y="8" width="36" height="48" rx="5" />
            <path d="M22 8v48M29 21h14M29 30h14M29 39h9" />
          </svg>
          <p className="empty-title">还没有记录</p>
          <p>填写金额，点“记一笔”开始记账。</p>
        </div>
      ) : (
        <ul className="entries">
          {entries.map((entry) => (
            <EntryRow key={entry.id} entry={entry} onDelete={handleDelete} />
          ))}
        </ul>
      )}
    </section>
  );
}

function EntryRow({ entry, onDelete }: { entry: Entry; onDelete: DeleteHandler }) {
  const [state, setState] = useState<RowState>("idle");
  const deleteRef = useRef<HTMLButtonElement>(null);
  const { label, sign } = ENTRY_KINDS[entry.kind];
  const detailId = `entry-${entry.id}`;

  function cancel() {
    flushSync(() => setState("idle"));
    deleteRef.current?.focus();
  }

  async function confirmDelete() {
    setState("deleting");
    if (!(await onDelete(entry.id))) setState("failed");
  }

  return (
    <li className={`entry ${entry.kind}`}>
      <div className="entry-main" id={detailId}>
        <span className="entry-kind">{label}</span>
        <div className="entry-text">
          <p className={entry.note ? "entry-note" : "entry-note muted"}>{entry.note || "无备注"}</p>
          <time className="entry-date" dateTime={entry.date}>
            {entry.date}
          </time>
        </div>
        <span className="entry-amount">
          {sign > 0 ? "+" : "-"}
          {formatCents(entry.amountCents)}
        </span>
      </div>

      {state === "idle" ? (
        <button
          ref={deleteRef}
          type="button"
          className="button-quiet entry-delete"
          aria-describedby={detailId}
          onClick={() => setState("confirming")}
        >
          删除
        </button>
      ) : (
        <div
          className="confirm"
          role="group"
          aria-label="确认删除"
          onKeyDown={(event) => {
            if (event.key === "Escape" && state !== "deleting") cancel();
          }}
        >
          {state === "failed" ? (
            <p className="confirm-error" role="alert">
              删除失败，请重试。
            </p>
          ) : (
            <p>确定删除这笔记录吗？</p>
          )}
          <div className="confirm-actions">
            <button
              autoFocus
              type="button"
              className="button-quiet"
              disabled={state === "deleting"}
              onClick={cancel}
            >
              取消
            </button>
            <button type="button" className="button-danger" disabled={state === "deleting"} onClick={confirmDelete}>
              确认删除
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
