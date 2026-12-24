import fs from 'fs';
import jsonata from 'jsonata';
import { fireEvent } from '@testing-library/react';
import { DataFrame } from '@grafana/data';
import { TreeLevelOrderMode } from './types';
import { frame, renderPanel, renderTree, treeLines, treeOptions } from './testUtils';

const podRoot = `$map(items, function($v) {
  {
    "Namespace": $v.metadata.namespace,
    "App": $v.metadata.labels."app.kubernetes.io/name" ? $v.metadata.labels."app.kubernetes.io/name" : ($v.metadata.labels.app ? $v.metadata.labels.app : "-"),
    "Name": $v.metadata.name,
    "Image": $join($v.spec.containers.image, " "),
    "Status": $v.kubectl.Status,
    "State": $v.status.containerStatuses ? $string($v.status.containerStatuses.state) : "-"
  }
})`;

// Rows of a JSONata root selector as one frame, like the Infinity JSONata parser
async function loadFrame(name: string, path: string): Promise<DataFrame> {
  const result = await jsonata(podRoot).evaluate(JSON.parse(fs.readFileSync(path, 'utf8')));
  const records: Array<Record<string, unknown>> = result === undefined ? [] : Array.isArray(result) ? result : [result];
  const columns: Record<string, unknown[]> = {};
  records.forEach((record, idx) => {
    Object.entries(record).forEach(([key, value]) => {
      columns[key] = columns[key] ?? new Array(records.length).fill(null);
      columns[key][idx] = value;
    });
  });

  return frame(name, columns);
}

