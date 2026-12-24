// Adapted from OpenWorker O01, andrewyng/openworker
// 5cc16c23c8dd9f196f26d341b825fac956fc9e7a
// surfaces/gui/src/components/Composer.tsx, Git blob 9240b770551bd3fdebe362fdcf30a166654dacbd.
// MIT, Copyright (c) 2024 Andrew Ng.
// The textarea, controlled text and Enter-to-send behavior are retained.
// Direct API, model, attachment, dictation, project and i18next calls are removed.
// Requests go only through the narrow preload port to the candidate owner.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { clearDraft, loadDraft, saveDraft } from "./composerDraft.ts";

type Language = "ar" | "en";
type Report = { effect: string; currency: string; total: number; net: number[] } | null;
type ViewState = {
  language: Language;
  scope: string;
  command: string;
  state: string;
  decisions: number;
  receipts: number;
  submitted: boolean;
  lastResult: string | null;
  report: Report;
  reportVerified: boolean;
  artifacts: number;
  candidate: "A" | "B";
};

type Port = {
  state: () => Promise<ViewState>;
  submit: (text: string) => Promise<ViewState>;
  approve: (text: string) => Promise<ViewState>;
  cancel: () => Promise<ViewState>;
  run: () => Promise<ViewState>;
  input: (event: { kind: string; at: number }) => Promise<void>;
  onChange: (listener: (state: ViewState) => void) => void;
};

declare global {
  interface Window {
    zebotView: Port;
  }
}

const copy = {
  en: {
    title: "Ze · W02 comparison view",
    input: "Request",
    placeholder: "Calculate the net after discount and save the report here.",
    submit: "Submit request",
    approve: "Approve decision",
    cancel: "Cancel",
    run: "Run approved task",
    state: "Current state",
    decision: "Decisions",
    report: "Verified report",
    none: "No verified report yet",
    result: "Last response",
    language: "العربية",
    candidate: "Candidate",
    states: {
      empty: "No decision",
      pending: "Waiting to run",
      running: "Running",
      verified: "Verified",
      held: "Held for reconciliation",
      rejected: "Verification failed",
      cancelled: "Cancelled",
      revoked: "Revoked",
      expired: "Expired",
      conflict: "Refused: input conflict",
    } as Record<string, string>,
  },
  ar: {
    title: "Ze · واجهة مقارنة W02",
    input: "الطلب",
    placeholder: "احسب الصافي بعد الخصم واحفظ التقرير هنا.",
    submit: "إرسال الطلب",
    approve: "اعتماد القرار",
    cancel: "إلغاء",
    run: "تنفيذ المهمة المعتمدة",
    state: "الحالة الحالية",
    decision: "القرارات",
    report: "التقرير المتحقق منه",
    none: "لا يوجد تقرير متحقق منه بعد",
    result: "آخر استجابة",
    language: "English",
    candidate: "المرشح",
    states: {
      empty: "لا يوجد قرار",
      pending: "بانتظار التنفيذ",
      running: "قيد التنفيذ",
      verified: "تم التحقق",
      held: "معلّق للمطابقة",
      rejected: "فشل التحقق",
      cancelled: "ملغى",
      revoked: "مسحوب",
      expired: "منتهي",
      conflict: "مرفوض: تعارض في المدخل",
    } as Record<string, string>,
  },
};

function money(minor: number, language: Language) {
  const value = (minor / 100).toFixed(2);
  return language === "ar" ? `${value} ر.س` : `SAR ${value}`;
}

function View() {
  const [view, setView] = useState<ViewState | null>(null);
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const loaded = useRef(false);

  useEffect(() => {
    let active = true;
    window.zebotView.state().then((state) => {
      if (!active) return;
      const draft = loadDraft(state.scope);
      setText(draft?.text ?? state.command);
      loaded.current = true;
      setView(state);
    });
    window.zebotView.onChange((state) => setView(state));
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (loaded.current && view) saveDraft(view.scope, { text });
  }, [text, view?.scope]);

  useEffect(() => {
    if (!view) return;
    document.documentElement.lang = view.language;
    document.documentElement.dir = view.language === "ar" ? "rtl" : "ltr";
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const area = textareaRef.current;
        if (!area) return;
        area.focus({ preventScroll: true });
        void window.zebotView.input({ kind: "painted", at: performance.now() });
      }),
    );
  }, [view !== null]);

  if (!view) return <main aria-busy="true" />;
  const t = copy[view.language];

  const send = async (action: "submit" | "approve") => {
    const next = await window.zebotView[action](text);
    setView(next);
    if (next.lastResult === "accepted" || next.lastResult === "duplicate" || next.lastResult === "submitted") {
      clearDraft(view.scope);
    }
  };

  // Enter confirms the active IME candidate before it means "send".
  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send("submit");
    }
  };

  const act = async (action: "cancel" | "run") => setView(await window.zebotView[action]());
  const pending = view.state === "pending";

  return (
    <main className="view">
      <header>
        <h1>{t.title}</h1>
        <span data-testid="candidate">
          {t.candidate} {view.candidate}
        </span>
        <button
          type="button"
          data-testid="language"
          onClick={() => {
            const next: Language = view.language === "ar" ? "en" : "ar";
            location.search = `?lang=${next}`;
          }}
        >
          {t.language}
        </button>
      </header>

      <section aria-label={t.input}>
        <label htmlFor="request">{t.input}</label>
        <textarea
          id="request"
          data-testid="request"
          aria-label={t.input}
          ref={textareaRef}
          className="w-full block px-3.5 pt-3.5 pb-1.5 text-body"
          placeholder={t.placeholder}
          value={text}
          dir="auto"
          onChange={(e) => {
            setText(e.target.value);
            void window.zebotView.input({ kind: "keystroke", at: performance.now() });
          }}
          onKeyDown={onKey}
          rows={3}
        />
        <div className="actions">
          <button type="button" data-testid="submit" onClick={() => void send("submit")} disabled={!text.trim()}>
            {t.submit}
          </button>
          <button
            type="button"
            data-testid="approve"
            onClick={() => void send("approve")}
            disabled={!view.submitted || view.decisions > 0}
          >
            {t.approve}
          </button>
          <button type="button" data-testid="run" onClick={() => void act("run")} disabled={!pending}>
            {t.run}
          </button>
          <button type="button" data-testid="cancel" onClick={() => void act("cancel")} disabled={!pending}>
            {t.cancel}
          </button>
        </div>
      </section>

      <section aria-live="polite" className="status">
        <p>
          {t.state}: <strong data-testid="state" data-state={view.state}>{t.states[view.state] ?? view.state}</strong>
        </p>
        <p>
          {t.decision}: <strong data-testid="decisions">{view.decisions}</strong>
        </p>
        <p>
          {t.result}: <strong data-testid="result">{view.lastResult ?? "—"}</strong>
        </p>
      </section>

      <section aria-label={t.report}>
        <h2>{t.report}</h2>
        {view.report && view.reportVerified ? (
          <output data-testid="report" data-total={view.report.total}>
            {money(view.report.total, view.language)}
          </output>
        ) : (
          <p data-testid="report-empty">{t.none}</p>
        )}
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<View />);
