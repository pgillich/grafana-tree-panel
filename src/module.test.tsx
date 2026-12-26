import React from 'react';
import { render } from '@testing-library/react';
import fs from 'fs';
import jsonata from 'jsonata';
import {
  FieldConfigSource,
  PanelData,
  PanelProps,
  TimeRange,
  LoadingState,
  EventBus,
  ScopedVars,
  AbsoluteTimeRange,
  FieldType,
  Field,
} from '@grafana/data';
import { TreeFileldTemplateEngine, TreeLevelOrderMode, TreeOptions } from './types';
import { TreePanel, Props, idSep } from './TreePanel';

const panelPropsDefault: PanelProps = {
  id: 1,
  timeRange: {} as TimeRange,
  timeZone: '',
  transparent: false,
  renderCounter: 0,
  title: 'TreePanel',
  data: {} as PanelData,
  options: {},
  width: 800,
  height: 600,
  fieldConfig: {} as FieldConfigSource,
  eventBus: {} as EventBus,
  onOptionsChange: function (options: any): void {},
  onFieldConfigChange: function (config: FieldConfigSource<any>): void {},
  replaceVariables: function (value: string, scopedVars?: ScopedVars, format?: string | Function): string {
    return value;
  },
  onChangeTimeRange: function (timeRange: AbsoluteTimeRange): void {},
};

const enableConsoleLog = false;

const optionsDefault = {
  treeFieldTemplateEngine: TreeFileldTemplateEngine.Simple,
  treeFields: 'MUST_BE_SET',
  rootName: 'Pods',
  serieColumn: 'cluster',
  showItemCount: true,
  orderLevels: TreeLevelOrderMode.Asc,
  expandLevel: 100,
  enableConsoleLog: enableConsoleLog,
} as TreeOptions;

const podJsonata =
  '$map(items, function($v) {{"rawPod": $v, "namespace": $v.metadata.namespace, "name": $v.metadata.name, "appName": $v.metadata.labels."app.kubernetes.io/name" ? $v.metadata.labels."app.kubernetes.io/name" : ($v.metadata.labels."app" ? $v.metadata.labels."app" : "-"), "statusPhase": $v.status.phase, "containerCount": $count($v.spec.containers), "containerImage": $join($v.spec.containers[*].image, " "), "containerState": $v.status.containerStatuses[*].state ? $string($v.status.containerStatuses[*].state) : "-"}})';

