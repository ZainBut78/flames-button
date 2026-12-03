/**
 * UK postcode helpers.
 *
 * A postcode such as "M14 5TQ" is made of:
 *   - area     "M"       (1–2 letters)
 *   - outward  "M14"     (area + district)
 *   - sector   "M14 5"   (outward + first digit of inward)
 *   - inward   "5TQ"
 *
 * Delivery zones are configured by outward code or sector; matching picks
 * the most specific one (sector beats outward beats area). "M1" must never
 * match "M14", so we compare whole parts, not raw string prefixes.
 */
const FULL = /^([A-Z]{1,2}[0-9][A-Z0-9]?) ?([0-9][A-Z]{2})$/
const GIR = 'GIR0AA'

export type ParsedPostcode = {
  /** Canonical form with a single space, e.g. "M14 5TQ". */
  normalised: string
  area: string
  outward: string
  sector: string
  inward: string
}

export function parsePostcode(input: string): ParsedPostcode | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (compact === GIR) {
    return { normalised: 'GIR 0AA', area: 'GIR', outward: 'GIR', sector: 'GIR 0', inward: '0AA' }
  }
  if (compact.length < 5 || compact.length > 7) return null
  const outward = compact.slice(0, -3)
  const inward = compact.slice(-3)
  const match = FULL.exec(`${outward} ${inward}`)
  if (!match) return null
  const area = /^[A-Z]+/.exec(outward)![0]
  return {
    normalised: `${outward} ${inward}`,
    area,
    outward,
    sector: `${outward} ${inward[0]}`,
    inward,
  }
}

export function isValidPostcode(input: string): boolean {
  return parsePostcode(input) !== null
}

/**
 * Normalise a zone prefix entered by an admin: "m14" → "M14", "m145" → "M14 5",
 * "M14 5" → "M14 5", "m" → "M". Returns null if it isn't an area, outward or sector.
 */
export function normaliseZonePrefix(input: string): string | null {
  const s = input.toUpperCase().trim().replace(/\s+/g, ' ')
  if (/^[A-Z]{1,2}$/.test(s)) return s
  if (/^[A-Z]{1,2}[0-9][A-Z0-9]?$/.test(s)) return s
  const sector = /^([A-Z]{1,2}[0-9][A-Z0-9]?) ?([0-9])$/.exec(s)
  if (sector) return `${sector[1]} ${sector[2]}`
  return null
}

/** Candidate zone prefixes for a postcode, most specific first. */
export function zoneCandidates(pc: ParsedPostcode): string[] {
  return [pc.sector, pc.outward, pc.area]
}

/** Pick the most specific matching zone, or null. */
export function matchZone<Z extends { postcodePrefix: string }>(pc: ParsedPostcode, zones: readonly Z[]): Z | null {
  for (const candidate of zoneCandidates(pc)) {
    const hit = zones.find((z) => z.postcodePrefix.toUpperCase() === candidate)
    if (hit) return hit
  }
  return null
}
