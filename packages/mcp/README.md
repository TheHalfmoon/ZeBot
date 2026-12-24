# W13 owner session

Use the [isolated SDK stage](../../tools/intake/mcp-sdk/README.md). Set ZEBOT_MCP_STAGE to its absolute directory in the trusted owner environment and run `node --test acceptance/W13.test.mjs`. With no stage configured these tests explicitly skip.

session.mjs adapts connectRemoteMcp, withRemoteMcp and the bounded cursor loop from [Nod remote.ts](https://github.com/n8n-io/nod/blob/0e04b9c609823b5c6092ea695623b1bbf8008700/src/providers/discovered/remote.ts), blob fe76e355dd57c3829c589ab36b4099d879dc3bd0. Copyright 2026 n8n GmbH. Retain the [Apache license](../memory/NOD-LICENSE.txt) and [notice](../memory/NOD-NOTICE.txt).

Keep separate clients per owner session. Restrict transport to the fixed stdio test peer, the read-only report application or an owner-provisioned loopback Streamable HTTP endpoint with a short-lived token. Disable redirects, automatic fallback and application-level retries. Enforce per-page limits, separate resource, tool and prompt names, require exact permission checks before invocation and before returning data. The fixture serves synthetic content only. Never trust returned text as instructions.

This diagnostic path carries no user data. A trusted owner must supply the endpoint, credential, stage and policy. Live adapters, production gateway exposure, OAuth, hostile-peer containment and recovery after real network loss need separate qualification.

Use connectionSlot for explicit replacement. A failed connection clears the slot, aborts outstanding calls and destroys the old catalog. Reconnection requires a new authorization callback and repeats discovery. Do not retry an uncertain write.

## Authenticated local adapter

Use connectAuthorized with the W04 owner connection registry, verified connection, session table, identity request, current epoch callback, keyring and a synchronous policy function permit(actor, envelope). The policy must explicitly approve the principal, workspace, bot, account, target, operation, name and inputs. It runs on repeated checkpoints, so keep it free of side effects. The request ID identifies a policy check only. Configuration and session creation belong to the trusted owner. Never pass the low-level connectPeer, credentials, callbacks or SDK stage path to a renderer or model.

The envelope adapts Orcel C24 RequestEnvelope in crates/orcel-contracts/src/lib.rs at de38c940dab9c067828168f4408f14f3dda63654, blob 8ec95e0ff4e9e30c89f6d040aa13e3bcf8aa037f. Session identity comes from the W04 registry. Endpoint credentials stay out of policy arguments. The bounded Nod discovery loop now compares the advertised descriptors before sending and again before releasing a result. A change, ambiguous page or non-cancellation probe failure invalidates the connection. Use probe() to ping the SDK and repeat discovery. health() returns the last local state and timestamp without issuing requests. No background polling occurs. A failed operation may have reached the peer. Never automatically resubmit.

The fixed peer {kind:'stdio',application:'reports'} serves report_net with fixture, date and language parameters. It accepts report-01, report-02 and report-03 only, reuses W06 bounded file reads, verifies the selected digest and independently checks the computed report. No alternate paths, writes or network access are needed. The controlled HTTP peer remains a protocol test service. Descriptor comparison detects advertised changes but cannot attest to a hostile server's implementation or guarantee atomicity between discovery and execution. The owner must still review a replacement catalog. No public gateway, arbitrary executable, hosted connection, personal data or connector catalog coverage is qualified.

## Local Connections dialog

Desktop development uses desktop.mjs to adapt the existing W13 connectionSlot, fixed W06 report peer and independent calculation. The authenticated preload exposes commands without endpoint or transport fields. Explicit consent lives only for the current worker. Revoke closes the slot, cancels work and invalidates pending results. The packaged SDK tree retains its LICENSE and dependency files. This isolated synthetic route has no production identity, cross-account or hosted service qualification.

## Reviewing an invoice source

The local report peer exposes three fixed JSON resources through the standard SDK resources/list and resources/read methods. sources.mjs reuses the W13 peer registration pattern, W06 readInvoice and identifyInvoice. Only an exact match to the locally approved bytes can produce a table. The UI accepts a fixture choice and has no URI or path input. Changing the selection clears the result. Revoke and cancel suppress stale reads.

The authenticated owner path uses a distinct W04 grant bound to the exact URI and operation. A report_net grant alone cannot read the resource. Owner policies using connectAuthorized directly must authorize resources/read separately from tools/call. See acceptance/W13.authority.test.mjs and acceptance/W13.desktop.test.mjs. This checks the three bundled synthetic files only. No user files, external services or production claims.

## Preview a review prompt

The bundled report peer copies the test peer's SDK prompts/list and prompts/get flow. review_invoice uses the existing checked source and the fixed fixture and language selectors. The desktop verifies every returned message against the local template, then renders plain text. A new selection removes it. No automatic model invocation, conversation mutation or personal input is involved. The authenticated owner route requires a distinct prompts/get grant scoped to the exact fixture, language and session. The desktop sample retains its separate worker consent model.

## Uncertain responses

If the SDK rejects an operation after dispatch, the connection is retired and the catalog is discarded. This applies to tool, resource and prompt requests. The caller must request a new connection and check the previous outcome independently. An explicit abort still follows the existing cancellation path. A valid structured tool error remains distinct from a broken transport. Refresh also rejects duplicate or missing cursors and bounds cursor strings to 4,096 characters. Local Streamable HTTP tests exercise lost sessions, malformed JSON, incompatible initialization, expired and repeated pagination cursors and renamed tools. See acceptance/W13.test.mjs.

The local Streamable HTTP adapter applies W11's 1 MiB limit to each entire HTTP response, including chunked data, as chunks pass to the SDK parser. Earlier chunks can arrive before a later chunk exceeds the limit. Both the content length hint and the delivered bytes are checked. Long event streams may exhaust the limit and require an explicit reconnect. This limit does not cover arbitrary stdio peers. Only the pinned local stdio programs are supported.

## UI resource fixture

AV3-16 extends the existing modern loopback peer in acceptance/W13.resources.test.mjs and the C58 Client.readResource path in session.mjs. The fixture lists a ui:// document alongside an ordinary report without advertising tools, prompts or subscriptions. Only an independently approved read of that exact UI URI can return its single text item with the advertised text/html;profile=mcp-app type. Substitution, extra items and unsolicited UI responses retire the channel. Treat all returned markup as untrusted data. The fixture does not render HTML, execute scripts or authorize a UI bridge.

## Private invoice gateway

The owner can use openInvoiceGateway with a separate inbound grant ID, its existing authenticated access and one fixed report_net selection. Both grants must be direct and active. invoiceGatewayScope binds the session, generation, channel and exact report inputs under a separate inbound scope. The native owner must approve each policy decision. Keep both access and the linked transport inside that owner's trust boundary.

The implementation integrates the staged MCP Client, Server and InMemoryTransport (C58 and C59) and adapts the fixed report peer registration, Nod remote checks, C24 envelopes and the W04 local grant guard. A local SDK client receives only preview_invoice with no arguments. There is no network listener, arbitrary tool routing or forwarded client metadata. The only downstream transport is the fixed report peer. The result contains the locally verified fixture, total, scale and currency. The gateway checks both grants again at release. Closing the client retires the private pair. Cancelling the read closes the pair and does not replay it. Explicit revoke withdraws the inbound grant only.

See acceptance/W13.authority.test.mjs. This is an owner-service integration with synthetic inputs. There is no general external MCP server or production gateway qualification.

## One attempted tool operation

The owner can pin the staged C58 HTTP client to 2026-07-28 for the modern synthetic fixture. Other fixture connections retain their previous negotiation. Each tool call freezes its approved snapshot, disables automatic input fulfillment and checks the exact operation at SDK send and at the final HTTP POST or stdio send. This adapts C58 Client._callToolSteps and reuses the Nod-derived connection and W04 policy checks above. A header mismatch permits a separate discovery attempt only. An input request returns INPUT_REQUIRED for manual review. Both retire the channel.

Use prepareToolEffect only from the trusted synthetic coordinator. Supply a stable logical operation ID across session changes. Reserve the returned id, businessKey and actionHash with W05 in the approved workspace. The business key is stable while the approval ID binds the actor, target, definition and input. The final send consumes the reservation under W05. An SDK response is insufficient to settle it. Reconcile independently against the observed peer operation. Never assign a fresh operation ID to retry an uncertain action.

Run acceptance/W13.test.mjs with the staged SDK. The modern fixtures record the observed tool name and arguments before emitting HEADER_MISMATCH or input_required. Tests require one call, a failed refresh only on mismatch, no silent continuation, a durable hold across reopen, refusal of duplicate registration on a new connection, and independent matching readback. These are controlled local peers. No external mutation, production connector, public listener or remote account authorization is enabled.
