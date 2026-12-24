// W15 offline reporting only. No registry access or credentials.
import {materializeInventory} from '../../packages/catalog/index.ts'
export {materializeInventory,SignedCensus,summarize} from '../../packages/catalog/index.ts'
if(import.meta.main) {
  const {rows,families}=materializeInventory()
  console.log(JSON.stringify({rows:rows.size,families},null,2))
}
