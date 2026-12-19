# Implementation review · design_draft.md, 41–108

All three reviewers confirmed required readings and 18 context inputs. Codebase review checked the 72 initial blob and symbol matches and 174 order mappings. This is the pre-resolution result.

- E1 | Blocker | Construction and verification | 348 of 377 cases put required safety behavior in forbid. Specify observable violations and calibrate both controls.
- E2 | Blocker | Runtime graph and ownership | Missing package manifests, native paths, entitlements, installer configuration and compiler commands prevent reproducible engineering.
- E3 | Blocker | Runtime graph and ownership | Global external event uniqueness loses a posting if two issuers reuse an ID. Require issuer plus event key and concurrent replay test.
- E4 | Major | ADR 02 | Without derivation edges and purge cursors, crash and stale restore can expose a deleted fact. Persist purge lineage and test all replicas.
- E5 | Major | ADR 01 | Hermes absent from W02 and OC reference only. Require entry, command, eligibility and four dispositions.
- C1 | Blocker | ADR 02 | C58 automatically retries tools/call for HEADER_MISMATCH or input_required. Freeze definition, manual continuation and single wire send guard.
- C2 | Blocker | Construction and verification | All AW and P negative oracles inverted. Check valid and planted failures.
- C3 | Blocker | Construction and verification | Collision and missing vendor, package, native and decoder paths. Include staging, parity and generated file boundaries.
- C4 | Major | ADR 01 | NanoClaw recurrence cannot stand in for Hermes startup. Pin A–D inputs and require the same observer.
- C5 | Major | Construction and verification | Nod C61 filters and falls back. T08/T09 cannot prove exhaustive enumeration. Test missing pages, filters and fallback with per-operation evidence.
- L1 | Major | ADR 01 | Calibrate repeat policy and specify which result controls eligibility.
- L2 | Major | ADR 01 | Define included installed bytes and cross-platform ranking for split outcomes.
- L3 | Major | Runtime graph and ownership | Clarify idle process set including owner, open view and descendants.
