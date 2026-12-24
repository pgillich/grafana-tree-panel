import jsonata from 'jsonata';
import { SimpleField, SimpleFrame } from './frames';

// Query model of the deprecated "JSON API" datasource (marcusolsson-json-datasource 1.4.x).
export const JSON_API_PLUGIN_ID = 'marcusolsson-json-datasource';

export type JsonApiLanguage = 'jsonpath' | 'jsonata';

export interface JsonApiField {
  name?: string;
  jsonPath: string;
  type?: string;
  language?: JsonApiLanguage;
}

export interface JsonApiQuery {
  refId?: string;
  fields?: JsonApiField[];
  method?: string;
  urlPath?: string;
  queryParams?: string;
  params?: Array<[string, string]>;
  headers?: Array<[string, string]>;
  body?: string;
  cacheDurationSeconds?: number;
  jsonPath?: string;
  experimentalGroupByField?: string;
  experimentalMetricField?: string;
  experimentalVariableTextField?: string;
  experimentalVariableValueField?: string;
}

// JSON API binds every dashboard variable as a JSONata variable with an array value.
export type JsonataBindings = Record<string, unknown>;

// Converts the JSONPath subset used by typical JSON API queries to the equivalent JSONata path.
export function jsonPathToJsonata(path: string): string {
  const trimmed = path.trim();
  if (trimmed === '$') {
    return '$';
  }
  if (!trimmed.startsWith('$') || /\.\.|\?\(|@|\[\s*-?\d*\s*:/.test(trimmed)) {
    throw new Error(`Unsupported JSONPath expression: ${path}`);
  }

  return trimmed
    .replace(/^\$\.?/, '')
    .replace(/\[\*\]/g, '')
    .replace(/\[['"]([^'"]+)['"]\]/g, '.`$1`')
    .replace(/^\./, '');
}

export function jsonApiFieldNames(query: JsonApiQuery): string[] {
  const fields = activeFields(query);

  return fields.map((field, index) => {
    if (field.name) {
      return field.name;
    }
    if (field.language === 'jsonata') {
      return fields.length > 1 ? `result${index}` : 'result';
    }
    const segments = jsonPathToJsonata(field.jsonPath).split('.');
    return segments[segments.length - 1].replace(/`/g, '');
  });
}

export function activeFields(query: JsonApiQuery): JsonApiField[] {
  const fields = (query.fields ?? []).filter((field) => field.jsonPath);
  if (fields.length === 0 && query.jsonPath) {
    return [{ jsonPath: query.jsonPath }];
  }

  return fields;
}

function detectType(values: unknown[]): string {
  const defined = values.filter((value) => value !== null && value !== undefined);
  if (defined.length > 0 && defined.every((value) => typeof value === 'number')) {
    return 'number';
  }
  if (defined.length > 0 && defined.every((value) => typeof value === 'boolean')) {
    return 'boolean';
  }

  return 'string';
}

// Emulates JSON API DataSource.doRequest() after the HTTP response is received:
// every field is a separate expression on the whole response, results must have equal lengths.
export async function evalJsonApiQuery(
  json: unknown,
  query: JsonApiQuery,
  bindings: JsonataBindings = {}
): Promise<SimpleFrame> {
  const fields = activeFields(query);
  const names = jsonApiFieldNames(query);

  const frameFields: SimpleField[] = await Promise.all(
    fields.map(async (field, index) => {
      const expression = field.language === 'jsonata' ? field.jsonPath : jsonPathToJsonata(field.jsonPath);
      const result = await jsonata(expression).evaluate(json, bindings);
      const values: unknown[] = Array.isArray(result) ? [...result] : [result];

      return {
        name: names[index],
        type: field.type ?? detectType(values),
        values,
      };
    })
  );

  if (new Set(frameFields.map((field) => field.values.length)).size > 1) {
    throw new Error('Fields have different lengths');
  }

  return { name: query.refId ?? 'A', fields: frameFields };
}
