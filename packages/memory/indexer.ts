// Modified Nod excerpts, Copyright 2026 n8n GmbH. See NOD-LICENSE.txt and NOD-NOTICE.txt.
const privateKeyStart = '-----BEGIN [^-]*PRIVATE KEY-----';
const tokenShapes = String.raw`\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{12,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|glpat-[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b|${privateKeyStart}`;
export const secretToken = new RegExp(tokenShapes);
function luhn(digits: string) {
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2;
    sum += digit;
  }
  return sum % 10 === 0;
}

function cardIssuer(digits: string) {
  const two = Number(digits.slice(0, 2));
  const four = Number(digits.slice(0, 4));
  const three = Number(digits.slice(0, 3));
  return (
    digits[0] === '4' ||
    (two >= 51 && two <= 55) ||
    (four >= 2221 && four <= 2720) ||
    two === 34 ||
    two === 37 ||
    (three >= 300 && three <= 305) ||
    two === 36 ||
    two === 38 ||
    four === 6011 ||
    two === 65 ||
    (three >= 644 && three <= 649) ||
    (four >= 3528 && four <= 3589) ||
    two === 62 ||
    two === 50 ||
    (two >= 56 && two <= 69)
  );
}

export function cardNumber(candidate: string) {
  const digits = candidate.replace(/\D/g, '');
  return digits.length >= 13 && digits.length <= 19 && cardIssuer(digits) && luhn(digits);
}
const digitRun = /\d+(?:[\s-]+\d+)*/g;
const keyOrLoginLink = new RegExp(
  String.raw`https?:\/\/[^\s/@]+:[^\s/@]+@|` + secretToken.source,
  'i',
);
function holdsCard(run: string) {
  const groups = run.split(/[\s-]+/);
  for (let start = 0; start < groups.length; start++) {
    let digits = '';
    for (let end = start; end < groups.length; end++) {
      digits += groups[end];
      if (digits.length > 19) break;
      if (cardNumber(digits)) return true;
    }
  }
  return false;
}
export function personalSecret(text: string) {
  return keyOrLoginLink.test(text) || [...text.matchAll(digitRun)].some(([run]) => holdsCard(run));
}
export function unsafe(...texts: Array<string | undefined>) {
  return texts.some(
    (text) =>
      !!text && (personalSecret(text) || personalSecret(text.replace(/[^\S\n]*\n\s*/g, ''))),
  );
}
export const fold = (value: string) =>
  value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').toLowerCase();
export const foldQuote = (value: string) =>
  fold(value.replace(/[“”«»„‟]/g, '"').replace(/[‘’‚‛‹›]/g, "'"));

// W12 credentialLabel adapted for document and chat text. Allow discussion
// of credential management but reject obvious assignments and auth headers.
export function sensitiveText(...values:string[]){
  return unsafe(...values)||values.some(value=>
    /\b(?:(?:basic|bearer)\s+[^\s]{4,}|(?:password|token|api[-_ ]?key|secret|authorization|cookie|credential)["']?\s*[:=]\s*\S)/i.test(value))
}
