import { Transform } from 'class-transformer';
import { normaliseEtPhone } from './canonical-forms.js';

/** Trims surrounding whitespace on string inputs; leaves other types untouched. */
export const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/** Trims and lowercases (emails). */
export const NormalizeEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

/** Step 4 of the boundary pipeline ("normalise"): 09... becomes +251... BEFORE validation runs. */
export const NormalisePhone = () =>
  Transform(({ value }: { value: unknown }) => normaliseEtPhone(value));
