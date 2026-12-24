import React from 'react';
import { render } from '@testing-library/react';
import { DataFrame, FieldConfigSource, FieldType, LoadingState, PanelData, PanelProps, TimeRange } from '@grafana/data';
import { TreePanel } from './TreePanel';
import { TreeLevelOrderMode, TreeOptions } from './types';

const panelPropsDefault = {
  id: 1,
  timeRange: {} as TimeRange,
  timeZone: '',
  transparent: false,
  renderCounter: 0,
  title: 'TreePanel',
  width: 800,
  height: 600,
  fieldConfig: {} as FieldConfigSource,
  eventBus: {} as any,
  onOptionsChange: () => {},
  onFieldConfigChange: () => {},
  replaceVariables: (value: string) => value,
  onChangeTimeRange: () => {},
} as unknown as PanelProps<TreeOptions>;

export function treeOptions(options: Partial<TreeOptions>): TreeOptions {
  return {
    rootName: 'Root',
    showRoot: true,
    treeFields: '',
    serieColumn: 'serieColumn',
    expandLevel: 100,
    showItemCount: true,
    orderLevels: TreeLevelOrderMode.Asc,
    ...options,
  };
}

function fieldType(values: unknown[]): FieldType {
  return values.every((value) => typeof value === 'number') ? FieldType.number : FieldType.string;
}

export function frame(name: string, columns: Record<string, unknown[]>): DataFrame {
  const fields = Object.entries(columns).map(([fieldName, values]) => ({
    name: fieldName,
    type: fieldType(values),
    values,
    config: {},
  }));

  return { name, refId: name, length: Math.max(0, ...fields.map((f) => f.values.length)), fields };
}

export function renderPanel(options: TreeOptions, series: DataFrame[]) {
  const data = { series, timeRange: {} as TimeRange, state: LoadingState.Done } as PanelData;

  return render(<TreePanel {...panelPropsDefault} options={options} data={data} />);
}

// Rendered tree as lines: one space indentation per depth, in rendered order.
export function treeLines(container: HTMLElement): string[] {
  const lines: string[] = [];
  container.querySelectorAll<HTMLElement>('.customTreeItem').forEach((node) => {
    const label = node.querySelector(':scope > div > .customTreeItemLabel')?.textContent ?? '';
    let depth = 0;
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      if (parent.classList.contains('customTreeItem')) {
        depth++;
      }
    }
    lines.push(' '.repeat(depth) + label);
  });

  return lines;
}

export function renderTree(options: TreeOptions, series: DataFrame[]): string[] {
  const { container, unmount } = renderPanel(options, series);
  const lines = treeLines(container);
  unmount();

  return lines;
}
