# ZeBot · Master plan v1 · Discovery checkpoint

**19 December 2026 · Planning only · Owner decision pending**

The most serious risk is that two agents, two devices or two retries can perform the same external action after one loses its receipt. The next decision should depend on whether ZeBot can recover a verified result without widening permission. A larger connection directory cannot answer that question.

## Working hypothesis for the founder

A person should be able to start a task in Arabic or English, correct it on another device and receive one independently verifiable result in the original private conversation. Test a standalone local service shared with Zain through a versioned Build bridge, retaining existing enrollment, native policy and engineering services. Compare against a smaller Zain-native package and an adapted assistant runtime on the same failure, privacy and resource trials before committing to a design.

## Read in this order

1. [Evidence, tests, boundaries and rights](evidence.md) explains why earlier work matters and which results remain synthetic.
2. [Connection and MCP study](connections.md) separates endpoint identities, protocol support, hosted listings and qualification. [Connection trials](connection-trials.md) cover the account lifecycle and abuse cases.
3. [Competitive evidence and benchmark](competition.md) identifies switching hypotheses and the circumstances in which competitors may win.
4. [Design options and objections](options.md) compares the three approaches and the experiment that could overturn the preference.

## Registers

| Question | Record |
|---|---|
| What did the founder require and how could it fail? | [Requirement groups](requirements.csv), [19 journeys](journeys.csv), [synthetic fixture specifications](fixtures.csv), [blocked gates](gates.csv) |
| Where did earlier work go? | [1,495 lineage rows](lineage.csv), keyed by group and legacy ID. FS numbers follow the previous feature headings in source order. J anchors are trial IDs. Build context, rights, native and enrolment are intake categories. No requirement is retired by this register. |
| Which candidates warrant closer study? | [190 source references](sources.csv), [32 prior file pins](prior-files.csv), [reuse comparisons](reuse.csv). Effort is relative integration effort before qualification. Medium means a bounded adapter or transformation. High means crossing a trust, runtime, release or provider boundary. Confidence reflects available implementation and test evidence. |
| Which connections are verified? | [Inventory](inventory.csv), [translation candidates and unresolved rows](translation.csv), [n8n scope edges](n8n-scopes.csv), [hosted listings](hosted.csv), [Activepieces names](piece-names.csv). Zero ZeBot live qualifications. |

The source and test keys are local evidence references. Private evidence D1, the original documents, the owner declaration, raw source maps, environment records and legal evidence stay outside the repository. The public files contain no copied product implementation.

## Workflow record

Installed Google EGM 0.2.0. The entry skill and Codex preflight matched [the reference revision](https://github.com/google/elephant-goldfish-model/tree/fcbf336a6b536f6ccd856970128ccb176b249594) in the compared files. Drift reporting covered the previous ZeBot design folder. The differences are summarized in [the evidence record](evidence.md). Brainstorm is in clarification, before the readiness decision. Native fresh-turn dispatch is available. No Goldfish was dispatched, no reviewer independence tested, no synthesized concepts brief, formal draft, review or resolution claimed. No design, implementation or release approval.

The installed brainstorm workflow requires the founder to review the hypothesis and explicitly choose fresh-context review. First clarify the overnight execution boundary. Then, after readiness, use the installed synthesizer and seven lenses. After alignment and a separate draft handoff, arrange formal independent checks covering failure isolation, fidelity, implementation readiness, product completeness, MCP, security and privacy, Arabic UX and simplicity. Record the target digest, role, model family if known, severity, evidence and disposition for every round. Give reviewers only the selected sanitized evidence, target and criteria.

## What is still missing

The study has traceable samples and reconciled static inventories. It is incomplete. Full upstream behavioral mapping, nested and transitive rights, actual regional entitlement and verified account results remain open. Only 57 inventory identities have candidate semantic links. No equivalence is approved. The fixtures describe tests. They do not contain 1,710 executed trials. Later gated work includes final schemas, migration details, destination files, implementation work orders with independent exit tests, full decision-to-order traceability and the future Neon/Antigravity prompt. Do not use this checkpoint as that prompt.

Run `python -I docs/zebot/master-plan-v1/validate.py` from the repository root. The [validator](validate.py) checks the [snapshot](snapshot.json), references, declared denominators, graph, fixture coverage and blocked status. It cannot establish service availability, human approval, rights or correctness of unexecuted behavior.
