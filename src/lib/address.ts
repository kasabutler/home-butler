export type AddressInput = {
  street: string
  apt?: string
  city: string
  state: string
  zip: string
}

const SUFFIXES: Record<string, string> = {
  STREET: 'ST', AVENUE: 'AVE', AV: 'AVE', ROAD: 'RD', DRIVE: 'DR', LANE: 'LN',
  BOULEVARD: 'BLVD', COURT: 'CT', PLACE: 'PL', TERRACE: 'TER', CIRCLE: 'CIR',
  PARKWAY: 'PKWY', HIGHWAY: 'HWY', SQUARE: 'SQ', TRAIL: 'TRL', WAY: 'WAY',
}
const DIRECTIONS: Record<string, string> = {
  NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W',
  NORTHEAST: 'NE', NORTHWEST: 'NW', SOUTHEAST: 'SE', SOUTHWEST: 'SW',
}
const UNIT_WORDS = new Set(['APT', 'APARTMENT', 'UNIT', 'SUITE', 'STE', 'NO', 'NUMBER'])

function words(s: string) {
  return s
    .toUpperCase()
    .replace(/[.,#'"]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

export function normalizeStreet(street: string) {
  return words(street)
    .map((w) => SUFFIXES[w] ?? DIRECTIONS[w] ?? w)
    .join(' ')
}

export function normalizeApt(apt = '') {
  return words(apt)
    .filter((w) => !UNIT_WORDS.has(w))
    .join(' ')
}

export function normalizeZip(zip: string) {
  return (zip.match(/\d{5}/)?.[0] ?? zip.trim()).toUpperCase()
}

/**
 * Key used to decide whether two addresses are the same property:
 * standardized street + unit + 5-digit zip. City and state are left out because
 * the zip already pins them down and people spell cities differently.
 */
export function addressKey(a: AddressInput) {
  return [normalizeStreet(a.street), normalizeApt(a.apt), normalizeZip(a.zip)].join('|')
}

export function formatAddress(a: AddressInput) {
  const line1 = a.apt ? `${a.street}, ${a.apt}` : a.street
  return `${line1}, ${a.city}, ${a.state} ${a.zip}`
}
