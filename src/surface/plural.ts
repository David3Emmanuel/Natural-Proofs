/** Small English helpers for readings. These are suggestions, never a grammar
 * engine: every form they produce can be overwritten by the user. */

const IRREGULAR: Record<string, string> = {
  person: 'people',
  child: 'children',
  man: 'men',
  woman: 'women',
  mouse: 'mice',
  tooth: 'teeth',
  foot: 'feet',
  goose: 'geese',
  sheep: 'sheep',
  fish: 'fish',
  datum: 'data',
  criterion: 'criteria',
  phenomenon: 'phenomena',
  cactus: 'cacti',
  ox: 'oxen',
};

function matchCase(original: string, replacement: string): string {
  if (original[0] === original[0]?.toUpperCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

function pluralLastWord(noun: string): string {
  const lower = noun.toLowerCase();
  if (IRREGULAR[lower]) return matchCase(noun, IRREGULAR[lower]);
  if (/(s|x|z|ch|sh)$/i.test(noun)) return `${noun}es`;
  if (/[^aeiou]y$/i.test(noun)) return `${noun.slice(0, -1)}ies`;
  return `${noun}s`;
}

export function pluralize(noun: string): string {
  const trimmed = noun.trim();
  if (!trimmed) return trimmed;
  const parts = trimmed.split(/\s+/);
  const last = parts.pop() ?? '';
  parts.push(pluralLastWord(last));
  return parts.join(' ');
}

const AN_EXCEPTIONS = ['hour', 'honest', 'heir', 'honour', 'honor'];
const A_EXCEPTIONS = ['university', 'unicorn', 'user', 'one', 'european', 'useful'];

export function article(noun: string): 'a' | 'an' {
  const lower = noun.trim().toLowerCase();
  if (!lower) return 'a';
  if (A_EXCEPTIONS.some((word) => lower.startsWith(word))) return 'a';
  if (AN_EXCEPTIONS.some((word) => lower.startsWith(word))) return 'an';
  return /^[aeiou]/.test(lower) ? 'an' : 'a';
}

export function withArticle(noun: string): string {
  return `${article(noun)} ${noun.trim()}`;
}

/** Third-person form to a form that goes with "do not" or a plural subject. */
export function baseVerb(verb: string): string {
  const parts = verb.trim().split(/\s+/);
  const first = parts[0] ?? '';
  const rest = parts.slice(1);
  if (/ies$/i.test(first)) return [first.slice(0, -3) + 'y', ...rest].join(' ');
  if (/(s|x|z|ch|sh)es$/i.test(first)) return [first.slice(0, -2), ...rest].join(' ');
  if (/s$/i.test(first) && !/ss$/i.test(first)) return [first.slice(0, -1), ...rest].join(' ');
  return verb;
}

/** Turn a phrase about one subject into the corresponding phrase about several. */
export function swapNumber(phrase: string): string {
  const p = phrase.trim();
  let m = /^is (a|an|the) (.+)$/i.exec(p);
  if (m) return `are ${pluralize(m[2])}`;
  m = /^is (.+)$/i.exec(p);
  if (m) return `are ${m[1]}`;
  m = /^has (a|an|the) (.+)$/i.exec(p);
  if (m) return `have ${pluralize(m[2])}`;
  m = /^has (.+)$/i.exec(p);
  if (m) return `have ${m[1]}`;
  m = /^was (.+)$/i.exec(p);
  if (m) return `were ${m[1]}`;
  m = /^does (.+)$/i.exec(p);
  if (m) return `do ${m[1]}`;
  return baseVerb(p);
}

/** The phrase with its verb negated: "is a man" → "is not a man". */
export function negatePhrase(phrase: string, plural = false): string {
  const p = phrase.trim();
  const patterns: Array<[RegExp, string]> = [
    [/^is (.+)$/i, 'is not $1'],
    [/^are (.+)$/i, 'are not $1'],
    [/^was (.+)$/i, 'was not $1'],
    [/^were (.+)$/i, 'were not $1'],
    [/^has (.+)$/i, 'does not have $1'],
    [/^have (.+)$/i, 'do not have $1'],
    [/^does (.+)$/i, 'does not $1'],
    [/^do (.+)$/i, 'do not $1'],
    [/^can (.+)$/i, 'cannot $1'],
    [/^will (.+)$/i, 'will not $1'],
  ];
  for (const [regex, replacement] of patterns) {
    if (regex.test(p)) {
      const negated = p.replace(regex, replacement);
      return plural ? swapNumber(negated) : negated;
    }
  }
  return plural ? `do not ${baseVerb(p)}` : `does not ${baseVerb(p)}`;
}

export function capitalize(sentence: string): string {
  const trimmed = sentence.trim();
  if (!trimmed) return trimmed;
  return trimmed[0].toUpperCase() + trimmed.slice(1);
}

export function stripFinalPeriod(text: string): string {
  return text.trim().replace(/\.+$/, '');
}
