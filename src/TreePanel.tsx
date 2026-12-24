import React, { useState } from 'react';
import { Field, PanelProps, DataFrame, GrafanaTheme2 } from '@grafana/data';
import { PanelDataErrorView } from '@grafana/runtime';
import { Icon, useStyles2 } from '@grafana/ui';
import { css, cx } from '@emotion/css';
import { TreeOptions, TreeLevelOrderMode } from 'types';

export interface Props extends PanelProps<TreeOptions> {}

type Row = Map<string, string>;

interface DataItem {
  id: string;
  text: string;
  children: DataItem[];
}

export const idSep = ':';
const rootId = 'R';

const getStyles = (theme: GrafanaTheme2) => ({
  treeBox: css`
    max-width: 100%;
    max-height: 100%;
    overflow: auto;
  `,
  group: css`
    list-style: none;
    margin: 0;
    padding: 0;
  `,
  subGroup: css`
    padding-left: ${theme.spacing(2)};
  `,
  label: css`
    display: flex;
    align-items: center;
    gap: ${theme.spacing(0.5)};
    padding: ${theme.spacing(0.25, 0.5)};
    border-radius: ${theme.shape.radius.default};
    cursor: pointer;
    white-space: pre;
    &:hover {
      background: ${theme.colors.action.hover};
    }
    &:focus-visible {
      outline: 2px solid ${theme.colors.primary.main};
    }
  `,
  icon: css`
    flex: 0 0 auto;
    width: 16px;
    display: inline-flex;
  `,
});

export const TreePanel = ({ options, data, id, fieldConfig }: Props) => {
  const styles = useStyles2(getStyles);
  const hasSeries = !!data.series && data.series.length > 0;

  let rootItem: DataItem = { id: rootId, text: options.rootName, children: [] };
  let buildError: string | undefined;
  try {
    rootItem = buildTreeData(options, onlyEmptyValues(data.series ?? []) ? [] : data.series);
  } catch (err) {
    buildError = err instanceof Error ? err.message : String(err);
  }

  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const defaultExpanded = new Set<string>();
    const appendToExpanded = (item: DataItem, level: number) => {
      if (level > 0) {
        defaultExpanded.add(item.id);
        item.children.forEach((child) => appendToExpanded(child, level - 1));
      }
    };
    // a hidden root is always expanded, expandLevel counts the visible levels
    appendToExpanded(rootItem, options.showRoot === false ? options.expandLevel + 1 : options.expandLevel);

    return defaultExpanded;
  });

  if (!hasSeries || buildError !== undefined) {
    return (
      <PanelDataErrorView fieldConfig={fieldConfig} panelId={id} data={data} message={buildError} needsStringField />
    );
  }

  const toggle = (nodeId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(nodeId)) {
        next.add(nodeId);
      }
      return next;
    });
  };

  const renderItem = (item: DataItem): React.ReactNode => {
    const children = orderItems(item.children, options.orderLevels);
    const hasChildren = children.length > 0;
    const isExpanded = hasChildren && expanded.has(item.id);

    return (
      <li
        key={item.id}
        className="customTreeItem"
        data-node-id={item.id}
        role="treeitem"
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-selected={false}
      >
        <div
          className={styles.label}
          tabIndex={0}
          onClick={() => hasChildren && toggle(item.id)}
          onKeyDown={(event) => {
            if (hasChildren && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              toggle(item.id);
            }
          }}
        >
          <span className={styles.icon}>
            {hasChildren && <Icon name={isExpanded ? 'angle-down' : 'angle-right'} />}
          </span>
          <span className="customTreeItemLabel">{item.text}</span>
        </div>
        {isExpanded && (
          <ul role="group" className={cx(styles.group, styles.subGroup)}>
            {children.map(renderItem)}
          </ul>
        )}
      </li>
    );
  };

  const topItems = options.showRoot === false ? orderItems(rootItem.children, options.orderLevels) : [rootItem];

  return (
    <div className={styles.treeBox}>
      <ul role="tree" className={cx('customTreeView', styles.group)}>
        {topItems.map(renderItem)}
      </ul>
    </div>
  );
};

// Empty lists: JSON API returns one undefined row, Infinity (without columns) one null row
function onlyEmptyValues(series: DataFrame[]): boolean {
  return series.every((serie) =>
    serie.fields.every((field) => field.values.every((value) => value === undefined || value === null))
  );
}

function orderItems(items: DataItem[], orderLevels: TreeLevelOrderMode): DataItem[] {
  const direction = orderLevels === TreeLevelOrderMode.Desc ? -1 : 1;

  return [...items].sort((a, b) => {
    const textA = a.text.toLowerCase();
    const textB = b.text.toLowerCase();
    return textA === textB ? 0 : textA > textB ? direction : -direction;
  });
}

function buildTreeData(options: TreeOptions, series: DataFrame[]): DataItem {
  const rows: Row[] = [];
  series.forEach((serie) => {
    const serieName = serie.name === undefined || serie.name === '' ? '<none>' : serie.name;
    rows.push(...getRows(serie.fields, options.serieColumn, serieName));
  });

  return {
    id: rootId,
    text: options.showItemCount ? `${options.rootName} (${rows.length})` : options.rootName,
    children: buildLevel(rootId, rows, options.treeFields.split('\n'), options.showItemCount),
  };
}

function buildLevel(parentId: string, rows: Row[], templates: string[], showItemCount: boolean): DataItem[] {
  const [template, ...subTemplates] = templates;

  // leaves are not merged, so rows with the same label remain separate items
  if (subTemplates.length === 0) {
    return rows.map((row, idx) => {
      const text = evalTemplate(template, row);
      return { id: childId(parentId, text, idx), text, children: [] };
    });
  }

  const groups = new Map<string, Row[]>();
  rows.forEach((row) => {
    const text = evalTemplate(template, row);
    groups.set(text, [...(groups.get(text) ?? []), row]);
  });

  return [...groups.entries()].map(([text, groupRows], idx) => {
    const id = childId(parentId, text, idx);
    return {
      id,
      text: showItemCount ? `${text} (${groupRows.length})` : text,
      children: buildLevel(id, groupRows, subTemplates, showItemCount),
    };
  });
}

function childId(parentId: string, text: string, idx: number): string {
  return parentId + idSep + correctId(text) + idSep + String(idx);
}

export function evalTemplate(template: string, values: Row): string {
  return template.replace(/\$\{(.*?)\}/g, (_match, name: string) => values.get(name) ?? 'undefined');
}

function toText(value: unknown): string {
  if (value === null || value === undefined) {
    return 'undefined';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  return String(value);
}

function getRows(fields: Field[], serieColumn: string, serieName: string): Row[] {
  if (fields.some((field) => field.name === serieColumn)) {
    throw new Error(`Field "${serieColumn}" conflicts with the Serie column name, change the Serie column name`);
  }
  const len = fields.reduce((max, field) => Math.max(max, field.values.length), 0);

  const rows: Row[] = [];
  for (let i = 0; i < len; i++) {
    const row: Row = new Map(fields.map((field) => [field.name, toText(field.values[i])]));
    row.set(serieColumn, serieName);
    rows.push(row);
  }

  return rows;
}

/*
https://www.w3.org/TR/html4/types.html#type-name
ID and NAME tokens must begin with a letter ([A-Za-z]) and may be followed by any number of
letters, digits ([0-9]), hyphens ("-"), underscores ("_"), colons (":"), and periods (".").
*/
export function correctId(id: string): string {
  return id.replace(/[^A-Z^a-z^0-9^\-^_^:^.]/g, '_');
}
