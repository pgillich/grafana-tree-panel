// Plain (Grafana-independent) frame model, so the helpers can be shared by Jest and Playwright tests.

export interface SimpleField {
  name: string;
  type: string;
  values: unknown[];
}

export interface SimpleFrame {
  name: string;
  fields: SimpleField[];
}

export type FrameRow = Record<string, string>;

// Same stringification as TreePanel getRows().
export function treeValue(value: unknown): string {
  if (value === null || value === undefined) {
    return 'undefined';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  return String(value);
}

export function frameLength(frame: SimpleFrame): number {
  return frame.fields.reduce((max, field) => Math.max(max, field.values.length), 0);
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

// Go encoding/json: sorted map keys and HTML-safe escaping of <, >, &.
export function goJsonMarshal(value: unknown): string {
  return JSON.stringify(sortKeys(value)).replace(/[<>&\u2028\u2029]/g, (ch) => {
    return '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0');
  });
}

// Object values of a JSON API frame as the Infinity backend serializes them (Go json.Marshal).
export function withGoMarshaledObjects(frame: SimpleFrame): SimpleFrame {
  return {
    ...frame,
    fields: frame.fields.map((field) => ({
      ...field,
      values: field.values.map((value) => (value !== null && typeof value === 'object' ? goJsonMarshal(value) : value)),
    })),
  };
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as object)
        .sort()
        .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])])
    );
  }

  return value;
}

// Rewrites every JSON object/array embedded in a text with sorted keys, so texts produced by
// JS JSON.stringify (insertion order) and Go json.Marshal (sorted keys) become comparable.
export function canonicalizeEmbeddedJson(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '{' || ch === '[') {
      const close = ch === '{' ? '}' : ']';
      let replaced = false;
      for (let j = text.lastIndexOf(close); j > i; j = text.lastIndexOf(close, j - 1)) {
        try {
          const parsed = JSON.parse(text.slice(i, j + 1));
          out += canonicalJson(parsed);
          i = j + 1;
          replaced = true;
          break;
        } catch {
          // not a JSON document between i and j, try a shorter one
        }
      }
      if (replaced) {
        continue;
      }
    }
    out += ch;
    i++;
  }

  return out;
}

export interface RowOptions {
  canonical?: boolean;
  ignoreFields?: string[];
}

export function frameRows(frame: SimpleFrame, options: RowOptions = {}): FrameRow[] {
  const ignore = new Set(options.ignoreFields ?? []);
  const rows: FrameRow[] = [];
  for (let i = 0; i < frameLength(frame); i++) {
    const row: FrameRow = {};
    frame.fields
      .filter((field) => !ignore.has(field.name))
      .forEach((field) => {
        const text = treeValue(field.values[i]);
        row[field.name] = options.canonical ? canonicalizeEmbeddedJson(text) : text;
      });
    rows.push(row);
  }

  return rows;
}

export function fieldNames(frame: SimpleFrame): string[] {
  return frame.fields.map((field) => field.name).sort();
}

interface DsQueryFrame {
  schema?: { name?: string; refId?: string; fields?: Array<{ name: string; type?: string; config?: any }> };
  data?: { values?: unknown[][] };
}

// Converts a Grafana query response (dataplane JSON) of one refId into plain frames.
export function framesFromDsQuery(response: any, refId: string): SimpleFrame[] {
  const result = response?.results?.[refId];
  if (!result) {
    throw new Error(`No result for refId ${refId}`);
  }
  if (result.error) {
    throw new Error(result.error);
  }

  return (result.frames ?? []).map((frame: DsQueryFrame) => ({
    name: frame.schema?.name ?? refId,
    fields: (frame.schema?.fields ?? []).map((field, idx) => ({
      name: field.name,
      type: field.type ?? 'string',
      values: frame.data?.values?.[idx] ?? [],
    })),
  }));
}
