// W46. Addat C26 LeaseWindow adaptation. See docs/zebot/execution/SESSION.md.
// One verified session per window. Milliseconds on a shared time base.
// A live lease alone never proves exclusive ownership or authorizes promotion.
export class LeaseWindow {
  #sequence = 0
  #deadline = 0
  #last = 0
  #closed = false
  revoke(){this.#closed=true}
  #observe(now:number){
    if (!Number.isSafeInteger(now) || now<=0 || now<this.#last ||
        (this.#sequence!==0 && now>=this.#deadline)) this.revoke()
    this.#last=now
    return !this.#closed
  }
  accept(sequence:number,issued:number,expires:number,observed:number,uncertainty:number) {
    if (!this.#observe(observed)) throw Error('session closed')
    const lifetime=expires-issued, remaining=expires-observed
    if (![sequence,issued,expires,uncertainty].every(Number.isSafeInteger) ||
        sequence<=this.#sequence || issued<=0 || lifetime<=0 || lifetime>30000 ||
        uncertainty<0 || uncertainty>=30000 || issued-observed>uncertainty ||
        remaining<=uncertainty) throw Error('invalid lease')
    this.#deadline=expires-uncertainty
    this.#sequence=sequence
  }
  allowed(observed:number){return this.#observe(observed) && this.#sequence!==0}
}
export function factory(){return new LeaseWindow()}
export {Continuity,statement} from './witness.ts'
export {advanceSnapshot,ownerSnapshot} from './snapshot.ts'
