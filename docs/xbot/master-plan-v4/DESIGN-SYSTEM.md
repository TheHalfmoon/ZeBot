# Interaction and visual rules

Build on packages/report/report.css, chat.css and studio.css plus apps/mobile/App.tsx. Keep the same names, actions and receipts across devices. [Screen inventory](SCREEN-INVENTORY.csv) identifies the destination and failure recovery for each surface. The values below are design targets.

## Layout

|Width in logical pixels|Navigation and detail|
|---|---|
|1200 and up|232 leading navigation, centered thread up to 760, trailing inspector 320–400 when needed. Thread can contract to 560.|
|800–1199|64 labeled-on-focus rail. Detail replaces a secondary pane or slides over it. Never cover Stop all.|
|Under 800|One surface. Chat, Agents, Tasks, Inbox and More at bottom on phones. More exposes Browser, Connections, Devices, Projects, Research and Settings. Keep task controls above the safe area and keyboard. Restore scroll and selection after Back.|

Use 4, 8, 12, 16, 24 and 32 spacing steps. Side margins 16 compact, 24 wide. Group messages by speaker and revision. Use rules between turns and a clear heading for decisions. Reserve elevated surfaces for transient sheets and approvals. Keep advanced routing, grant and cost detail one disclosure away. Never bury the intended recipient, price uncertainty, operation or reversible status.

## Reading and input

Use system UI fonts with an OS Arabic fallback. Start body at 16/24, captions at 14/20, headings at 24/32. Allow Arabic line boxes at least 1.65 em. Permit larger text and wrapping. Isolate model IDs, origins, code, decimal amounts and file extensions as directional runs. Mirror navigation, back arrows and spacing. Preserve playback direction, digits in exact IDs and numbers in copied receipts. Keep currency and time zone explicit. Format visible dates by locale and show the underlying civil date for confirmation.

Map existing paper, text, line, action and error tokens to light (#FFFFFF, #172421, #677A75, #006050, #A51D32) and dark (#121917, #F2F7F5, #829C94, #73E4C4, #FF9FAB). Use text and icon labels alongside status color. Respect system contrast, reduced motion and font scaling. Target WCAG 2.2 AA, verify text at least 4.5 to 1 and controls and focus at least 3 to 1. Check 320 CSS pixels, 200% text and 400% page zoom. Move comparison columns into labeled sections at narrow widths. No hidden horizontal actions.

|Input|Required behavior|
|---|---|
|Keyboard|Tab follows reading order. Arrow keys move within lists. Ctrl or Command K opens search and commands. Ctrl or Command Enter submits a reviewed multiline draft. Enter sends in plain chat unless composing with an IME. Shift Enter adds a line. Escape dismisses a transient surface or stops capture. Never interpret dismissal as approval. Provide remappable Stop all and a visible keyboard-focusable equivalent.|
|Touch|Minimum 44 pt on iOS and 48 dp on Android. Provide tap alternatives to hold, swipe, drag and hover. A swipe never commits a destructive operation.|
|Assistive technology|Label speaker, model, recipient and scope. Keep focus inside modal review, restore it to the invoking control, and announce the selected revision. Announce stage changes once rather than streaming every token. Use urgent announcement for intervention. Provide captions, text alternatives and a keyboard path for audio and canvas. Test NVDA, VoiceOver and TalkBack with both locales.|

## Shared state language

Empty surfaces offer one useful first step. During a fetch retain the last dated state, mark it stale and disable decisions requiring freshness. Announce a delay and expose cancellation. Errors state what was saved, what might have happened, and the smallest safe recovery. Show denied permissions with their purpose and a manual alternative. No repeated OS prompts. Confirm an action with the actual named account, device, recipient, data, side effects, cost, duration and revocation route. After completion show output, timestamp, participants, cost, exceptions, evidence and next action. Undo is available only with a verified inverse. A stopped task distinguishes pending, stopped and already committed work.
