import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normaliseEtPhone } from '../src/common/canonical-forms.js';
import { flattenValidationErrors } from '../src/common/validation-errors.js';
import { CreateEventDto } from '../src/events/dto/create-event.dto.js';

/**
 * Day 76 data pack: proves the hand-written files hold together.
 *   event.json + event.schema.json   -> a valid payload and its contract
 *   bad-1/2/3.json                   -> each breaks EXACTLY ONE rule
 *   events.csv <-> events.json       -> a faithful, lossless conversion
 * It also checks that the JSON Schema and the real NestJS DTO agree.
 */
const dir = join(process.cwd(), 'data-pack');
const read = (name: string) => readFileSync(join(dir, name), 'utf8');
const json = (name: string) => JSON.parse(read(name));

const addFormats =
  addFormatsModule as unknown as typeof addFormatsModule.default;
const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  allowUnionTypes: true,
});
addFormats(ajv);
const validateSchema = ajv.compile(json('event.schema.json'));

const dtoErrors = async (payload: unknown) =>
  flattenValidationErrors(
    await validate(plainToInstance(CreateEventDto, payload), {
      whitelist: true,
      forbidNonWhitelisted: true,
      stopAtFirstError: true,
    }),
  );

describe('order of the contract: event.json against event.schema.json', () => {
  it('accepts event.json', () => {
    expect(
      validateSchema(json('event.json')),
      JSON.stringify(validateSchema.errors),
    ).toBe(true);
  });

  it('uses every canonical form: santim integer, UTC "Z" timestamp, +251 phone', () => {
    const event = json('event.json');
    expect(Number.isInteger(event.ticketPriceSantim)).toBe(true);
    expect(event.startsAt).toMatch(/Z$/);
    expect(event.contactPhone).toMatch(/^\+2519\d{8}$/);
  });
});

describe('the three bad payloads: each fails for the predicted reason and no other', () => {
  const predictions = [
    {
      file: 'bad-1.json',
      pointer: '/contactPhone',
      keyword: 'pattern',
      dtoRule: 'matches',
    },
    {
      file: 'bad-2.json',
      pointer: '/ticketPriceSantim',
      keyword: 'type',
      dtoRule: 'isInt',
    },
    {
      file: 'bad-3.json',
      pointer: '',
      keyword: 'additionalProperties',
      dtoRule: 'whitelistValidation',
    },
  ];

  it.each(predictions)(
    '$file -> $keyword at "$pointer"',
    async ({ file, pointer, keyword, dtoRule }) => {
      const payload = json(file);

      // 1) JSON Schema: exactly one error, the one we predicted
      expect(validateSchema(payload)).toBe(false);
      expect(validateSchema.errors).toHaveLength(1);
      expect(validateSchema.errors![0]).toMatchObject({
        instancePath: pointer,
        keyword,
      });

      // 2) The real API (class-validator) rejects it too, with one error
      const errors = await dtoErrors(payload);
      expect(errors).toHaveLength(1);
      expect(errors[0].rule).toBe(dtoRule);
    },
  );

  it('bad-3: the schema names the extra property, the API points at it', async () => {
    expect(validateSchema.errors).toBeDefined();
    validateSchema(json('bad-3.json'));
    expect(validateSchema.errors![0].params).toEqual({
      additionalProperty: 'status',
    });
    expect((await dtoErrors(json('bad-3.json')))[0].pointer).toBe('/status');
  });
});

describe('schema and API agree', () => {
  const sample = json('event.json');
  const cases: [string, Record<string, unknown>, boolean][] = [
    ['null phone is a valid statement', { contactPhone: null }, true],
    ['empty-string phone is NOT null', { contactPhone: '' }, false],
    [
      '09 local phone is accepted (normalised later)',
      { contactPhone: '0911234567' },
      true,
    ],
    ['date without Z is ambiguous', { startsAt: '2028-03-15T14:00:00' }, false],
    [
      'an offset is a second spelling of one instant',
      { startsAt: '2028-03-15T14:00:00+03:00' },
      false,
    ],
    ['date in day-first format', { startsAt: '15/03/2028 14:00' }, false],
    ['price as a numeric string', { ticketPriceSantim: '15000' }, false],
    ['capacity zero', { capacity: 0 }, false],
    ['unknown category', { category: 'cooking' }, false],
    ['free event (price 0)', { ticketPriceSantim: 0 }, true],
  ];

  it.each(cases)('%s', async (_name, override, valid) => {
    const payload = { ...sample, ...override };
    expect(validateSchema(payload)).toBe(valid);
    expect((await dtoErrors(payload)).length === 0).toBe(valid);
  });
});

