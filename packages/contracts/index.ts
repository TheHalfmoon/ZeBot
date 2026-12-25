// ZeBot versioned contracts, W03. Assembly of the wire contract exports.
export * from './wire.ts'
export * from './v4.ts'
import * as wire from './wire.ts'

/** Factory used by the generated composition in apps/owner/features.generated.ts. */
export function factory() {
  return wire
}
export {default as schema} from './v1.schema.json' with {type: 'json'}
