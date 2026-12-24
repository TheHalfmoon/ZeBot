// Compile-time check that the public gate type includes the request-facing
// client and connection closing.
import type {PolicyGate} from './index.ts'

export function checkTypes(gate: PolicyGate) {
  gate.client.retrieve({})
  gate.closeConnection(null)
  // @ts-expect-error the client has no bridge controls
  gate.client.openConnection
}
