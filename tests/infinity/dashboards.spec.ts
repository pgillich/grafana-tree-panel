import path from 'path';
import { expect, test } from '@grafana/plugin-e2e';
import { Locator } from '@playwright/test';
import { INFINITY_PLUGIN_ID } from '../../src/infinity/types';
import { frameRows, framesFromDsQuery } from '../../src/infinity/frames';
import { infinityPanelQueries, loadDashboard } from '../../src/infinity/testData';
import { GrafanaApi, interpolate, newGrafanaApi } from './grafanaApi';

// Live test of the example dashboards with Infinity + kubeproxy-ext (Kubernetes API with kubectl columns).
// Skipped, if the Infinity plugin is missing or kubeproxy-ext is not reachable from Grafana.

const repoRoot = path.resolve(__dirname, '../..');
const kubeproxyExtUrl = process.env.KUBEPROXY_EXT_URL || 'http://host.docker.internal:8003';
const datasourceUid = process.env.INFINITY_KUBE_DS_UID || 'tree-panel-infinity-kubeproxy-ext';
const keepDashboards = process.env.KEEP_TEST_DASHBOARDS === '1';
const cases: Array<{ file: string; vars: Record<string, string> }> = [
  { file: 'All Pods (tree).json', vars: {} },
  { file: 'Namespace Pods (tree).json', vars: { Namespace: process.env.TEST_NAMESPACE || 'default' } },
];

test.describe.configure({ mode: 'default', timeout: 180_000 });

for (const testCase of cases) {
  test.describe(testCase.file, () => {
    const example = loadDashboard(path.join(repoRoot, 'examples', testCase.file));
    const uid = `${example.metadata.name}-test`;
    const datasource = { uid: datasourceUid, type: INFINITY_PLUGIN_ID };
    let api: GrafanaApi;

    test.beforeAll(async () => {
      test.setTimeout(90_000);
      api = await newGrafanaApi();
      test.skip(!(await api.isPluginInstalled(INFINITY_PLUGIN_ID)), `${INFINITY_PLUGIN_ID} is not installed`);
      await api.ensureInfinityDatasource(datasourceUid, 'Infinity (kubeproxy-ext)', kubeproxyExtUrl);
      const probe = await api
        .dsQuery([{ ...namespacesQuery(), datasource }])
        .then((response) => framesFromDsQuery(response, 'variable'))
        .catch(() => []);
      test.skip(probe.length === 0, `kubeproxy-ext ${kubeproxyExtUrl} is not reachable`);
      await api.saveDashboardV2({
        metadata: { name: uid },
        spec: { ...example.spec, title: `${example.spec.title} (test)` },
      });
    });

    test.afterAll(async () => {
      if (api && !keepDashboards) {
        await api.deleteDashboardV2(uid);
      }
      await api?.dispose();
    });

    test('variable query returns the namespaces', async () => {
      const variable = (example.spec.variables ?? []).find((v: any) => v.kind === 'QueryVariable');
      test.skip(!variable, 'no query variable');

      const query = { ...variable.spec.query.spec.infinityQuery, datasource };
      const [frame] = framesFromDsQuery(await api.dsQuery([query]), query.refId);
      expect(frame.fields[0].values).toContain(testCase.vars.Namespace);
    });

    test('tree panels show the query data', async ({ gotoDashboardPage }) => {
      const refs = infinityPanelQueries(example).filter((ref) => ref.options.treeFields);
      const queryParams = new URLSearchParams({ 'var-datasource': datasourceUid });
      Object.entries(testCase.vars).forEach(([name, value]) => queryParams.set(`var-${name}`, value));

      // live data: retry until the API and the UI show the same state
      await expect(async () => {
        const dashboardPage = await gotoDashboardPage({ uid, queryParams });
        for (const ref of refs) {
          const query = { ...ref.query, url: interpolate(ref.query.url ?? '', testCase.vars), datasource };
          const frames = framesFromDsQuery(await api.dsQuery([query]), ref.refId);
          const levels: string[] = ref.options.treeFields.split('\n');
          const leafTemplate = levels[levels.length - 1];
          const expectedLeaves = frames
            .flatMap((frame) =>
              frameRows(frame).map((row) =>
                evalTemplate(leafTemplate, { ...row, [ref.options.serieColumn]: frame.name })
              )
            )
            .sort();

          const panel = dashboardPage.getPanelByTitle(ref.title).locator;
          await panel.scrollIntoViewIfNeeded();
          const lines = await readTree(panel);
          expect(lines[0], ref.title).toBe(`${ref.options.rootName} (${expectedLeaves.length})`);
          const leaves = lines.filter((line) => line.length - line.trimStart().length === levels.length);
          expect(leaves.map((line) => line.trimStart()).sort(), ref.title).toEqual(expectedLeaves);
          expect(lines.join('\n'), ref.title).not.toContain('undefined');
        }
      }).toPass({ timeout: 120_000 });
    });
  });
}

function namespacesQuery() {
  return {
    refId: 'variable',
    type: 'json',
    source: 'url',
    parser: 'backend',
    format: 'table',
    url: '/api/v1/namespaces',
    url_options: { method: 'GET' },
    root_selector: 'items.metadata.name',
    columns: [],
  };
}

// Same template syntax as the panel: ${field}
function evalTemplate(template: string, row: Record<string, string>): string {
  return template.replace(/\$\{(.*?)\}/g, (_match, name: string) => row[name] ?? 'undefined');
}

async function readTree(panel: Locator): Promise<string[]> {
  await expect(panel.getByRole('tree')).toBeVisible();

  return panel.locator('.customTreeItem').evaluateAll((nodes) =>
    nodes.map((node) => {
      let depth = 0;
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (parent.classList.contains('customTreeItem')) {
          depth++;
        }
      }
      const label = node.querySelector(':scope > div > .customTreeItemLabel')?.textContent ?? '';
      return ' '.repeat(depth) + label;
    })
  );
}
