# Independent mobile application

A person can start on the phone, use the app without a desktop, and add devices later. Keep an explicit workspace switch between On this phone and a paired workspace. Each workspace has exactly one W05 owner. A cached view can save a visibly local draft while disconnected. It cannot commit to the remote workspace.

## Baseline and source map

W35 remains in progress. apps/mobile/App.tsx and index.ts provide SQLite drafts, editing, amount exercises, reviewed sample report calculation, pinning, filtering and deletion. Development builds are for sample data only. They do not establish installed inference, device pairing or a secure mobile owner. Two Hermes export artifacts are JavaScript bytecode bundles. They provide no evidence of a running Hermes agent or trained model.

Keep PocketPal at d09af07c93bd8af8fba44236ccb39ba0e63be79e. Reuse P01 ChatScreen for composition, P02 ChatSessionStore for role-local drafts and P06 PalStore for selection after durable save. Adapt P03 src/store/ServerStore.ts for endpoint selection and opaque vault slots only. Retain MIT attribution and separately resolve native dependencies, model licenses, assets and entitlements. C63 Orca botToolsListRead supplies a tool-visibility pattern. A visible operation still requires its own approval. Preserve existing N04 Arabic-aware search and the W06 report oracle.

## Interaction design

- First launch offers language, storage explanation, Start locally and Connect to a workspace. Pairing and paid APIs are optional. Never require microphone, contacts or notifications to reach Chat.
- Compact bottom navigation has Chat, Agents, Tasks, Inbox and More. More opens Browser, Connections, Devices, Projects, Research and Settings. Preserve scroll position and unsent drafts per workspace and role. Tablets show a master list and detail pane, with a single selected thread and no duplicate action on rotation.
- The composer displays active agent, actual model, locality and account alias. Tap the model chip to inspect availability and change that agent’s route. Keep attachments behind the OS picker. Show recipient and size before sending. No provider configured offers local notes, sample calculation or setup. A disconnected provider retains a draft and offers retry only for a confirmed unsent turn.
- Tasks separates Running, Needs you, Waiting and History. Each detail sheet shows dependencies, device, last acknowledged time, budget, stop and takeover. A council opens with the roster and audience preview, then chronological speaker cards, evidence, dissent and final chair response. Collapse long answers without hiding pending approvals. A notification opens a refreshed review screen, never executes an operation.
- Use start and end layout, mirror directional icons and reading order in Arabic, isolate identifiers and amounts, retain literal model IDs and test mixed-language voice corrections. Honor system type scaling, high contrast, reduced motion, screen-reader focus and minimum 44 pt iOS or 48 dp Android controls. Announce a changed status once. On background hide private previews, clear transient confirmation and microphone capture. On foreground reread the committed revision before enabling actions.

## X10 independent model client

Adapt W11 and W31 interfaces to a native-safe client. Extract platform-neutral validators from packages/providers and teams. Keep desktop process and Node dependencies out of Metro. Implement adapters beneath apps/mobile for platform vault, SQLite owner, approved inference and network transports. Store only slot references in route metadata. A phone-local owner must satisfy W04/W05 replay and recovery semantics before consequential work. Keep early purely local drafts isolated from shared execution.

1. Select a named API connection, explicit LAN service or approved on-device runtime. Show expected sharing, maximum request cost and cancellation behavior. LAN is remote. Discover models through profiles.discover and bind a route per agent via routes.bind. Distinguish offline, unsupported model, account revocation, context overflow, thermal pause and quota exhaustion.
2. For optional local weights disclose size, license and resource needs before download. Verify publisher provenance, compatibility and available memory before loading. Test generation with networking disabled. Suspend on memory pressure, preserve the last committed step and never silently upload a prompt. Desktop-only local models must be labeled with their actual host.
3. Freeze per-turn model and grant versions. Enforce independent context, audience and spend. Offer a lower-concurrency council when memory is scarce. Show paused seats and remaining budget before resuming. An approved offline-only seat remains local even when the chair is remote.
4. On loss of power, split unsent work from uncertain calls. Clear volatile model buffers, reconcile external receipts, and revalidate current grants. Test device-only conversation with the desktop powered off, interrupted streams, two distinct accounts, offline restart, deletion, model eviction and an Arabic draft correction.

The current Android app explicitly removes INTERNET. Keep the offline target isolated. A connected variant requires separately reviewed permission and privacy changes, transport policy, model provenance, re-pinned manifests and account revocation evidence. Do not remove restrictions from the offline target to enable network tests.

## Native qualification and recovery

Use the recorded sequence in docs/zebot/execution/desktop-01460/README.md. In a disposable frozen Expo stage run the TypeScript check and export both platforms. For Android regenerate and review source manifests and run node tools/mobile/debug-overlays.ts EXPO_STAGE --apply followed by --check. Both debug overlays required correction. Two React Android library inputs still request overlay access. Independently review the 380 locked modules and artifact metadata. Replaying the generating cache alone is insufficient. Obtain reviewed CocoaPods locks on macOS with Xcode. Keep node tools/mobile/prepare.ts --offline --verify-locks blocked until the approved native digests and restoration procedure are in place. Inspect merged permissions, signing, entitlements and backup settings before device trials.

Repeat on Pixel 7 Android 14 and iPhone 13 iOS 18. Record exact build, OS, device key fingerprint, scoped intent return, indicator visibility, cold restart, paired revocation, offline standalone completion, stale wake, key loss, screen lock and old-owner refusal. Require independent phone/tablet layouts and physical tablet checks for tablet claims. Retain W46 witness and native inbox checks. If a native path fails, disable that capability, revoke affected device grants, preserve user drafts through versioned recovery and keep independent supported tasks available. W21 remains blocked until W35 qualifies.

Apply the offline cache and temporary-chat rules of MEMORY-AND-CONTINUITY.md. The local phone workspace is distinct from cached paired content.
