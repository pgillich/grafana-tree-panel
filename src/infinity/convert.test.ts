import path from 'path';
import {
  convertDashboardV2,
  convertJsonApiQuery,
  convertJsonApiVariableQuery,
  findVariableReferences,
  gjsonEscape,
  splitFieldPath,
  zipExpression,
} from './convert';
import { jsonPathToJsonata, JSON_API_PLUGIN_ID } from './jsonApi';
import { INFINITY_PLUGIN_ID } from './types';
import { jsonApiPanelQueries, loadDashboard, variableNames } from './testData';

const exampleDashboards = ['All Pods (tree).json', 'Namespace Pods (tree).json'].map((file) => ({
  file,
  dashboard: loadDashboard(path.join(__dirname, 'testdata', `JSON API ${file}`)),
}));

describe('JSONPath to JSONata', () => {
  it.each([
    ['$', '$'],
    ['$.items[*].metadata.name', 'items.metadata.name'],
    ['$.items[0].metadata.name', 'items[0].metadata.name'],
    ["$.metadata.labels['app.kubernetes.io/name']", 'metadata.labels.`app.kubernetes.io/name`'],
  ])('%s -> %s', (jsonPath, expected) => {
    expect(jsonPathToJsonata(jsonPath)).toBe(expected);
  });

  it.each(['$..name', '$.items[?(@.kind=="Pod")]', '$.items[0:2]', 'items'])('rejects %s', (jsonPath) => {
    expect(() => jsonPathToJsonata(jsonPath)).toThrow('Unsupported JSONPath');
  });
});

describe('splitFieldPath', () => {
  it('splits the property access after a $map() call', () => {
    expect(splitFieldPath('$map(items, function($v) {{"name": $v.metadata.name}}).name')).toEqual({
      base: '$map(items, function($v) {{"name": $v.metadata.name}})',
      key: 'name',
    });
  });

  it('splits plain paths and quoted keys', () => {
    expect(splitFieldPath('items.kubectl.Status')).toEqual({ base: 'items.kubectl', key: 'Status' });
    expect(splitFieldPath('items."app.kubernetes.io/name"')).toEqual({ base: 'items', key: 'app.kubernetes.io/name' });
    expect(splitFieldPath('items.`x y`')).toEqual({ base: 'items', key: 'x y' });
  });

  it('returns undefined when there is no trailing property', () => {
    expect(splitFieldPath('$count(items)')).toBeUndefined();
    expect(splitFieldPath('items')).toBeUndefined();
  });

  it('escapes GJSON special characters in column selectors', () => {
    expect(gjsonEscape('app.kubernetes.io/name')).toBe('app\\.kubernetes\\.io/name');
    expect(gjsonEscape('a*b?c')).toBe('a\\*b\\?c');
  });
});

