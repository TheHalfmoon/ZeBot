// Recorder.ts adaptation. See third_party/freecomputeruse/PROVENANCE.md.
// Input is a trusted adapter's catalog of opaque handles, never raw DOM labels.
type Kind = "click" | "fill" | "select" | "upload" | "submit";
type Event = Readonly<{ at: number; target: string; kind: Kind }>;
const allowed = new Set(["click", "fill", "select", "upload", "submit"]);
export function teachDraft(events: readonly Event[]) {
  if (!events.length || events.length > 200) throw Error("Expected 1–200 events");
  const steps: Event[] = [];
  for (const { at, kind, target } of events) {
    const previous = steps.at(-1);
    if (!Number.isSafeInteger(at) || at < (previous?.at ?? 0) ||
        !allowed.has(kind) || typeof target !== "string" || !/^control-[1-9][0-9]{0,4}$/.test(target)) {
      throw Error("Invalid teaching event");
    }
    // Keep only the final edit to an adjacent field. Do not merge across clicks.
    if (previous?.kind === "fill" && kind === "fill" && previous.target === target) steps.pop();
    steps.push({ at, kind, target });
    if (kind === "submit") break;
  }
  const parameters: { name: string; kind: "file" | "input" }[] = [];
  const actions = steps.map((step, index) => {
    const prior = steps[index - 1];
    const gap = prior ? step.at - prior.at : 0;
    const timeoutMs = gap > 4000 ? Math.min(30000, Math.round(gap * 1.5 / 100) * 100) : 4000;
    const needsValue = step.kind === "fill" || step.kind === "select" || step.kind === "upload";
    const parameter = needsValue ? "p" + (parameters.length + 1) : null;
    if (parameter) parameters.push({name:parameter, kind:step.kind === "upload" ? "file" : "input"});
    return {kind:step.kind, target:step.target, parameter, timeoutMs};
  });
  return { state: "review-only" as const, actions, parameters };
}
