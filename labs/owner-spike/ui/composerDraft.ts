// Adapted from OpenWorker O10, andrewyng/openworker
// 5cc16c23c8dd9f196f26d341b825fac956fc9e7a
// surfaces/gui/src/components/composerDraft.ts
// Git blob e91e831a256a4704431a3c766ab1092b09a6ad70. MIT, Copyright (c) 2024 Andrew Ng.
// Changes for the disposable W02 view: the storage key is scoped to the ZeBot
// profile and language, and attachment and skill fields are omitted because this
// view has neither. Draft persistence remains best effort.

const DRAFT_KEY_PREFIX = "zebot:w02-composer-draft:v1:";

export interface ComposerDraft {
  text: string;
}

export function draftKey(scope: string): string {
  return DRAFT_KEY_PREFIX + scope;
}

/** Best-effort read of the saved draft for a scope; undefined when none. */
export function loadDraft(scope: string | undefined): ComposerDraft | undefined {
  if (!scope) return undefined;
  try {
    const raw = localStorage.getItem(draftKey(scope));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as ComposerDraft;
    if (typeof parsed !== "object" || parsed === null || typeof parsed.text !== "string") {
      return undefined;
    }
    return { text: parsed.text };
  } catch {
    return undefined;
  }
}

/** Save the draft for a scope. An empty draft is pruned rather than stored. */
export function saveDraft(scope: string, draft: ComposerDraft): void {
  try {
    if (!draft.text.trim()) {
      localStorage.removeItem(draftKey(scope));
      return;
    }
    localStorage.setItem(draftKey(scope), JSON.stringify({ text: draft.text }));
  } catch {
    /* localStorage may be unavailable; draft persistence is best effort. */
  }
}

/** Drop the saved draft for a scope (called after a successful send). */
export function clearDraft(scope: string): void {
  try {
    localStorage.removeItem(draftKey(scope));
  } catch {
    /* best effort */
  }
}