describe('events.csv <-> events.json', () => {
  const csvText = read('events.csv');
  const rows: Record<string, string>[] = parse(csvText, {
    columns: true,
    bom: true,
    skip_empty_lines: true,
  });

  it('has at least six rows, a comma field, a quote field and a newline field', () => {
    expect(rows.length).toBeGreaterThanOrEqual(6);
    expect(rows.some((r) => r.location.includes(','))).toBe(true);
    expect(rows.some((r) => r.title.includes('"'))).toBe(true);
    expect(rows.some((r) => r.location.includes('\n'))).toBe(true);
  });

  it('survives a round trip: export, quote, re-read, fields intact', () => {
    const exported = stringify(rows, {
      header: true,
      record_delimiter: 'windows',
    });
    const reread = parse(exported, { columns: true, skip_empty_lines: true });
    expect(reread).toEqual(rows);
  });

  it('keeps Amharic text intact (UTF-8)', () => {
    expect(rows.some((r) => /[\u1200-\u137F]/.test(r.title))).toBe(true);
    expect(
      Buffer.from(
        rows.find((r) => /[\u1200-\u137F]/.test(r.title))!.title,
        'utf8',
      ).length,
    ).toBeGreaterThan(
      [...rows.find((r) => /[\u1200-\u137F]/.test(r.title))!.title].length * 2,
    ); // ~3 bytes per Amharic character
  });

  it('handles LF and CRLF line endings the same way (no trailing \\r in the last field)', () => {
    const lf = csvText.replace(/\r\n/g, '\n');
    const parsed: Record<string, string>[] = parse(lf, {
      columns: true,
      skip_empty_lines: true,
    });
    expect(parsed.map((r) => r.contact_phone)).toEqual(
      rows.map((r) => r.contact_phone),
    );
    expect(parsed.every((r) => !r.contact_phone.endsWith('\r'))).toBe(true);
  });

  it('shows the BOM trap: without bom:true the first header is garbage', () => {
    const withBom = `\uFEFF${csvText}`;
    const naive: Record<string, string>[] = parse(withBom, {
      columns: true,
      skip_empty_lines: true,
    });
    expect(Object.keys(naive[0])[0]).toBe('\uFEFFtitle'); // looks like "title", but lookups on "title" fail
    const careful: Record<string, string>[] = parse(withBom, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
    });
    expect(Object.keys(careful[0])[0]).toBe('title');
  });

  it('events.json is exactly the deliberate conversion of events.csv', () => {
    const doc = json('events.json');
    const converted = rows.map((r) => ({
      title: r.title,
      description: r.description,
      category: r.category,
      location: r.location,
      startsAt: r.starts_at,
      capacity: Number(r.capacity), // text -> integer, on purpose
      ticketPriceSantim: Number(r.ticket_price_santim),
      contactPhone:
        r.contact_phone === '' ? null : normaliseEtPhone(r.contact_phone), // empty -> null
    }));
    expect(doc.events).toEqual(converted);
  });

  it('states what an empty field became, and why', () => {
    const { _conversion } = json('events.json');
    expect(_conversion.emptyField).toBe('null');
    expect(_conversion.why).toMatch(/null/);
  });

  it('every converted event is a valid CreateEventRequest (ready for bulk import)', async () => {
    for (const event of json('events.json').events) {
      expect(validateSchema(event), JSON.stringify(validateSchema.errors)).toBe(
        true,
      );
      expect(await dtoErrors(event)).toEqual([]);
    }
  });
});
