import type { PublishSkillCatalogueRequest, SkillCatalogueEntry } from './matching.models';

const trim = (value: string) =>
  value.replace(/^[\u0009-\u000d\u0085\p{Z}]+|[\u0009-\u000d\u0085\p{Z}]+$/gu, '');
const invalid = /[\p{Cc}\ud800-\udfff]/u;
const key = (value: string) =>
  [...value]
    .map((char) => {
      const upper = char.toUpperCase();
      return [...upper].length === 1 ? upper : char;
    })
    .join('');
const encoder = new TextEncoder();

function normalizedLabel(value: string): string | null {
  if (invalid.test(value)) return null;
  const normalized = trim(value.normalize('NFKC'));
  return normalized.length > 0 && normalized.length <= 100 ? normalized : null;
}

export function catalogueFingerprint(entries: readonly SkillCatalogueEntry[]): string {
  return JSON.stringify(entries);
}

export function validateCatalogue(
  expectedVersion: number,
  rawReason: string,
  entries: readonly SkillCatalogueEntry[],
): { errors: readonly string[]; request: PublishSkillCatalogueRequest | null } {
  const errors = new Set<string>();
  const reviewReason = trim(rawReason);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= 2147483647) {
    errors.add('Refresh to get a publishable catalogue version.');
  }
  if (rawReason.length > 1000 || reviewReason.length < 3 || invalid.test(rawReason)) {
    errors.add('Enter a review reason of 3–1,000 characters without control characters.');
  }
  if (entries.length < 1 || entries.length > 500)
    errors.add('Enter between 1 and 500 canonical skills.');
  const owners = new Map<string, number>();
  const canonicalKeys = new Set<string>();
  const normalized: SkillCatalogueEntry[] = [];
  entries.forEach((entry, index) => {
    const canonicalName = normalizedLabel(entry.canonicalName);
    if (!canonicalName) {
      errors.add(`Skill ${index + 1} needs a canonical name of at most 100 characters.`);
      return;
    }
    if (entry.synonyms.length > 50) errors.add(`Skill ${index + 1} can have at most 50 synonyms.`);
    const canonical = key(canonicalName);
    if (canonicalKeys.has(canonical)) errors.add(`Skill ${index + 1} duplicates a canonical name.`);
    canonicalKeys.add(canonical);
    const aliases = entry.synonyms.map(normalizedLabel);
    if (aliases.some((alias) => alias === null))
      errors.add(`Skill ${index + 1} has a blank or invalid synonym. Use at most 100 characters.`);
    const synonyms: string[] = [];
    const seen = new Set([canonical]);
    for (const alias of aliases.filter((item) => item !== null).sort()) {
      const aliasKey = key(alias);
      if (!seen.has(aliasKey)) synonyms.push(alias);
      seen.add(aliasKey);
    }
    for (const aliasKey of seen) {
      const owner = owners.get(aliasKey);
      if (owner !== undefined && owner !== index)
        errors.add(`Skill ${index + 1} shares an alias or name with another skill.`);
      owners.set(aliasKey, index);
    }
    normalized.push({ canonicalName, synonyms });
  });
  const rawBody = JSON.stringify({ expectedVersion, reviewReason: rawReason, entries });
  if (encoder.encode(rawBody).length > 524288)
    errors.add('The publication request exceeds 524,288 bytes.');
  const payload = JSON.stringify(normalized);
  if (
    encoder.encode(JSON.stringify({ expectedVersion, reviewReason, entries: normalized })).length >
    524288
  ) {
    errors.add('The publication request exceeds 524,288 bytes.');
  }
  let storedLength = payload.length;
  // The backend serializer escapes non-ASCII UTF-16 units and HTML-sensitive ASCII.
  for (const [token] of payload.matchAll(
    /\\(?:["\\]|u[0-9a-f]{4}|[bfnrt])|[^\x20-\x7e]|[&'+<>`]/gi,
  )) {
    if (token === '\\"') storedLength += 4;
    else if (token.length === 1) storedLength += 5;
  }
  if (storedLength > 262144) errors.add('The normalized catalogue exceeds 262,144 bytes.');
  return {
    errors: [...errors],
    request: errors.size ? null : { expectedVersion, reviewReason, entries: normalized },
  };
}
