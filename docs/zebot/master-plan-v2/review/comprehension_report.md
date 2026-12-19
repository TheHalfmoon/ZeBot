**What this proposes**

ZeBot would let a user request, approve, correct and verify work across devices in Arabic or English. One local service per workspace would authorize actions, track spending and preserve uncertain outcomes until independent checks establish what happened. The team would test four ways to package that service before committing to the proposed extraction from Zain.

**How the existing system works, per this document**

Zain prototypes recognize directly addressed commands, plan device leases in memory and simulate wallet operations. Orcel can recover jobs after crashes, but the document leaves open how to connect those jobs atomically to approvals and budgets. The prototypes have yet to demonstrate safe recovery after a disputed approval or a purchase with an unknown outcome.

- **Major — Overview, Critical user journeys and ADR 02, lines 7, 24–25 and 99.** The user chooses a laptop to execute overnight work, while the workspace has one selected owner that must be reachable for remote actions. Can the laptop run the job if the owner is on a sleeping desktop? Explain whether choosing the laptop also transfers ownership, and what the user sees when only the executor is awake.
- **Major — Problem and goals and Critical user journeys, lines 13 and 24.** The motivating example involves one controller approving an outdated request after another corrects it. The journey tests two approvals of the same request. “Exactly one decision wins” leaves readers unsure whether an old approval can win after a correction. State which revision remains eligible and what each controller displays.
- **Major — Runtime graph and ownership and ADR 01, lines 51–52, 64, 68 and 82–90.** The graph names Addat and Orcel, then the authority table switches to AD and OC without mapping either abbreviation. AD membership could plausibly mean Active Directory membership. Spell out the names at first use and explain what evidence connects an inventory entry to an executor key.
- **Nit — ADR 01, lines 84 and 90.** C11–16 and CoreBridge appear in the comparison before readers learn what the extraction includes or which checks the bridge provides. Give a short description or point directly to the relevant entries in the copy decisions.

Finding IDs in order are R1 through R4.
