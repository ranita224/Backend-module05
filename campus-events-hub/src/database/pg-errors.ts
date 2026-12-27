import { QueryFailedError } from 'typeorm';

/** PostgreSQL error codes we turn into friendly HTTP errors. */
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

const codeOf = (error: unknown): string | undefined =>
  error instanceof QueryFailedError
    ? (error.driverError as { code?: string } | undefined)?.code
    : undefined;

export const isUniqueViolation = (error: unknown): boolean =>
  codeOf(error) === UNIQUE_VIOLATION;
export const isCheckViolation = (error: unknown): boolean =>
  codeOf(error) === CHECK_VIOLATION;

/** Name of the constraint that was violated (e.g. 'seats_within_capacity'), if the driver reports it. */
export const violatedConstraint = (error: unknown): string | undefined =>
  error instanceof QueryFailedError
    ? (error.driverError as { constraint?: string } | undefined)?.constraint
    : undefined;
