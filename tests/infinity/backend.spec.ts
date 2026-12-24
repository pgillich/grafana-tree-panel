import path from 'path';
import { expect, test } from '@playwright/test';
import { fieldNames, frameRows, framesFromDsQuery, SimpleFrame } from '../../src/infinity/frames';
import { evalInfinityBackend } from '../../src/infinity/infinityEmulator';
import { infinityPanelQueries, loadDashboard, loadPodListFixtures } from '../../src/infinity/testData';
import { INFINITY_PLUGIN_ID, InfinityQuery } from '../../src/infinity/types';
import { GrafanaApi, newGrafanaApi } from './grafanaApi';

// Runs queries in the real Infinity backend (Go, jsonata-go) with inline fixture data, so no Kubernetes cluster
// is needed. The example dashboard queries are compared to the emulator used by the Jest snapshot tests.

const repoRoot = path.resolve(__dirname, '../..');
const datasourceUid = process.env.INFINITY_INLINE_DS_UID || 'tree-panel-infinity-inline';
const datasource = { uid: datasourceUid, type: INFINITY_PLUGIN_ID };
const fixtures = loadPodListFixtures(repoRoot);
const exampleQueries = ['All Pods (tree).json', 'Namespace Pods (tree).json'].flatMap((file) =>
  infinityPanelQueries(loadDashboard(path.join(repoRoot, 'examples', file))).map((ref) => ({ ...ref, file }))
);

let api: GrafanaApi;

test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
  api = await newGrafanaApi();
  test.skip(!(await api.isPluginInstalled(INFINITY_PLUGIN_ID)), `${INFINITY_PLUGIN_ID} is not installed`);
  await api.ensureInfinityDatasource(datasourceUid, 'Infinity (tree-panel inline tests)', '');
});

test.afterAll(async () => {
  await api?.dispose();
});

async function runInline(query: InfinityQuery, json: unknown): Promise<SimpleFrame[]> {
  const response = await api.dsQuery([{ ...query, datasource, source: 'inline', data: JSON.stringify(json), url: '' }]);

  return framesFromDsQuery(response, query.refId);
}

for (const ref of exampleQueries) {
  for (const fixture of fixtures) {
    test(`example ${ref.file} / ${ref.title} / ${fixture.name}: Infinity backend = emulator`, async () => {
      const [infinityFrame] = await runInline(ref.query, fixture.json);
      const emulatedFrame = await evalInfinityBackend(fixture.json, ref.query);

      expect(infinityFrame.name).toBe(ref.refId);
      expect(fieldNames(infinityFrame)).toEqual(fieldNames(emulatedFrame));
      expect(frameRows(infinityFrame)).toEqual(frameRows(emulatedFrame));
    });
  }
}

test('plain path root selector (items.kubectl) with columns', async () => {
  const json = {
    items: [
      { metadata: { name: 'a' }, kubectl: { Status: 'Running' } },
      { metadata: { name: 'b' }, kubectl: { Status: 'Completed' } },
    ],
  };
  const query: InfinityQuery = {
    refId: 'A',
    type: 'json',
    source: 'inline',
    parser: 'backend',
    format: 'table',
    root_selector: 'items.kubectl',
    columns: [{ selector: 'Status', text: 'Status' }],
    computed_columns: [],
    filters: [],
  };

  const [frame] = await runInline(query, json);
  expect(frameRows(frame)).toEqual([{ Status: 'Running' }, { Status: 'Completed' }]);
});

// "API Logs" panel of the "Pod logs" dashboard: the Kubernetes pod log endpoint returns plain text
test('plain text response: JSON parser fails, CSV query returns one row per line', async () => {
  const log = '2026-12-23T10:00:00Z INFO started, port=80\n2026-12-23T10:00:01Z WARN slow "query"\nlast line';

  const jsonResponse = await api.dsQuery([
    {
      refId: 'A',
      datasource,
      type: 'json',
      source: 'inline',
      parser: 'backend',
      format: 'table',
      data: log,
      root_selector: '',
      columns: [],
    },
  ]);
  expect(jsonResponse.results.A.error).toBeTruthy();

  const csvQuery = {
    refId: 'A',
    datasource,
    type: 'csv',
    source: 'inline',
    parser: 'backend',
    format: 'table',
    data: log,
    csv_options: { delimiter: '\u0001', columns: 'line', relax_column_count: true },
    root_selector: '',
    columns: [],
  };
  const [frame] = framesFromDsQuery(await api.dsQuery([csvQuery]), 'A');
  expect(frame.fields.map((field) => field.name)).toEqual(['line']);
  expect(frame.fields[0].values).toEqual(log.split('\n'));
});
