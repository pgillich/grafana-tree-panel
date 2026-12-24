import path from 'path';
import { DataFrame, FieldType } from '@grafana/data';
import { renderTree, treeOptions } from '../testUtils';
import { SimpleFrame } from './frames';
import { evalInfinityBackend } from './infinityEmulator';
import { infinityPanelQueries, loadDashboard, loadPodListFixtures } from './testData';

// Snapshots of the example dashboards: Infinity query (emulated) on the fixtures, rendered by the panel.
const repoRoot = path.resolve(__dirname, '../..');
const fixtures = loadPodListFixtures(repoRoot);
const examples = ['All Pods (tree).json', 'Namespace Pods (tree).json'].flatMap((file) =>
  infinityPanelQueries(loadDashboard(path.join(repoRoot, 'examples', file))).map((ref) => ({ ...ref, file }))
);

function toDataFrame(frame: SimpleFrame): DataFrame {
  return {
    name: frame.name,
    refId: frame.name,
    length: Math.max(0, ...frame.fields.map((field) => field.values.length)),
    fields: frame.fields.map((field) => ({
      name: field.name,
      type: field.type === 'number' ? FieldType.number : FieldType.string,
      values: field.values,
      config: {},
    })),
  };
}

describe('example dashboards', () => {
  it('have Infinity queries', () => {
    expect(examples).toHaveLength(4);
  });

  const cases = examples.flatMap((ref) =>
    fixtures.map((fixture) => [`${ref.file} / ${ref.title} / ${fixture.name}`, ref, fixture] as const)
  );

  it.each(cases)('%s', async (_name, ref, fixture) => {
    const infinityFrame = await evalInfinityBackend(fixture.json, ref.query);
    const lines = renderTree(treeOptions(ref.options), [toDataFrame(infinityFrame)]);

    expect(lines[0]).toBe(`${ref.options.rootName} (${fixture.json.items.length})`);
    expect(lines.join('\n')).not.toContain('undefined');
    expect(lines).toMatchSnapshot();
  });
});
