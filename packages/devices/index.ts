// W19. Adapted from Addat C25 Registry. See docs/zebot/execution/SESSION.md.
// One workspace per owner registry. Only call after verifying enrollment proof.
// Local projection only. Rebuild from witnessed state before accepting bindings.
type Enrollment = Readonly<{owner:string,device:string,instance:string,nickname:string,epoch:number}>
export class Registry {
  #instances = new Set<string>()
  #rows = new Map<string, Enrollment>()
  #active = new Set<string>()
  admit(owner:string, device:string, instance:string, nickname:string):Enrollment {
    const prior = this.#rows.get(device)
    if (![owner,device,instance,nickname].every(v=>typeof v==='string' && v.trim()===v && v.length>0 && v.length<=256)
        || this.#instances.has(instance) || this.#active.has(device)
        || (prior && prior.owner!==owner)) throw Error('enrollment conflict')
    const epoch = (prior?.epoch ?? 0)+1
    if (!Number.isSafeInteger(epoch+1)) throw Error('epoch exhausted')
    const row = Object.freeze({owner,device,instance,nickname,epoch})
    this.#rows.set(device,row)
    this.#instances.add(instance)
    this.#active.add(device)
    return row
  }
  #resolve({owner,device,instance,epoch}:Enrollment) {
    const row = this.#rows.get(device)
    if (!row || !this.#active.has(device) || row.owner!==owner
        || row.instance!==instance || row.epoch!==epoch) throw Error('inactive enrollment')
    return row
  }
  revoke(binding:Enrollment) {
    const row = this.#resolve(binding)
    this.#active.delete(row.device)
    this.#rows.set(row.device,Object.freeze({...row,epoch:row.epoch+1}))
  }
  // Capture the authoritative row, never a mutable request or a display name.
  bind(binding:Enrollment) {
    const row = this.#resolve(binding)
    return ()=>this.#rows.get(row.device)===row && this.#active.has(row.device)
  }
}
export function factory(){return new Registry()}
