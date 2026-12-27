import { UnprocessableEntityException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

/** One failed rule on one field. `pointer` is a JSON Pointer (RFC 6901) into the request. */
export interface FieldError {
  pointer: string;
  rule: string;
  message: string;
}

/** Walks class-validator's nested error tree and flattens it: /items/0/qty, /contactPhone, ... */
export function flattenValidationErrors(
  errors: ValidationError[],
  parent = '',
): FieldError[] {
  return errors.flatMap((error) => {
    const pointer = `${parent}/${error.property}`;
    // A missing field would otherwise be reported by whichever rule happens to run first
    // (e.g. "maxLength"). Say what is really wrong: it is required.
    const own: FieldError[] =
      error.value === undefined && error.constraints
        ? [
            {
              pointer,
              rule: 'required',
              message: `${error.property} is required`,
            },
          ]
        : Object.entries(error.constraints ?? {}).map(([rule, message]) => ({
            pointer,
            rule,
            message,
          }));
    return [...own, ...flattenValidationErrors(error.children ?? [], pointer)];
  });
}

/** 422: the request is well-formed JSON but its CONTENT is not acceptable. Same envelope everywhere. */
export function validationFailed(
  errors: FieldError[],
): UnprocessableEntityException {
  return new UnprocessableEntityException({
    code: 'VALIDATION_FAILED',
    message: 'Validation failed',
    errors,
  });
}

/** For rules that need more than the DTO can express (e.g. "must be in the future"). */
export const singleFieldError = (
  pointer: string,
  rule: string,
  message: string,
) => validationFailed([{ pointer, rule, message }]);
