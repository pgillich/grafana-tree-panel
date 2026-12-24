import { activeFields, jsonApiFieldNames, JsonApiQuery, jsonPathToJsonata, JSON_API_PLUGIN_ID } from './jsonApi';
import { INFINITY_PLUGIN_ID, InfinityColumn, InfinityColumnType, InfinityKV, InfinityQuery } from './types';

export interface InfinityVariableQuery {
  refId: string;
  queryType: 'infinity';
  query: string;
  infinityQuery: InfinityQuery;
}

// columns: one shared JSONata base -> root_selector + column per field (the natural Infinity layout)
// zip: fields have different bases -> all expressions are evaluated in one JSONata block and zipped by index
export type ConversionMode = 'columns' | 'zip' | 'empty';

export interface QueryConversion {
  query: InfinityQuery;
  mode: ConversionMode;
  warnings: string[];
}

export interface ConvertOptions {
  // Dashboard variable names; JSONata references to them behave differently in Infinity.
  variableNames?: string[];
}

const keyPattern = /^([\s\S]*\S)\.\s*([A-Za-z_][A-Za-z0-9_]*|"(?:[^"\\]|\\.)*"|`[^`]*`)\s*$/;

// Splits a JSONata path like `<base>.key` into the base expression and the (unquoted) key.
export function splitFieldPath(expression: string): { base: string; key: string } | undefined {
  const match = keyPattern.exec(expression.trim());
  if (!match) {
    return undefined;
  }
  const [, base, rawKey] = match;
  let key = rawKey;
  if (rawKey.startsWith('"')) {
    key = JSON.parse(rawKey);
  } else if (rawKey.startsWith('`')) {
    key = rawKey.slice(1, -1);
  }

  return { base, key };
}

