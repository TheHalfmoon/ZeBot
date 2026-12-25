# XDevices

A person can tell which device is doing what, what it can see and how to stop it. The independent local workspace works without pairing. W19 has durable enrollment and simulator evidence. Production pairing and fleet eligibility remain open under W35, W21 and W46. X09 extends coordination within those boundaries.

## The device center

1. **Devices → Add device.** On the new installation choose Join a workspace. Display both device names, account alias, workspace and a short-lived comparison challenge. Compare public fingerprints out of band. Both endpoints show the requested capability classes, named agents, destinations, duration, active hours and last verification. Default to view only. Declining keeps the installation separate. Never recover access by nickname or a messaging login.
2. **Confirm.** Reuse W19's single-use 30-second proof binding owner, installation instance, workspace, device, epoch and public key. Keep private material in supported platform storage. Approve device membership separately from authorization to act. On expiry create a new challenge and discard the old one. Reinstall, key loss or replacement requires fresh enrollment and new grants.
3. **Inventory.** Show This device, Available, Busy, Needs permission, Offline, Unverified and Retired sections. Include platform and build, last verified time, remaining consent, queued count, operating hours, power constraints, current assignment and approval requests. Mark stale snapshots explicitly. Last seen never proves present authority. Rename keeps identity fixed. Show duplicate names with a distinguishing suffix and platform.
4. **Details.** Separate Capabilities, Agents, Queue, Live sessions and History. Each operation displays scope, local indicator, native prerequisite, last probe and refusal reason. Explain which data will leave this device. Offer Allow once, bounded recurrence, Deny and Withdraw. Narrowing a grant invalidates stale requests immediately at the owner. Widening requires new review. Queue actions include change device, pause, resume after recheck and cancel.
5. **During work.** Persistent local indicator names the agent, operation and surface with Take over, Pause and Stop. In-app status is mirrored in the initiating client. Hide private task contents on locked screens. Loss of required visibility, foreground, native permission or verified target suspends affected operations. A takeover retires the prior interactive lease. Resuming requires a fresh decision.
6. **Disconnect.** Stop new offers, revoke grants, invalidate pending approvals and foreground leases, and retain an enrollment tombstone. Show owner-recorded revocation, pending peer acknowledgement and cache removal separately. Explain offline exposure and lack of remote wipe guarantees. Remove the display row only after retaining the revocation marker and required audit evidence. An unreachable controller can disable its own access and queue a signed request, but must show owner revocation pending.

## What the platform allows

[Platform matrix](PLATFORM-CAPABILITIES.csv) covers 13 execution contexts and 13 operation classes. Classifications describe OS feasibility under declared conditions. “Fully supported” means an ordinary platform primitive in the app's own sandbox. No row is a claim of installed product qualification. A missing operation, unsupported version, untested adapter or unknown grant defaults to unavailable. Remote, server and browser rows intersect with the actual host and enterprise policy. Always apply the stricter limit. Managed routing applies only inside an eligible organization. No enterprise enrollment is needed for independent personal use.

- Windows requires an unlocked interactive seat for UI work. Stop at secure desktops, elevation and protected system prompts. Do not share an interactive seat between simultaneous jobs.
- On macOS request Accessibility, Screen Recording and user-selected file access separately. Avoid persistent access when a single selection suffices. Recheck after revocation, update, display change and login transition.
- Use [Wayland portal sessions](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.RemoteDesktop.html) only where the compositor exposes them. Require deliberate sharing. On X11 guide by default. Admit any input only on a separately qualified dedicated consenting display. No shared-display isolation claim.
- Android uses explicit intents, scoped picker access and visible per-session projection. Exclude secure windows, unattended arbitrary input and assumed accessibility-service eligibility. iOS and iPadOS use app-defined intents, extensions, system pickers and supported Shortcuts. No global input, silent capture or guaranteed continuous execution. See [mobile requirements](MOBILE.md).
- A selected server can run approved API or qualified headless tasks. Never assume an interactive desktop exists after logout. If the selected computer disappears, display the last receipt and defer affected work.

## Copy-first decisions

Reuse packages/devices/index.ts and authorized.ts, apps/owner/index.ts and packages/fencing. W19's device membership store remains separate from the W05 business journal. Only W05 may commit assignments, grants in use and outcomes. A membership event cannot be an execution receipt. The W46 witness can prevent stale recovery without dispatching work.

|Donor evidence|Transfer|Restriction|
|---|---|---|
|V2 C03 DevicePlanner and C19–21, C24 Orcel|Seat selection, operation refusal, target and envelope checks|Keep W04 as final policy and recheck the actual platform before action|
|C25–27 and [Addat F28–30](FOUNDER-SOURCES.csv)|Registry tombstones, lease and inventory versioning|Retain W19 identity and W46 recovery checks|
|[Golam](GOLAM-DEEP-REVIEW.md) and Orcel F10–11|Interrupt generation, bounded observation and exact destination checks|No secondary daemon, clipboard sharing defaults off|
|Bostan F12–13|Test provider faults during remote assignments and inspect team roles|Never inherit device trust from a roster|
|OpenWorker R003, Orca R034/C63 and Orca Bots supervision|Existing desktop host, tool visibility and phone task status patterns|A remote view has no implicit executor rights|
|Hermes Phone candidates R086/R087, DeskDive R017/R084, Freefall R042|Reference interactions for compact status, explicit intervention and handoff|No transport adoption on registry evidence. Verify exact implementation, rights and platform parity first|

Use the V2 SOURCE-MANIFEST.csv and COPY-FIRST-MATRIX.csv under docs/zebot/master-plan-v2 for those historic IDs. Keep sibling pins distinct. Release evidence requires a real host and exact installed variant, permitted action, revoked action, human interruption, target-only output and redacted receipt. See [assignment scenarios](MULTI-DEVICE-ORCHESTRATION.md).

Each assignment uses a distinct devices.offer proof under API-CONTRACTS.md. Enrollment proof is never reused for assignments.
