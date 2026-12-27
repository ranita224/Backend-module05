/** Accepted on input: +2519XXXXXXXX or 09XXXXXXXX (Ethiopian mobile). */
const ET_MOBILE_INPUT = /^(?:\+251|0)(9\d{8})$/;
/** The ONE form we store and return. The database enforces the same pattern. */
export const CANONICAL_PHONE = /^\+2519\d{8}$/;

/**
 * "0911234567" -> "+251911234567". Anything that is not a clean Ethiopian mobile number is returned
 * unchanged, so validation (not this function) is what rejects "0911-234-567" or "".
 */
export function normaliseEtPhone(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const match = ET_MOBILE_INPUT.exec(value);
  return match ? `+251${match[1]}` : value;
}

/**
 * Canonical wire form for timestamps: ISO-8601 in UTC, always ending in Z.
 * No zone ("2028-03-15T14:00:00") would make the server guess its own time zone, and an offset
 * ("+03:00") would give the same instant two spellings. One spelling only.
 */
export const UTC_TIMESTAMP =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
