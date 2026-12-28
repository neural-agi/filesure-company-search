export function literalText(value) {
  return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
}

export function nameParts(text) {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];
  const last = words.at(-1);
  let suffix = '';
  if (last === 'limited' || last === 'ltd') {
    const preceding = words.at(-2);
    suffix = preceding === 'private' || preceding === 'pvt' ? 'private limited' : 'limited';
    words.splice(suffix === 'private limited' ? -2 : -1);
  }
  const core = words.join(' ');
  return { words, core, suffix };
}

export function compactCin(value) {
  return value.normalize('NFKC').toUpperCase().replace(/[\s\p{Pd}]/gu, '');
}

export function looksLikeCin(value) {
  // A single mistyped character can be in any position, including the initial letter.
  return value.length >= 20 && value.length <= 22
    && (value.match(/[0-9]/g)?.length ?? 0) >= 14
    && (value.match(/[A-Z]/g)?.length ?? 0) >= 5;
}

export function differsByOneEdit(left, right) {
  if (Math.abs(left.length - right.length) > 1) return false;
  let start = 0;
  while (start < left.length && left[start] === right[start]) start += 1;

  if (left.length !== right.length) {
    const [shorter, longer] = left.length < right.length ? [left, right] : [right, left];
    return shorter.slice(start) === longer.slice(start + 1);
  }
  if (start === left.length) return false;
  if (left.slice(start + 1) === right.slice(start + 1)) return true;
  return left[start] === right[start + 1] && left[start + 1] === right[start]
    && left.slice(start + 2) === right.slice(start + 2);
}