// Infinity column selectors are GJSON paths.
export function gjsonEscape(key: string): string {
  return key.replace(/[\\.*?|#@!=<>%]/g, (ch) => '\\' + ch);
}

function columnType(type: string | undefined): InfinityColumnType | undefined {
  switch (type) {
    case 'string':
    case 'number':
    case 'boolean':
      return type;
    case 'time':
      return 'timestamp';
    default:
      return undefined;
  }
}

function column(selector: string, text: string, type: string | undefined): InfinityColumn {
  const infinityType = columnType(type);
  return infinityType ? { selector, text, type: infinityType } : { selector, text };
}

function parseQueryParams(queryParams: string | undefined): InfinityKV[] {
  return [...new URLSearchParams((queryParams ?? '').replace(/^\?/, '')).entries()].map(([key, value]) => ({
    key,
    value,
  }));
}

export function findVariableReferences(expression: string, variableNames: string[]): string[] {
  return variableNames.filter((name) =>
    new RegExp(`\\$\\{?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`).test(expression)
  );
}

export function zipExpression(expressions: string[], names: string[]): string {
  const assignments = expressions.map((expression, index) => `  $tpField${index} := (${expression});`);
  const properties = names.map((name, index) => `${JSON.stringify(name)}: $tpField${index}[$i]`).join(', ');

  return ['(', ...assignments, `  $map([0..$count($tpField0)-1], function($i) { {${properties}} })`, ')'].join('\n');
}

export function convertJsonApiQuery(jsonApi: JsonApiQuery, options: ConvertOptions = {}): QueryConversion {
  const warnings: string[] = [];
  const fields = activeFields(jsonApi);
  const names = jsonApiFieldNames(jsonApi);
  const expressions = fields.map((field) => {
    if (field.language === 'jsonata') {
      return field.jsonPath;
    }
    const converted = jsonPathToJsonata(field.jsonPath);
    warnings.push(`JSONPath "${field.jsonPath}" converted to JSONata "${converted}"`);
    return converted;
  });

  const params: InfinityKV[] = [
    ...parseQueryParams(jsonApi.queryParams),
    ...(jsonApi.params ?? []).map(([key, value]) => ({ key, value })),
  ];
  const headers: InfinityKV[] = (jsonApi.headers ?? []).map(([key, value]) => ({ key, value }));
  const method = jsonApi.method === 'POST' ? 'POST' : 'GET';

  const query: InfinityQuery = {
    refId: jsonApi.refId ?? 'A',
    type: 'json',
    source: 'url',
    parser: 'backend',
    format: 'table',
    url: jsonApi.urlPath ?? '',
    url_options: {
      method,
      ...(params.length ? { params } : {}),
      ...(headers.length ? { headers } : {}),
      ...(method === 'POST'
        ? { data: jsonApi.body ?? '', body_type: 'raw', body_content_type: 'application/json' }
        : {}),
    },
    root_selector: '',
    columns: [],
    computed_columns: [],
    filters: [],
  };

  if (jsonApi.cacheDurationSeconds) {
    warnings.push(`cacheDurationSeconds=${jsonApi.cacheDurationSeconds} dropped: Infinity has no per-query cache`);
  }
  ['experimentalGroupByField', 'experimentalMetricField'].forEach((key) => {
    if ((jsonApi as any)[key]) {
      warnings.push(`${key} is not supported by Infinity`);
    }
  });
  expressions.forEach((expression, index) => {
    findVariableReferences(expression, options.variableNames ?? []).forEach((name) => {
      warnings.push(
        `field "${names[index]}" references dashboard variable $${name}: JSON API binds it as JSONata variable, Infinity interpolates it as text`
      );
    });
  });

  if (expressions.length === 0) {
    return { query, mode: 'empty', warnings };
  }

  const splits = expressions.map(splitFieldPath);
  const bases = new Set(splits.map((split) => split?.base));
  if (splits.every((split) => split !== undefined) && bases.size === 1) {
    query.root_selector = splits[0]!.base;
    query.columns = splits.map((split, index) => column(gjsonEscape(split!.key), names[index], fields[index].type));
    return { query, mode: 'columns', warnings };
  }

  query.root_selector = zipExpression(expressions, names);
  query.columns = names.map((name, index) => column(gjsonEscape(name), name, fields[index].type));

  return { query, mode: 'zip', warnings };
}

export function convertJsonApiVariableQuery(jsonApi: JsonApiQuery, options: ConvertOptions = {}) {
  const { query, mode, warnings } = convertJsonApiQuery({ refId: 'variable', ...jsonApi }, options);
  const textField = jsonApi.experimentalVariableTextField;
  const valueField = jsonApi.experimentalVariableValueField;
  // Infinity takes variable text/value from the __text/__value columns, else from the first column.
  query.columns = query.columns.map((col) => {
    if (textField && col.text === textField) {
      return { ...col, text: '__text' };
    }
    if (valueField && col.text === valueField) {
      return { ...col, text: '__value' };
    }
    return col;
  });
  const variableQuery: InfinityVariableQuery = {
    refId: 'variable',
    queryType: 'infinity',
    query: '',
    infinityQuery: query,
  };

  return { query: variableQuery, mode, warnings };
}

export interface DashboardConversionOptions {
  uid?: string;
  title?: string;
  // Replaces fixed (non-variable) datasource references.
  datasourceUid?: string;
}

export interface DashboardConversion {
  dashboard: any;
  warnings: string[];
  converted: number;
}

const exportLabelPrefix = 'grafana.app/export-';

function convertDataQuery(dataQuery: any, options: DashboardConversionOptions, convert: (spec: any) => any) {
  dataQuery.group = INFINITY_PLUGIN_ID;
  dataQuery.spec = convert(dataQuery.spec);
  if (dataQuery.labels) {
    Object.keys(dataQuery.labels)
      .filter((key) => key.startsWith(exportLabelPrefix))
      .forEach((key) => delete dataQuery.labels[key]);
    if (Object.keys(dataQuery.labels).length === 0) {
      delete dataQuery.labels;
    }
  }
  const dsName: string | undefined = dataQuery.datasource?.name;
  if (options.datasourceUid && dsName !== undefined && !dsName.startsWith('$')) {
    dataQuery.datasource = { name: options.datasourceUid };
  }
}

// Converts a dashboard.grafana.app/v2 Dashboard resource from JSON API to Infinity queries.
export function convertDashboardV2(source: any, options: DashboardConversionOptions = {}): DashboardConversion {
  const dashboard = JSON.parse(JSON.stringify(source));
  const warnings: string[] = [];
  let converted = 0;
  const spec = dashboard.spec ?? {};
  const variableNames: string[] = (spec.variables ?? []).map((variable: any) => variable.spec?.name).filter(Boolean);

  (spec.variables ?? []).forEach((variable: any) => {
    if (variable.kind === 'DatasourceVariable' && variable.spec?.pluginId === JSON_API_PLUGIN_ID) {
      variable.spec.pluginId = INFINITY_PLUGIN_ID;
      variable.spec.current = { text: '', value: '' };
      variable.spec.options = [];
      converted++;
    }
    const query = variable.spec?.query;
    if (variable.kind === 'QueryVariable' && query?.group === JSON_API_PLUGIN_ID) {
      convertDataQuery(query, options, (jsonApi) => {
        const result = convertJsonApiVariableQuery(jsonApi, { variableNames });
        result.warnings.forEach((warning) => warnings.push(`variable ${variable.spec.name}: ${warning}`));
        return result.query;
      });
      variable.spec.definition = query.spec.infinityQuery.root_selector;
      variable.spec.options = [];
      converted++;
    }
  });

  Object.entries(spec.elements ?? {}).forEach(([key, element]: [string, any]) => {
    (element.spec?.data?.spec?.queries ?? []).forEach((panelQuery: any) => {
      const dataQuery = panelQuery.spec?.query;
      if (dataQuery?.group !== JSON_API_PLUGIN_ID) {
        return;
      }
      const refId = panelQuery.spec.refId ?? 'A';
      convertDataQuery(dataQuery, options, (jsonApi) => {
        const result = convertJsonApiQuery({ ...jsonApi, refId }, { variableNames });
        result.warnings.forEach((warning) => warnings.push(`${key}/${refId}: ${warning}`));
        if (result.mode === 'zip') {
          warnings.push(`${key}/${refId}: fields have different JSONata bases, zipped into one root selector`);
        }
        const { refId: _refId, ...infinitySpec } = result.query;
        return infinitySpec;
      });
      converted++;
    });
  });

  if (options.uid) {
    dashboard.metadata = { name: options.uid, labels: dashboard.metadata?.labels ?? {}, annotations: {} };
  }
  if (options.title) {
    spec.title = options.title;
  }

  return { dashboard, warnings, converted };
}