describe('TreePanel', () => {
  describe('fixtures', () => {
    it('one serie', async () => {
      const options = treeOptions({
        rootName: 'Pods',
        treeFields: '${Status}\n${Namespace}\n${App} ${Name}\n${Image} ${State}',
      });

      expect(renderTree(options, [await loadFrame('A', 'test/mongo.json')])).toMatchSnapshot();
    });

    it('two series with serie column', async () => {
      const options = treeOptions({
        rootName: 'Pods',
        serieColumn: 'Cluster',
        treeFields: '${Cluster}; ${Namespace}\n${App}\n(${Status}) ${Name} [${Image}]',
      });
      const series = [
        await loadFrame('redis', 'test/redis.json'),
        await loadFrame('rabbit', 'test/rabbitmq-system.json'),
      ];

      expect(renderTree(options, series)).toMatchSnapshot();
    });

    it('many statuses', async () => {
      const options = treeOptions({ rootName: 'Pods', treeFields: '${Status}\n${Name}' });

      expect(renderTree(options, [await loadFrame('A', 'test/longhorn-system.json')])).toMatchSnapshot();
    });
  });

  describe('templates and values', () => {
    const options = treeOptions({ rootName: 'Pods', treeFields: '${Namespace}\n${Name}' });

    it('keeps the text around the fields', () => {
      const series = [frame('A', { Name: ['a'], Status: ['Running'] })];

      expect(renderTree(treeOptions({ rootName: 'Pods', treeFields: '(${Status}) ${Name} [x]' }), series)).toEqual([
        'Pods (1)',
        ' (Running) a [x]',
      ]);
    });

    it('renders missing fields, null and undefined values as "undefined"', () => {
      const series = [frame('A', { Name: ['a', 'b', 'c'], Namespace: ['default', null, undefined] })];
      const missingOptions = treeOptions({ rootName: 'Pods', treeFields: '${Namespace}\n${Name} ${Missing}' });

      expect(renderTree(missingOptions, series)).toEqual([
        'Pods (3)',
        ' default (1)',
        '  a undefined',
        ' undefined (2)',
        '  b undefined',
        '  c undefined',
      ]);
    });

    it('renders numbers, booleans and objects as text', () => {
      const series = [frame('A', { Count: [2], Ok: [true], Obj: [{ a: 1 }] })];

      expect(renderTree(treeOptions({ rootName: 'R', treeFields: '${Count} ${Ok} ${Obj}' }), series)).toEqual([
        'R (1)',
        ' 2 true {"a":1}',
      ]);
    });

    it('keeps leaves with the same label', () => {
      const series = [frame('A', { Namespace: ['default', 'default', 'default'], Name: ['x', 'x', 'y'] })];

      expect(renderTree(options, series)).toEqual(['Pods (3)', ' default (3)', '  x', '  x', '  y']);
    });

    it('fails, if a field has the serie column name', () => {
      const { container } = renderPanel(treeOptions({ serieColumn: 'Name' }), [frame('A', { Name: ['a'] })]);

      expect(container.textContent).toContain('Field "Name" conflicts with the Serie column name');
      expect(container.querySelector('[role="tree"]')).toBeNull();
    });

    it('is independent of the field order', () => {
      const a = frame('A', { Namespace: ['default', 'kube-system'], Name: ['a', 'b'] });
      const b = frame('A', { Name: ['a', 'b'], Namespace: ['default', 'kube-system'] });

      expect(renderTree(options, [a])).toEqual(renderTree(options, [b]));
    });
  });

  describe('empty data', () => {
    const options = treeOptions({ rootName: 'Pods', treeFields: '${Namespace}\n${Name}' });

    it('frame without fields (Infinity, empty list)', () => {
      expect(renderTree(options, [frame('A', {})])).toEqual(['Pods (0)']);
    });

    it('frame with one undefined row (JSON API, empty list)', () => {
      expect(renderTree(options, [frame('A', { Namespace: [undefined], Name: [undefined] })])).toEqual(['Pods (0)']);
    });

    it('frame with one null value (Infinity without columns, empty list)', () => {
      expect(renderTree(options, [frame('A', { A: [null] })])).toEqual(['Pods (0)']);
    });

    it('no series', () => {
      const { container } = renderPanel(options, []);

      expect(container.querySelector('[role="tree"]')).toBeNull();
    });
  });

  describe('options', () => {
    const series = [
      frame('A', {
        Namespace: ['default', 'default', 'kube-system'],
        Name: ['b', 'a', 'c'],
        Status: ['Running', 'Error', 'Running'],
      }),
    ];
    const twoLevels = '${Namespace}\n${Name}';
    const threeLevels = '${Namespace}\n${Status}\n${Name}';

    it('showRoot=false shows the first level at the top', () => {
      expect(renderTree(treeOptions({ showRoot: false, treeFields: twoLevels }), series)).toEqual([
        'default (2)',
        ' a',
        ' b',
        'kube-system (1)',
        ' c',
      ]);
    });

    it('expandLevel counts the visible levels', () => {
      expect(renderTree(treeOptions({ rootName: 'Pods', expandLevel: 1, treeFields: threeLevels }), series)).toEqual([
        'Pods (3)',
        ' default (2)',
        ' kube-system (1)',
      ]);
      expect(renderTree(treeOptions({ showRoot: false, expandLevel: 1, treeFields: threeLevels }), series)).toEqual([
        'default (2)',
        ' Error (1)',
        ' Running (1)',
        'kube-system (1)',
        ' Running (1)',
      ]);
      expect(renderTree(treeOptions({ showRoot: false, expandLevel: 0, treeFields: threeLevels }), series)).toEqual([
        'default (2)',
        'kube-system (1)',
      ]);
    });

    it('showItemCount=false', () => {
      const options = treeOptions({ rootName: 'Pods', showItemCount: false, treeFields: twoLevels });

      expect(renderTree(options, series)).toEqual(['Pods', ' default', '  a', '  b', ' kube-system', '  c']);
    });

    it('descending order', () => {
      const options = treeOptions({ rootName: 'Pods', orderLevels: TreeLevelOrderMode.Desc, treeFields: twoLevels });

      expect(renderTree(options, series)).toEqual([
        'Pods (3)',
        ' kube-system (1)',
        '  c',
        ' default (2)',
        '  b',
        '  a',
      ]);
    });

    it('collapses and expands on click', () => {
      const { container } = renderPanel(treeOptions({ rootName: 'Pods', treeFields: twoLevels }), series);
      const label = [...container.querySelectorAll<HTMLElement>('.customTreeItemLabel')].find(
        (node) => node.textContent === 'default (2)'
      )!;

      fireEvent.click(label);
      expect(treeLines(container)).toEqual(['Pods (3)', ' default (2)', ' kube-system (1)', '  c']);
      fireEvent.click(label);
      expect(treeLines(container)).toHaveLength(6);
    });
  });
});
