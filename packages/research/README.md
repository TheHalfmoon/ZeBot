# W23 local research and accessible exports

Use Node 26.12.1 and run `node --test acceptance/W23.test.mjs`. The owner supplies the authenticated workspace, bound Researcher profile, live authorization check and a resolver for currently permitted source revisions. Use isolated synthetic inputs. Never use a caller-provided resolver or accept an old bundle as evidence of access.

## Local use

- Call `openResearch({workspace,profile,authorize,generation,source})`. The owner maps opaque source IDs to `{revision,pages}` or null. The resolver must enforce audience membership, erasure, current revision and the profile's scope each time. No permission comes from the Researcher name.
- Supply a trusted, side-effect-free `generation()` for the entire authorized snapshot. It returns a nonnegative safe integer. Advance it atomically on every source, selection or permission change, including deletion and restore. Never reuse it or roll it back with a backup. A constant is safe only for an immutable snapshot with fixed authority. Bind concurrent reads to a consistent transaction or a versioned snapshot. Build, export and reopen reject changes before release. The generation is part of the bundle digest, so rebuild previous bundles from authorized inputs. The resolver must still exclude erased data when a stale cache reconnects.
- Pass `{question,targets,year?,edits?}` to build. The owner decomposes the question into explicit one-based `{claim,source,page,line}` jobs. The evaluator runs one at a time with at most 64 targets and 16 documents. It snapshots each selected document once and checks each cited document again before release. If a revision changes, a cited page changes or access disappears, rebuild from current sources. Use a stable claim label for competing quotes and a different label for each independent line item.
- Each `page_sha256` covers the full page string encoded as UTF-8, preserving original line endings. Signed zero retains its spelling in the quoted span and uses numeric zero in JSON and totals.
- Use complete lines such as `2026-02-03 SAR 12.34` or `USD 10.00`. A year filter requires a verified date. SAR, USD, EUR and GBP use exact integer hundredths. Unknown digits stay visible as quoted evidence with an unknown amount. Missing or malformed pages get an omission reason and no citation. Equal corroborating values count once. Conflicting or incomplete claims do not enter verified subtotals. No conversion or overall exchange assumption is made.
- Keep user annotations as `{claim,text}` in the owner plan. Exporting again after correction retains those annotations in a separate column and slide paragraph. Hand edits made to detached files are outside the plan.
- Call `export(plan)` for a JSON evidence bundle, an Excel 2003 SpreadsheetML workbook (.xml) and a self-contained HTML presentation (.html). Each source row maps to its exact span. The presentation uses native headings, source links and printable page breaks. Spreadsheet strings are typed explicitly. There are no executable formulas or external resources.
- For a scoped handoff call `reopen(plan,bundle)`. The receiver reconstructs evidence from current permitted sources and compares the complete result. Alteration, audience changes, correction and erasure invalidate the old bundle. Withdraw derived links at the owner and rebuild from surviving permitted sources. This library retains no search cache and cannot recall detached files.

The experiment adapter accepts a trusted evaluator over opaque candidate IDs. It freezes the candidate list before measuring a baseline and at most ten candidates. Invalid metrics and failed gates cannot win. The result is for human review only. Independent sandboxing, timed worktree runs, energy measurement, hidden holdouts, P7 qualification, assistive-technology trials, native Office verification, OCR and external retrieval remain outside this local fixture.

## Copy first and modifications

The source pins below match the final plan SOURCE-LOCK.csv. Pinned Git blob IDs were checked against the original bytes. Keep this work under AUTH-1 pending component and distribution review.

| Unit and origin | Commit, source and Git blob | Treatment |
| --- | --- | --- |
| C07 TheHalfmoon/Zain | dac15f2df131f5e6c1074fd84d999c76ee749e29 · scripts/zebot-research.mjs · b7c4a342e992b2d3fb22af8530b41f7328b5d718 | Extracted experiment from the pinned Git object. Preserved the autoresearch provenance and caller isolation comments. Added TypeScript types, fixed candidate snapshot, quota ceiling, evidence digest check and human review. Private founder grant. No root license identified by the lock. |
| G01 TheHalfmoon/Gomri | 5f299a7a6174ad3a1180f827778db5f4400a4d71 · servers/fastapi/gomrey/citations.py · 6fd79345b711cfeb620a7b3ca74ae2393741e129 | Adapted make_locator, citation_id, resolve and BrokenCitation to a deterministic document-only TypeScript subset. Added page digest and revision binding. The extended locator format is local. |
| G02 TheHalfmoon/Gomri | Same Gomri commit · servers/fastapi/gomrey/evidence_bundle.py · 7396f9cc04c48f434d08efb3a5d5d5f2d7db659a | Adapted EvidenceBundle, build_bundle and bundle_digest to the owner profile, fixed field ordering, omissions, contradiction groups, annotations and integer totals. No Python gateway or accounting dependencies imported. |
| C42 TheHalfMoon/Ascout | f9b539c6449277fa6c25021cd7a94ae5bf093b88 · src/evidence/manifest.ts · 5d368fcf8ede1e6656da41094b225ebdb4bc54d4 | Adapted the envelope verification boundary by independently reconstructing the local payload. No DSSE signature, Sigstore identity or external trust assertion is claimed. |

Gomri sources and notices were read using the GitHub API at the pinned revision. [Apache-2.0 license](https://github.com/TheHalfmoon/Gomri/blob/5f299a7a6174ad3a1180f827778db5f4400a4d71/LICENSE) blob 5566576249c0c99a84455b2fc8454e03a9b18e20. [NOTICE](https://github.com/TheHalfmoon/Gomri/blob/5f299a7a6174ad3a1180f827778db5f4400a4d71/NOTICE) blob ba5df534c4549ed7459a34667a506baa5cbd5fea contains third-party package notices. No Gomri environment or transitive packages were copied. Retain applicable notices with any authorized distribution. Ascout's [Apache-2.0 license](../build-bridge/Ascout-LICENSE.txt) matches blob 3565dd59a922992c59c6dd854a4a8a786615b7dd.

Reference-only units verified from the pinned scan. No code, runtime, or dependency from these MIT-like units is shipped here.

| Unit | Commit and source | Git blob |
| --- | --- | --- |
| C46 langchain-ai/open_deep_research | 1b7d2e80db9faa586165c60e09096dbbfd483a64 · src/open_deep_research/deep_researcher.py | 279dbffd9e49e07962fb4e1cfeff79e45adc43e9 |
| C48 microsoft/markitdown | 3ad018d01cdd2227f8e0942c18b199df547503b5 · packages/markitdown/src/markitdown/converters/_docx_converter.py | e22fda1e610b68b181ee14277da6be94dfa8f299 |
| C49 docling-project/docling | c45fb81d1e6d2ae927c90759a9bc6e6c31b37ce0 · docling/models/stages/table_structure/table_structure_model.py | 9566e8f2314eb51db185aa757fd275b5caefed43 |

## Scoped handoff and reproducible review

Use protectedResearch in protected.ts with a single owner, current W11 main and Researcher profiles, explicit document page IDs, live W12 grants and a monotonic scope generation. Both subjects must be able to read each fact. One local handoff stores a digest under a process-bound ticket. Reopening resolves the facts again. Erasure blocks stale backups through the surviving ledger. Detached exports remain outside the index.

Use compareClaims in comparison.ts with a trusted reference plan and inert proposals. The metric counts a claim once when its complete set of source locators matches, including competing quotations. Supply the prior result to reconstruct scores, quotes and decisions from the current sources before reuse. No candidate code runs and every promotion requires human review. W24 owns isolated code experiments. Run node --test "acceptance/W23*.test.mjs".
