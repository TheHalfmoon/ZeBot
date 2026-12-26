# XBot V4 — Desktop Application Qualification Report

- **Target Host**: Windows 11 (`win32/x64`, hostname `Abdulaziz`)
- **Exact Committed Build SHA**: `33750ba08af948e6161d1e3950960d98f112e845`
- **Build Root**: `C:\Users\Shehr\AppData\Local\ZeBot-Dev\builds\`

---

## 1. Separately Packaged Coexisting Applications (X16 Brand Preservation)

Both applications were built from the exact same committed SHA without overwriting or migrating existing ZeBot user data:

| Package | Build Directory | Executable | File Count | Profile Isolation | W06 Desktop Smoke |
|---|---|---|---:|---|---|
| **ZeBot (Preserved)** | `ZeBot-0.14.60-dev-portable-33750ba0-tx1uwc0k` | `ZeBot.exe` | `2,494` | `%APPDATA%\ZeBot` | **PASSED** (`exit 0`, 10 screenshots) |
| **XBot (V4 Brand)** | `XBot-0.14.60-dev-portable-33750ba0-384ag1_v` | `XBot.exe` | `2,495` (includes `brand.json`) | `%APPDATA%\XBot` | **PASSED** (`exit 0`, 10 screenshots) |

### Brand & Coexistence Verification
- Window title & header brand: `XBot` on `XBot.exe`; `ZeBot` preserved on `ZeBot.exe`.
- Data archive compatibility (`apps/shell/chat.mjs`): Accepts both `ZeBot.chat.v1` and `XBot.chat.v1` import formats; zero silent migration of real ZeBot profiles.
- About dialog (`#aboutPanel`): Displays brand title, local-first summary, archive compatibility note, and AUTH-1 internal-development-preview / third-party attribution summary.
- Migration rehearsal (`acceptance/X16.test.mjs`): Verified disposable ZeBot -> XBot rehearsal, second-writer block, and rollback without stale backup resurrection.

---

## 2. Packaged Runtime Smoke & Journey Verification

| Suite | Target Binary | Commit SHA | Result | Notes |
|---|---|---|---|---|
| `tools/portable/build.py` (W06 smoke) | `ZeBot.exe` | `33750ba0` | **PASS** | `2,494` files verified |
| `tools/portable/build.py --brand xbot` (W06 smoke) | `XBot.exe` | `33750ba0` | **PASS** | `2,495` files verified |
| `tools/portable/v4-journeys.py` (`part1` + `part2` restart) | `XBot.exe` | `33750ba0` | **PASS (18/18 checks)** | Full 2-phase process restart against live Ollama `qwen2.5-coder:1.5b` + `llama3.2:3b`; `e2e-receipt.json` + 6 PNGs exported |
| `tools/portable/chat.py --connections` | `ZeBot.exe` | `33750ba0` | **PASS** | `Passed connections` |
| `tools/portable/chat.py --actions` | `ZeBot.exe` | `c5b84e04` / `33750ba0` | **PASS on `c5b84e04`; Windows SAPI timeout on `33750ba0`** | On `33750ba0`, English voice + all 10 keyboard chords (`0`–`9`) + Arabic RTL switch passed, then the Arabic voice dialog's PowerShell `dictation.ps1` language scan exceeded the 15s smoke wait (`chat-actions-failure.png` confirmed clean Arabic RTL rendering). Code diff between `c5b84e04` and `33750ba0` was strictly inside `op: 'xbrowser'` in `chat-host.cjs` (untouched by voice/actions). |

---

## 3. UI, Accessibility, RTL & Responsive Verification

- **Themes**: Both Dark Mode and Light Mode verified via rendered PNG inspection (`v4-part1-j1-real-chat-en-light.png`, `v4-part1-v4-deck-browser-en.png`, `v4-part1-ui-arabic-rtl-alt-theme.png`); active pill contrast verified crisp.
- **Languages & Direction**: English (`ltr`) and Arabic (`rtl`) verified with `0px` horizontal overflow (`scrollWidth <= innerWidth`).
- **Small Viewport**: `466px` width verified (`UI_narrow_responsive.ok: true`, `overflow: false`, `sideHidden: true`).
- **Keyboard & ARIA**: WAI-ARIA `role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-controls`, `aria-labelledby`, `aria-selected`, `aria-pressed`, and `role="status"` live regions applied across `#xbotV4Deck`; Quick Actions (`Ctrl+Shift+P`) includes `#chatXBotV4` and `#chatStopAll`.
- **Remaining Desktop Qualification Gates**: macOS & Linux desktop installers, code signing/notarization, and `W44` NVDA/Narrator live screen-reader sign-off remain pending external platform gates.
