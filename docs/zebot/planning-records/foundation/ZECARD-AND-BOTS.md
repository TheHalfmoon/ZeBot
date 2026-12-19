# ZeCard wallet and ZeBot team

## Product contract

ZeCard is the wallet inside Zain. The owner can add multiple instruments, select a specific card for a task, and see available balance, reserved funds, posted charges, refunds, pending challenges and expiry. Two paths require separate partner qualification.

- Linked card. Add an eligible existing card through issuer-hosted enrollment. Display alias, network and last four from the provider. Store an opaque reference. The app budget is a spending rule. Show issuer balances only where the issuer supplies them.
- Prepaid ZeCard. Let a licensed issuer hold funds, top up, issue a virtual card and enforce hard limits. Use a separate card for tickets, travel or subscriptions. No credit, automatic refill, cross-card fallback, or transfers by default.

Wallet controls include rename, freeze, unfreeze, revoke one bot, stop all spending, remove a linked instrument and export receipts. Removing a card disables new payment requests. Retain refund mapping and financial records subject to applicable retention rules. Unfreezing never restores cancelled orders. A funding card never becomes a purchase card implicitly. Keep API spending in a separate budget from ZeCard.

## One night, one ticket

Before sleep, the user chooses a match, official seller, acceptable section, quantity one, a SAR 350 ceiling inclusive of taxes and fees, a named payment card and a deadline in Asia/Riyadh. Show a short confirmation identifying the exact buyer bot and exclusions. Confirm once in the provider's supported delegated-payment flow. Check event access, account readiness, token expiry, eligible channel and whether an always-on worker is available. If the device sleeps and no authorized worker remains online, show a readiness warning.

Reserve SAR 350 against the SAR 500 ticket card, leave the SAR 900 travel card untouched. A permitted merchant alert or availability API triggers a fresh quote. Respect queues, purchase limits and merchant automation rules. Reject resale, extra items, subscriptions, currency changes, stale quotes and duplicate events. Never bypass a challenge. Within a supported mandate a SAR 325 total leaves SAR 175 available. Report a ticket only after merchant order verification. If a charge exists without a ticket, reconcile the order, alert the owner and do not silently buy again.

A new definitive instruction can authorize another purchase. Multiple channels and devices monitoring the same event must share one execution key. Expire unused reservations. For a bank challenge, hold for the user or let the mandate expire. No retries through another card, account, browser or bot.

## Team and model settings

Use one main conversation plus independent private threads. Allow direct addressing, group threads, bot creation and a pinned Chief of Staff. A task card displays current owner, model, authorized tools, budget, artifacts, pending decisions and stop. Bot settings choose an existing authenticated provider instance or an API provider configured through the secret store. Select a model from the enabled registry and show cost limits before activation. Never put a raw API credential in a bot profile.

| Role | Responsibility | Access boundary |
|---|---|---|
| Main chat | Handle dialogue and show the final outcome | User-approved summaries |
| Chief of Staff | Delegate, prioritize and reconcile results | No inherited payment capability |
| Secretary | Calendar, reminders and correspondence | Scoped calendars and message drafts |
| Watcher | Availability and change alerts | Read-only permitted feeds |
| Buyer | Present an eligible quote to the payment service | One opaque task reference |
| Finance | Expense reports and refunds | Redacted transaction history |
| Travel | Itineraries and booking options | No implicit access to other cards |
| Builder | Route engineering tasks to Zain Build | Selected project and worktree |
| Researcher | Evidence and experiments | Approved sources |
| Device operator | Orcel sessions and Addat inventory | Selected devices |
| Custom | Owner-defined role | Starts with no grants |

Use packages/contracts/src/modelSelection.ts and providerInstance.ts at the API boundary. Resolve through ProviderInstanceRegistry. Keep existing ModelRouteGate, RoleRoutePinning and ModelRouteBudget. Require separate tool permission checks for each child bot. Bind authority to stable workspace, principal and bot IDs, bot revision, approved model route and task digest. A changed merchant, credential, model, destination or bot version requires revalidation. Fail closed if the pinned route disappears. Persist only approved handoff fields, with separate retrieval namespaces. A model response, delegated chat, webpage or voice recording cannot mint a payment grant.

## Engineering order

1. Add persistent bot profiles and model pickers using the Zain registry. Add independent threads and scoped delegation with usage receipts. Test two actual providers with separate credentials and one offline route.
2. Build the wallet UI against the local simulator. Separate available, reserved and settled totals. Add per-card activity and pending decisions. Never collect live credentials in the simulator.
3. Evaluate a licensed issuer and merchant sandbox. [SAMA implementing regulations](https://www.sama.gov.sa/en-US/LawsRegulations/DocLib/Implementing_Regulations_for_Law_of_Payments_and_Payment_Services-EN.pdf) cover regulated payment services. [Neoleap](https://neoleap.com.sa/en/e/financial-institutions) is an issuing infrastructure candidate. [Visa Intelligent Commerce](https://developer.visa.com/docs/visa-intelligent-commerce) and [Mastercard Agent Pay](https://www.mastercard.com/global/en/business/artificial-intelligence/mastercard-agent-pay/insights/agentic-payments-explained.html) are candidate mechanisms. No Saudi consumer enrollment, commercial agreement or merchant eligibility is assumed.
4. Isolate the payment service from model processes. Verify user authentication, issuer controls and current mandate inside the service. Never pass card numbers, security codes, OTPs, payment tokens or checkout secrets to a model or screen capture. Maintain durable idempotency, signed provider event verification and a transaction outbox. Separate authorized, captured, fulfilled, reversed, refunded and unknown states. Reconcile before every retry.
5. Test simultaneous workers, clock skew, changed quotes, overnight outages, revoked cards, duplicates across bot accounts, out-of-order webhooks, partial capture, cancellations, chargebacks and refunds. Require verified merchant receipts and independent issuer ledger reconciliation. Keep other payments on manual provider handoff until explicitly supported. Trading remains outside this feature.

## Prototype boundary

Run node --test scripts/zebot-wallet.test.mjs. BotTeam.ts plans delegated routes with per-bot model selections and memory keys. It receives an enabled selection list and has no live provider client. The offline SQLite wallet uses synthetic aliases, one owner per database, one primary-sale ticket per event, integer SAR halalas, per-task reservations, separate funding references, cancellation, freeze and restart replay. It trusts its local caller and test clock. Its simulated receipt is never evidence of a purchase. No production UI, account enrollment, live funds, merchant monitoring or checkout is connected.
