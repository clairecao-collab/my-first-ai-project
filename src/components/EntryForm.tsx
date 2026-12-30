import { useRef, useState, type FormEvent } from "react";
import {
  ENTRY_KINDS,
  MAX_NOTE_LENGTH,
  parseAmount,
  parseNewEntry,
  type EntryError,
  type EntryKind,
  type NewEntry,
} from "../lib/ledger";

type Field = "amount" | "date" | "note";
type Feedback = { type: "idle" } | { type: "saved" } | { type: "error"; message: string; field?: Field };

const KIND_ORDER: EntryKind[] = ["expense", "income"];

const ERRORS: Record<EntryError, { message: string; field?: Field }> = {
  invalid_entry: { message: "记录内容有误，请检查后重试。" },
  invalid_kind: { message: "请选择支出或收入。" },
  invalid_amount: { message: "请输入大于 0 的金额，最多两位小数，且不超过 999,999,999.99。", field: "amount" },
  invalid_date: { message: "请选择有效的日期。", field: "date" },
  invalid_note: { message: "备注包含无法保存的字符。", field: "note" },
  note_too_long: { message: `备注不能超过 ${MAX_NOTE_LENGTH} 个字。`, field: "note" },
};

export function EntryForm({ onSave }: { onSave: (entry: NewEntry) => Promise<string | null> }) {
  const [kind, setKind] = useState<EntryKind>("expense");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(localToday);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>({ type: "idle" });
  const formRef = useRef<HTMLFormElement>(null);

  const invalidField = feedback.type === "error" ? feedback.field : undefined;

  function focusField(field: Field) {
    formRef.current?.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
  }

  function edit(setter: (value: string) => void, value: string) {
    setter(value);
    if (feedback.type !== "idle") setFeedback({ type: "idle" });
  }

  function fieldProps(field: Field) {
    return {
      id: field,
      name: field,
      readOnly: saving,
      "aria-invalid": invalidField === field,
      "aria-describedby": invalidField === field ? "form-error" : undefined,
    };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const parsed = parseNewEntry({ kind, amountCents: parseAmount(amount), date, note });
    if (!parsed.ok) {
      const { message, field } = ERRORS[parsed.error];
      setFeedback({ type: "error", message, field });
      if (field) focusField(field);
      return;
    }

    setSaving(true);
    setFeedback({ type: "idle" });
    const failure = await onSave(parsed.value);
    setSaving(false);
    if (failure) {
      setFeedback({ type: "error", message: failure });
      return;
    }
    setAmount("");
    setNote("");
    setFeedback({ type: "saved" });
    focusField("amount");
  }

  return (
    <section className="panel form-panel" aria-labelledby="form-title">
      <h2 id="form-title">新增记录</h2>
      <form ref={formRef} onSubmit={submit} noValidate aria-busy={saving}>
        <fieldset className="kind-toggle">
          <legend className="visually-hidden">类型</legend>
          {KIND_ORDER.map((option) => (
            <label key={option} className={`kind-option ${option}`}>
              <input
                type="radio"
                name="kind"
                value={option}
                checked={kind === option}
                onChange={() => {
                  setKind(option);
                  setFeedback({ type: "idle" });
                }}
              />
              <span>{ENTRY_KINDS[option].label}</span>
            </label>
          ))}
        </fieldset>

        <div className="field">
          <label htmlFor="amount">金额</label>
          <div className="amount-input">
            <span aria-hidden="true">¥</span>
            <input
              {...fieldProps("amount")}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(event) => edit(setAmount, event.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="date">日期</label>
          <input
            {...fieldProps("date")}
            type="date"
            max="9999-12-31"
            value={date}
            onChange={(event) => edit(setDate, event.target.value)}
          />
        </div>

        <div className="field">
          <div className="field-head">
            <label htmlFor="note">备注</label>
            <span className="hint">选填</span>
          </div>
          <input
            {...fieldProps("note")}
            type="text"
            autoComplete="off"
            placeholder={kind === "expense" ? "例如：午饭" : "例如：工资"}
            value={note}
            onChange={(event) => edit(setNote, event.target.value)}
          />
        </div>

        {feedback.type === "error" && (
          <p id="form-error" className="form-error" role="alert">
            {feedback.message}
          </p>
        )}

        <button type="submit" className="button-primary submit" disabled={saving}>
          记一笔
        </button>
        <p className="form-status" role="status">
          {saving ? "正在保存…" : feedback.type === "saved" ? "已保存" : ""}
        </p>
      </form>
    </section>
  );
}

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
