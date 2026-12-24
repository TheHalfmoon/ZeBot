// A matched quantity may be contradicted elsewhere in the same proposal.
// Score only English units in the bounded synthetic benchmark.
export function quantityScore(text,expected){
  const plain=text.replaceAll('**','')
  const opening=plain.match(/^\s*([+-]?\d+(?:\.\d+)?)\s+units?\b/i)?.[1]??null
  const normalized=n=>n.replace(/\.0+$/,'')
  const mentions=plain.matchAll(/(?<![\p{L}\p{N}_.,+\-])([+-]?\d+(?:\.\d+)?)\s+units?\b/giu)
  return {opening,mentionsExpected:Array.from(mentions,m=>normalized(m[1])).includes(expected),
    correct:opening!==null&&normalized(opening)===expected}
}
