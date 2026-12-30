import { plainToInstance } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsString,
  Min,
  ValidateNested,
  validate,
} from 'class-validator';
import { Type } from 'class-transformer';
import { flattenValidationErrors } from './validation-errors.js';

class Item {
  @IsString() sku: string;
  @IsInt() @Min(1) qty: number;
}
class Order {
  @IsArray() @ValidateNested({ each: true }) @Type(() => Item) items: Item[];
}

describe('flattenValidationErrors', () => {
  it('produces JSON pointers into nested arrays, with the rule that failed', async () => {
    const order = plainToInstance(Order, {
      items: [
        { sku: 'doro', qty: 3 },
        { sku: 'tibs', qty: 0 },
      ],
    });
    const errors = flattenValidationErrors(await validate(order));
    expect(errors).toEqual([
      {
        pointer: '/items/1/qty',
        rule: 'min',
        message: 'qty must not be less than 1',
      },
    ]);
  });

  it('reports a missing field as "required", not as whichever rule ran first', async () => {
    const order = plainToInstance(Order, {});
    const errors = flattenValidationErrors(await validate(order));
    expect(errors).toEqual([
      { pointer: '/items', rule: 'required', message: 'items is required' },
    ]);
  });

  it('does not call a wrong value "required"', async () => {
    const order = plainToInstance(Order, { items: 'nope' });
    const [error] = flattenValidationErrors(await validate(order));
    expect(error.pointer).toBe('/items');
    expect(error.rule).not.toBe('required');
  });
});
