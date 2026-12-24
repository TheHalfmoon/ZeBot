// Structural subset of Zain ModelSelection. The caller supplies enabled registry
// entries only. A route is a plan, never an API key, tool grant or payment mandate.
export const teamRoles = [
  "main", "chief-of-staff", "secretary", "buyer", "watcher", "builder",
  "researcher", "device-operator", "travel", "finance", "creative-director", "personal", "operations", "shopping", "engineering-coordinator", "custom",
] as const;
export type Role = typeof teamRoles[number];
export type Selection = Readonly<{ instanceId: string; model: string }>;
export type Profile = Readonly<{
  id: string; role: Role; selection: Selection; delegates: readonly string[];
}>;
const slug = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;

export function createPlanner(workspace: string, profiles: readonly Profile[],
  available: () => readonly Selection[]) {
  if (!slug.test(workspace)) throw new Error("Invalid workspace");
  const bots = new Map<string, Profile>();
  for (const p of profiles) {
    const { instanceId, model } = p.selection;
    if (!slug.test(p.id) || bots.has(p.id) || !teamRoles.includes(p.role) ||
        !slug.test(instanceId) || !model.trim() || model !== model.trim()) {
      throw new Error("Invalid bot profile");
    }
    bots.set(p.id, {id:p.id, role:p.role, selection:{instanceId, model}, delegates:[...p.delegates]});
  }
  if (profiles.filter(p => p.role === "main").length !== 1 ||
      profiles.some(p => p.delegates.some(id => !bots.has(id)))) throw new Error("Invalid team");
  return {
    // Only trusted control-plane code chooses the root or extends a delegation chain.
    plan(path: readonly string[]) {
      if (path.length < 1 || path.length > 3 || new Set(path).size !== path.length) {
        throw new Error("Invalid delegation chain");
      }
      const registry = available();
      let parent: Profile | undefined;
      return path.map(id => {
        const p = bots.get(id);
        if (!p || (parent && !parent.delegates.includes(id))) throw new Error("Delegation denied");
        const {instanceId, model} = p.selection;
        if (!registry.some(r => r.instanceId === instanceId && r.model === model)) {
          throw new Error("Pinned route unavailable");
        }
        parent = p;
        return {workspace, bot:id, role:p.role, selection:{instanceId, model},
          memoryScope:[workspace,id] as const};
      });
    },
  };
}