describe('convertJsonApiQuery', () => {
  describe.each(exampleDashboards)('$file', ({ dashboard }) => {
    const refs = jsonApiPanelQueries(dashboard);

    it('has JSON API queries', () => {
      expect(refs.length).toBeGreaterThan(0);
    });

    it.each(refs.map((ref) => [ref.panelKey, ref]))('%s converts to root selector + columns', (_key, ref) => {
      const { query, mode, warnings } = convertJsonApiQuery(ref.query, { variableNames: variableNames(dashboard) });

      expect(mode).toBe('columns');
      expect(query).toMatchObject({
        refId: ref.refId,
        type: 'json',
        source: 'url',
        parser: 'backend',
        format: 'table',
        url: ref.query.urlPath,
        url_options: { method: 'GET' },
      });
      expect(query.root_selector.startsWith('$map(items, function($v)')).toBe(true);
      expect(query.columns.map((col) => col.text)).toEqual(ref.query.fields!.map((field) => field.name));
      ref.query.fields!.forEach((field) => {
        expect(field.jsonPath).toBe(
          `${query.root_selector}.${query.columns.find((c) => c.text === field.name)!.selector}`
        );
      });
      expect(warnings).toContain('cacheDurationSeconds=300 dropped: Infinity has no per-query cache');
    });
  });

  it('zips fields with different JSONata bases into one root selector', () => {
    const { query, mode } = convertJsonApiQuery({
      refId: 'A',
      urlPath: '/api/v1/pods',
      fields: [
        { name: 'Name', language: 'jsonata', jsonPath: '$map(items, function($v) {{"name": $v.metadata.name}}).name' },
        {
          name: 'Ready',
          language: 'jsonata',
          jsonPath: '$map(items, function($v) {{"ready": $v.kubectl.Ready}}).ready',
        },
        { name: 'Count', language: 'jsonata', jsonPath: '$count(items)' },
      ],
    });

    expect(mode).toBe('zip');
    expect(query.root_selector).toBe(
      zipExpression(
        [
          '$map(items, function($v) {{"name": $v.metadata.name}}).name',
          '$map(items, function($v) {{"ready": $v.kubectl.Ready}}).ready',
          '$count(items)',
        ],
        ['Name', 'Ready', 'Count']
      )
    );
    expect(query.columns).toEqual([
      { selector: 'Name', text: 'Name' },
      { selector: 'Ready', text: 'Ready' },
      { selector: 'Count', text: 'Count' },
    ]);
  });

  it('maps field types to Infinity column types', () => {
    const { query } = convertJsonApiQuery({
      fields: [
        { name: 's', language: 'jsonata', jsonPath: 'items.s', type: 'string' },
        { name: 'n', language: 'jsonata', jsonPath: 'items.n', type: 'number' },
        { name: 't', language: 'jsonata', jsonPath: 'items.t', type: 'time' },
        { name: 'b', language: 'jsonata', jsonPath: 'items.b', type: 'boolean' },
        { name: 'auto', language: 'jsonata', jsonPath: 'items.auto' },
      ],
    });

    expect(query.columns.map((col) => col.type)).toEqual(['string', 'number', 'timestamp', 'boolean', undefined]);
  });

  it('uses JSON API default field names', () => {
    expect(convertJsonApiQuery({ fields: [{ language: 'jsonata', jsonPath: 'items.a' }] }).query.columns[0].text).toBe(
      'result'
    );
    expect(
      convertJsonApiQuery({
        fields: [
          { language: 'jsonata', jsonPath: 'items.a' },
          { language: 'jsonata', jsonPath: 'items.b' },
        ],
      }).query.columns.map((col) => col.text)
    ).toEqual(['result0', 'result1']);
    expect(convertJsonApiQuery({ fields: [{ jsonPath: '$.items[*].metadata.name' }] }).query.columns[0].text).toBe(
      'name'
    );
  });

  it('converts query params, headers and POST body', () => {
    const { query } = convertJsonApiQuery({
      urlPath: '/api/v1/pods',
      queryParams: 'limit=10&labelSelector=app%3Dx',
      params: [['watch', 'false']],
      headers: [['Accept', 'application/json']],
      method: 'POST',
      body: '{"a":1}',
      fields: [{ language: 'jsonata', jsonPath: 'items.a' }],
    });

    expect(query.url_options).toEqual({
      method: 'POST',
      params: [
        { key: 'limit', value: '10' },
        { key: 'labelSelector', value: 'app=x' },
        { key: 'watch', value: 'false' },
      ],
      headers: [{ key: 'Accept', value: 'application/json' }],
      data: '{"a":1}',
      body_type: 'raw',
      body_content_type: 'application/json',
    });
  });

  it('warns about dashboard variables used as JSONata variables', () => {
    const { warnings } = convertJsonApiQuery(
      { fields: [{ name: 'x', language: 'jsonata', jsonPath: 'items[metadata.namespace in $Namespace].x' }] },
      { variableNames: ['Namespace', 'datasource'] }
    );

    expect(warnings).toEqual([
      'field "x" references dashboard variable $Namespace: JSON API binds it as JSONata variable, Infinity interpolates it as text',
    ]);
    expect(findVariableReferences('$map(items, function($v) {{"a": ${Namespace}}})', ['Namespace', 'v'])).toEqual([
      'Namespace',
      'v',
    ]);
    expect(findVariableReferences('$Namespaces', ['Namespace'])).toEqual([]);
  });

  it('warns about unsupported experimental options', () => {
    const { warnings } = convertJsonApiQuery({
      fields: [{ language: 'jsonata', jsonPath: 'items.a' }],
      experimentalGroupByField: 'a',
    });

    expect(warnings).toEqual(['experimentalGroupByField is not supported by Infinity']);
  });
});

describe('convertJsonApiVariableQuery', () => {
  it('converts the Namespace variable of the example dashboard', () => {
    const dashboard = exampleDashboards.find((d) => d.file === 'Namespace Pods (tree).json')!.dashboard;
    const variable = dashboard.spec.variables.find((v: any) => v.spec.name === 'Namespace');
    const { query, mode } = convertJsonApiVariableQuery(variable.spec.query.spec);

    expect(mode).toBe('columns');
    expect(query).toMatchObject({
      queryType: 'infinity',
      refId: 'variable',
      infinityQuery: {
        url: '/api/v1/namespaces',
        root_selector: 'items.metadata',
        columns: [{ selector: 'name', text: 'name' }],
      },
    });
  });

  it('maps experimental text/value fields to __text/__value', () => {
    const { query } = convertJsonApiVariableQuery({
      fields: [
        { name: 'label', language: 'jsonata', jsonPath: 'items.label' },
        { name: 'id', language: 'jsonata', jsonPath: 'items.id' },
      ],
      experimentalVariableTextField: 'label',
      experimentalVariableValueField: 'id',
    });

    expect(query.infinityQuery.columns.map((col) => col.text)).toEqual(['__text', '__value']);
  });
});