describe('Data processing and panel rendering', () => {
  describe('Rendering', () => {
    it('simple data', async () => {
      const options = {
        ...optionsDefault,
        treeFields: '${statusPhase}\n${cluster}; ${namespace}\n${appName} ${name}\n${containerImage} ${containerState}',
      } as TreeOptions;

      let seriesData: Array<Field<string>> = [];
      const len = await loadSerie(seriesData, 'test/mongo.json', podJsonata);

      const data = {
        series: [
          {
            name: 'mongo.json',
            fields: seriesData,
            length: len,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });

    it('empty data', async () => {
      const options = {
        ...optionsDefault,
        treeFields: '${statusPhase}\n${cluster}; ${namespace}\n${appName} ${name}\n${containerImage} ${containerState}',
      } as TreeOptions;

      let seriesData: Array<Field<string>> = [];
      const len = await loadSerie(seriesData, 'test/no-pod.json', podJsonata);

      const data = {
        series: [
          {
            name: 'no-pod.json',
            fields: seriesData,
            length: len,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });

    it('simple data, handlebars', async () => {
      const options = {
        ...optionsDefault,
        treeFieldTemplateEngine: TreeFileldTemplateEngine.Handlebars,
        treeFields:
          '{{statusPhase}}\n{{cluster}}; {{namespace}}\n{{appName}} {{name}}\n{{containerImage}} {{containerState}}',
      } as TreeOptions;

      let seriesData: Array<Field<string>> = [];
      const len = await loadSerie(seriesData, 'test/mongo.json', podJsonata);

      const data = {
        series: [
          {
            name: 'mongo.json',
            fields: seriesData,
            length: len,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });

    it('2 containers', async () => {
      const options = {
        ...optionsDefault,
        treeFields:
          '${cluster}; ${namespace}\n${appName}\n(${statusPhase}) ${name} [${containerImage}]\n${containerState}',
      } as TreeOptions;

      let seriesData: Array<Field<string>> = [];
      const len = await loadSerie(seriesData, 'test/longhorn-system.json', podJsonata);

      const data = {
        series: [
          {
            name: 'longhorn-system.json',
            fields: seriesData,
            length: len,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });

    it('2 containers, handlebars', async () => {
      const options = {
        ...optionsDefault,
        treeFieldTemplateEngine: TreeFileldTemplateEngine.Handlebars,
        treeFields:
          '{{cluster}}; {{namespace}}\n{{appName}}\n({{statusPhase}}) {{name}} [{{containerImage}}]\n{{containerState}}',
      } as TreeOptions;

      let seriesData: Array<Field<string>> = [];
      const len = await loadSerie(seriesData, 'test/longhorn-system.json', podJsonata);

      const data = {
        series: [
          {
            name: 'longhorn-system.json',
            fields: seriesData,
            length: len,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });

    it('2 series', async () => {
      const options = {
        ...optionsDefault,
        treeFields: '${statusPhase}\n${cluster}; ${namespace}\n${appName} ${name}\n${containerImage}',
      } as TreeOptions;

      let seriesDataA: Array<Field<string>> = [];
      const lenA = await loadSerie(seriesDataA, 'test/redis.json', podJsonata);

      let seriesDataB: Array<Field<string>> = [];
      const lenB = await loadSerie(seriesDataB, 'test/rabbitmq-system.json', podJsonata);

      const data = {
        series: [
          {
            name: 'redis.json',
            fields: seriesDataA,
            length: lenA,
          },
          {
            name: 'rabbitmq-system.json',
            fields: seriesDataB,
            length: lenB,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });

    it('2 series, handlebars', async () => {
      const options = {
        ...optionsDefault,
        treeFieldTemplateEngine: TreeFileldTemplateEngine.Handlebars,
        treeFields: '{{statusPhase}}\n{{cluster}}; {{namespace}}\n{{appName}} {{name}}\n{{containerImage}}',
      } as TreeOptions;

      let seriesDataA: Array<Field<string>> = [];
      const lenA = await loadSerie(seriesDataA, 'test/redis.json', podJsonata);

      let seriesDataB: Array<Field<string>> = [];
      const lenB = await loadSerie(seriesDataB, 'test/rabbitmq-system.json', podJsonata);

      const data = {
        series: [
          {
            name: 'redis.json',
            fields: seriesDataA,
            length: lenA,
          },
          {
            name: 'rabbitmq-system.json',
            fields: seriesDataB,
            length: lenB,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });

    it('simple data, handlebars, PodStatus', async () => {
      const options = {
        ...optionsDefault,
        treeFieldTemplateEngine: TreeFileldTemplateEngine.Handlebars,
        treeFields:
          '{{printPodColumn rawPod "STATUS"}}\n{{cluster}}; {{namespace}}\n{{appName}} {{name}}\n{{containerImage}} {{printPodColumn rawPod "MESSAGE"}}',
      } as TreeOptions;

      let seriesData: Array<Field<string>> = [];
      const len = await loadSerie(seriesData, 'test/mongo.json', podJsonata);

      const data = {
        series: [
          {
            name: 'mongo.json',
            fields: seriesData,
            length: len,
          },
        ],
        timeRange: {} as TimeRange,
        state: LoadingState.Done,
      } as PanelData;

      const params: Props = {
        ...panelPropsDefault,
        options: options,
        data: data,
      };

      const { container } = render(<TreePanel {...params} />);

      const nodesRendered = stringNodes(container, false);
      if (enableConsoleLog) {
        console.log('stringNodes():\n' + nodesRendered);
      }

      expect(nodesRendered).toMatchSnapshot();
    });
  });
});

function stringNodes(root: HTMLElement, showId: boolean): string {
  let kv = new Map<string, string>();
  root.querySelectorAll<HTMLElement>('.customTreeItem').forEach((node) => {
    const key = node.dataset.nodeId;
    const value = node.querySelector(':scope > div > .customTreeItemLabel')?.textContent;
    if (key === undefined || value === undefined || value === null) {
      return;
    }
    kv.set(key, value);
  });

  let lines: string[] = [];
  let keys = [...kv.keys()];
  keys.sort();
  keys.forEach((key) => {
    const indent = ' '.repeat(key.split(idSep).length - 1);
    if (showId) {
      lines.push(indent + key);
    }
    lines.push(indent + kv.get(key));
  });

  return lines.join('\n');
}

function makeField(name: string, values: string[]): Field<string> {
  return {
    name: name,
    type: FieldType.string,
    values: values,
    config: {},
  };
}

async function loadSerie(seriesData: Array<Field<string>>, path: string, jsonAta: string): Promise<number> {
  const records = await jsonata(jsonAta).evaluate(JSON.parse(String(fs.readFileSync(path))));
  if (enableConsoleLog) {
    console.log(records);
  }

  let fieldValues = new Map<string, any[]>();
  let len = 0;
  if (records !== undefined) {
    records.forEach((record: Object) => {
      len++;
      Object.entries(record).forEach(([key, value]) => {
        if (!fieldValues.has(key)) {
          fieldValues.set(key, []);
        }
        fieldValues.get(key)?.push(value);
      });
    });
  }

  fieldValues.forEach((values, field) => {
    expect(values.length).toBe(len);
    seriesData.push(makeField(field, values));
  });

  return len;
}
