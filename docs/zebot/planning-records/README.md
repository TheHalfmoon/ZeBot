# ZeBot planning records

Start with the [discovery checkpoint](../master-plan-v1/README.md). This companion preserves the planning inputs and results that can be shared. Use the checkpoint for current status when an earlier proposal differs. The architecture, Goldfish reviews, implementation and release decisions remain open.

## Continue the study

- [Astra Codex brief](astra-brief.md) contains the planning instructions adapted for a repository checkout. The owner requested GitHub publication after the original local discovery pass.
- [Evidence index](evidence-key.md) maps the research keys to public records and identifies what still needs an authorized check.
- [Drift report](drift-report.md) compares the earlier design with the prototype. Findings are historical, not evidence of fixes.
- [Architecture options](../master-plan-v1/options.md) and [connection trials](../master-plan-v1/connection-trials.md) define decisions and tests.

The next owner decision is how overnight tasks should behave when every personal device is offline. Compare deferral, an explicitly enrolled always-on device and an optional hosted worker. Document the permitted actions, data boundary, revocation and cost before assuming a choice.

## Earlier design documents

[Foundation](foundation/README.md) · [Sources](foundation/SOURCES.md) · [Feature sourcing](foundation/FEATURE-SOURCING.md) · [Devices and watch](foundation/DEVICES-AND-WATCH.md) · [Voice and multiple devices](foundation/VOICE-FLEET.md) · [Wallet and bot teams](foundation/ZECARD-AND-BOTS.md) · [Orcel cases](foundation/orcel-coverage.csv)

References to code and scripts in these earlier documents describe the originating projects. This planning repository does not include their runtimes.

## Publication and verification

Keep future shareable planning milestones, decision changes, review findings and test evidence versioned in this repository. Preserve the original snapshot and its validation hashes. Use a new version for a successor plan. Omit credentials, private repository mappings, grant documents, raw source mirrors, personal paths and account data. Retain opaque IDs where a private cross-check is needed.

From the repository root run `python -I docs/zebot/master-plan-v1/validate.py`. This uses the Python standard library and checks the planning snapshot. The supporting records in this folder are outside its hash manifest.