describe('convertDashboardV2', () => {
  it.each(exampleDashboards)('$file has no JSON API reference after conversion', ({ dashboard }) => {
    const { dashboard: converted, converted: count } = convertDashboardV2(dashboard, {
      uid: 'test-uid',
      title: 'Converted',
    });
    const text = JSON.stringify(converted);

    expect(count).toBeGreaterThan(0);
    expect(text).not.toContain(JSON_API_PLUGIN_ID);
    expect(text).toContain(INFINITY_PLUGIN_ID);
    expect(converted.metadata.name).toBe('test-uid');
    expect(converted.spec.title).toBe('Converted');
    expect(dashboard.spec.title).not.toBe('Converted');
  });

  it.each(exampleDashboards)('$file keeps panel options and datasource variable references', ({ dashboard }) => {
    const { dashboard: converted } = convertDashboardV2(dashboard);

    Object.entries(dashboard.spec.elements).forEach(([key, element]: [string, any]) => {
      const convertedElement = converted.spec.elements[key];
      expect(convertedElement.spec.vizConfig).toEqual(element.spec.vizConfig);
      convertedElement.spec.data.spec.queries.forEach((q: any, idx: number) => {
        expect(q.spec.refId).toBe(element.spec.data.spec.queries[idx].spec.refId);
        expect(q.spec.query.datasource).toEqual({ name: '${datasource}' });
        expect(q.spec.query.spec.refId).toBeUndefined();
        expect(q.spec.query.spec.parser).toBe('backend');
      });
    });
    const dsVariable = converted.spec.variables.find((v: any) => v.kind === 'DatasourceVariable');
    expect(dsVariable.spec.pluginId).toBe(INFINITY_PLUGIN_ID);
  });

  it('leaves other datasources (Loki) untouched, like in the "Pod logs" dashboard', () => {
    const lokiQuery = {
      kind: 'DataQuery',
      group: 'loki',
      version: 'v0',
      datasource: { name: '${datasourceLoki}' },
      // JSON API leftovers in a Loki query must not trigger a conversion
      spec: { expr: '{namespace="${Namespace}", pod="${Pod}"}', fields: [{ jsonPath: '' }], urlPath: '' },
    };
    const panel = (group: string, query: any) => ({
      kind: 'Panel',
      spec: {
        title: group,
        vizConfig: { kind: 'VizConfig', group, spec: { options: {} } },
        data: { kind: 'QueryGroup', spec: { queries: [{ kind: 'PanelQuery', spec: { refId: 'A', query } }] } },
      },
    });
    const dashboard = {
      apiVersion: 'dashboard.grafana.app/v2',
      kind: 'Dashboard',
      metadata: { name: 'pod-logs' },
      spec: {
        title: 'Pod logs',
        variables: [
          { kind: 'DatasourceVariable', spec: { name: 'datasourceLoki', pluginId: 'loki' } },
          { kind: 'DatasourceVariable', spec: { name: 'datasource', pluginId: JSON_API_PLUGIN_ID } },
        ],
        elements: {
          'panel-2': panel('logs', lokiQuery),
          'panel-3': panel('table', {
            kind: 'DataQuery',
            group: JSON_API_PLUGIN_ID,
            datasource: { name: '${datasource}' },
            spec: {
              urlPath: '/api/v1/namespaces/${Namespace}/pods/${Pod}/log?container=${Container}',
              fields: [{ jsonPath: '$', language: 'jsonata', name: 'line', type: 'string' }],
            },
          }),
        },
      },
    };

    const { dashboard: converted, converted: count } = convertDashboardV2(dashboard);

    expect(count).toBe(2);
    expect(converted.spec.elements['panel-2']).toEqual(dashboard.spec.elements['panel-2']);
    expect(converted.spec.variables[0]).toEqual(dashboard.spec.variables[0]);
    // a "$" root has no column split: it is zipped, but the plain text log response needs a CSV query in Infinity
    expect(converted.spec.elements['panel-3'].spec.data.spec.queries[0].spec.query.spec.root_selector).toContain(
      '$tpField0 := ($)'
    );
  });

  it('replaces fixed datasource references only', () => {
    const dashboard = JSON.parse(JSON.stringify(exampleDashboards[0].dashboard));
    const element: any = Object.values(dashboard.spec.elements)[0];
    element.spec.data.spec.queries[0].spec.query.datasource = { name: 'bg84nor9m0qgwd' };

    const { dashboard: converted } = convertDashboardV2(dashboard, { datasourceUid: 'infinity' });
    const queries = Object.values(converted.spec.elements).map((e: any) => e.spec.data.spec.queries[0].spec.query);

    expect(queries.map((q: any) => q.datasource.name)).toEqual(['infinity', '${datasource}']);
  });
});
