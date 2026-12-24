import jsonata from 'jsonata';
import { goJsonMarshal, SimpleField, SimpleFrame } from './frames';
import { InfinityQuery } from './types';

function gjsonGet(row: unknown, selector: string): unknown {
  const keys = selector.split(/(?<!\\)\./).map((key) => key.replace(/\\(.)/g, '$1'));
  let current: unknown = row;
  for (const key of keys) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }

  return current;
}

function isComplex(value: unknown): boolean {
  return value !== null && typeof value === 'object';
}

function toField(name: string, values: unknown[], type: string | undefined): SimpleField {
  if (values.some(isComplex)) {
    // gframer: object/array columns become JSON strings
    return {
      name,
      type: 'string',
      values: values.map((value) => (value === undefined || value === null ? null : goJsonMarshal(value))),
    };
  }
  if (type === 'string') {
    return {
      name,
      type: 'string',
      values: values.map((value) =>
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : null
      ),
    };
  }
  const defined = values.filter((value) => value !== undefined && value !== null);
  const detected = defined.length > 0 && defined.every((value) => typeof value === 'number') ? 'number' : 'string';

  return {
    name,
    type: type ?? detected,
    values: values.map((value) => (value === undefined ? null : value)),
  };
}

// Emulates the Infinity backend JSONata parser (jsonframer + gframer) with the JS JSONata engine.
// The JSONata engine of Infinity is github.com/xiatechs/jsonata-go, so engine differences are only
// covered by the live tests in tests/infinity.
export async function evalInfinityBackend(json: unknown, query: InfinityQuery): Promise<SimpleFrame> {
  const root = query.root_selector ? await jsonata(query.root_selector).evaluate(json) : json;
  const frame: SimpleFrame = { name: query.refId, fields: [] };

  // Infinity frames an undefined result (JSON null) as one null value, if there are no columns
  if ((root === undefined || root === null) && query.columns.length === 0) {
    return { ...frame, fields: [{ name: query.refId, type: 'string', values: [null] }] };
  }

  let rows: unknown[];
  if (Array.isArray(root)) {
    rows = [...root];
  } else if (root !== null && typeof root === 'object') {
    rows = [root];
  } else {
    rows = [];
  }

  if (query.columns.length > 0) {
    rows = rows
      .filter((row) => row !== null && typeof row === 'object' && !Array.isArray(row))
      .map((row) =>
        Object.fromEntries(query.columns.map((col) => [col.text || col.selector, gjsonGet(row, col.selector)]))
      );
  }
  if (rows.length === 0) {
    return frame;
  }

  if (rows.every((row) => row === null || typeof row !== 'object')) {
    frame.fields.push(toField(frame.name, rows, undefined));
    return frame;
  }

  const keys = [...new Set(rows.flatMap((row) => (isComplex(row) ? Object.keys(row as object) : [])))].sort();
  keys.forEach((key) => {
    const values = rows.map((row) => (isComplex(row) ? (row as Record<string, unknown>)[key] : undefined));
    const col = query.columns.find((c) => (c.text || c.selector) === key);
    frame.fields.push(toField(key, values, col?.type));
  });

  return frame;
}
