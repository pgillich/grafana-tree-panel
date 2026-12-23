import React, { useState } from 'react';
import { Field, PanelProps, DataFrame, GrafanaTheme2 } from '@grafana/data';
import { PanelDataErrorView } from '@grafana/runtime';
import { Icon, useStyles2 } from '@grafana/ui';
import { css, cx } from '@emotion/css';
import Handlebars from 'handlebars';
import { TreeOptions, TreeLevelOrderMode, TreeFileldTemplateEngine } from 'types';
//import { ObjectSerializer, V1Pod } from '@kubernetes/client-node';
import { ObjectSerializer, V1Pod } from './kubernetes_client-node/model/models';
import { printPod } from 'printers';

export interface Props extends PanelProps<TreeOptions> {}

interface DataItem {
  id: string;
  text: string;
  rows: DataItem[];
  groups: Map<string, DataItem>;
  values: Map<string, string>;
}

export const idSep = ':';

const treeFileldTemplateEngines = new Map<
  TreeFileldTemplateEngine,
  (str: string, values: Map<string, string>) => string
>([
  [TreeFileldTemplateEngine.Simple, evalTemplateSimple],
  [TreeFileldTemplateEngine.Handlebars, evalTemplateHandlebars],
]);

Handlebars.registerHelper('printPodColumn', printPodColumn);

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

  let onlyUndefined = true;
  (data.series ?? []).forEach((serie) => {
    serie.fields.forEach((field) => {
      if (field.values.some((value) => value !== undefined)) {
        onlyUndefined = false;
      }
    });
  });

  const dataItems = buildTreeData(options, onlyUndefined ? [] : data.series);
  if (!onlyUndefined && options.enableConsoleLog) {
    console.log(stringTree(dataItems, '', false));
  }

  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const defaultExpanded = new Set<string>();
    const appendToExpanded = (item: DataItem, level: number) => {
      if (level > 0) {
        defaultExpanded.add(item.id);
        item.groups.forEach((child) => appendToExpanded(child, level - 1));
      }
    };
    appendToExpanded(dataItems, options.expandLevel);

    return defaultExpanded;
  });

  if (!hasSeries) {
    return <PanelDataErrorView fieldConfig={fieldConfig} panelId={id} data={data} needsStringField />;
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
    const children = item.groups.size !== 0 ? orderValues(options.orderLevels)(item.groups.values()) : [];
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

  return (
    <div className={styles.treeBox}>
      <ul role="tree" className={cx('customTreeView', styles.group)}>
        {renderItem(dataItems)}
      </ul>
    </div>
  );
};

function jsonMapReplacer(_key: string, value: any): any {
  if (value instanceof Map) {
    return Array.from(value.entries());
  } else {
    return value;
  }
}

function orderValues(orderLevels: TreeLevelOrderMode) {
  return (valuesIterator: IterableIterator<DataItem>): DataItem[] => {
    let values = [...valuesIterator];
    const sorterAsc = (a: DataItem, b: DataItem) => (a.text.toLowerCase() > b.text.toLowerCase() ? 1 : -1);
    const sorterDesc = (a: DataItem, b: DataItem) => (a.text.toLowerCase() < b.text.toLowerCase() ? 1 : -1);
    const sorter = orderLevels === TreeLevelOrderMode.Asc ? sorterAsc : sorterDesc;

    values.sort(sorter);

    return values;
  };
}

function buildTreeData(options: TreeOptions, series: DataFrame[]) {
  const name = options.rootName;
  const treeFields = options.treeFields.split('\n');
  const rootId = 'R';
  let rows: DataItem[] = [];
  series.forEach((serie) => {
    const serieName = serie.name === undefined || serie.name === '' ? '<none>' : serie.name;
    rows.push(...getRows(serie.fields, options.serieColumn, serieName));
  });

  let rootItem: DataItem = {
    id: rootId,
    text: options.showItemCount ? name + ' (' + rows.length + ')' : name,
    rows: rows,
    groups: new Map<string, DataItem>(),
    values: new Map<string, string>(),
  };

  childrenByField(rootItem, options, treeFields);
  if (options.enableConsoleLog) {
    console.log(JSON.stringify(rootItem, jsonMapReplacer));
  }

  return rootItem;
}

function childrenByField(item: DataItem, options: TreeOptions, treeFields: string[]) {
  const treeField = treeFields[0];

  if (treeFields.length === 1) {
    let itemIdx = 0;
    item.rows.forEach((child) => {
      const key = evalTemplate(options.treeFieldTemplateEngine, treeField, child.values);
      const childId = item.id + idSep + correctId(key) + idSep + String(itemIdx++);
      item.groups.set(key, {
        id: childId,
        text: key,
        rows: [],
        groups: new Map<string, DataItem>(),
        values: child.values,
      });
    });
    item.rows = [];

    return;
  }

  let itemIdx = 0;
  item.rows.forEach((child) => {
    const key = evalTemplate(options.treeFieldTemplateEngine, treeField, child.values);
    const childId = item.id + idSep + correctId(key) + idSep + String(itemIdx++);
    if (!item.groups.has(key)) {
      item.groups.set(key, {
        id: childId,
        text: key,
        rows: [],
        groups: new Map<string, DataItem>(),
        values: new Map<string, string>(),
      });
    }

    item.groups.get(key)!.rows.push(child);
  });

  item.groups.forEach((child) => {
    if (options.showItemCount) {
      child.text += ' (' + child.rows.length + ')';
    }
    childrenByField(child, options, treeFields.slice(1));
  });

  item.rows = [];
}

function evalTemplate(templateEngine: TreeFileldTemplateEngine, str: string, values: Map<string, string>): string {
  const templateFunc = treeFileldTemplateEngines.get(templateEngine);
  if (templateFunc === undefined) {
    return 'Internal error: templateEngine is undefined';
  }
  let evaluated = '';

  try {
    evaluated = templateFunc(str, values);
  } catch (err) {
    evaluated = err instanceof Error ? err.message : String(err);
  }

  return evaluated;
}

function evalTemplateSimple(str: string, values: Map<string, string>): string {
  const evalTemplate = (str: string, values: Map<string, string>) =>
    str.replace(/\${(.*?)}/g, (x, g) => String(values.get(String(g))));

  return evalTemplate(str, values);
}

function evalTemplateHandlebars(source: string, values: Map<string, string>): string {
  let template = Handlebars.compile(source, {
    noEscape: true,
  });

  return template(Object.fromEntries(values));
}

export function printPodColumn(jsonText: string, column: string): string {
  let pod: V1Pod;
  try {
    pod = ObjectSerializer.deserialize(JSON.parse(jsonText), 'V1Pod');
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }

  const row = printPod(pod, new Date());

  return row.get(column) === undefined ? '' : String(row.get(column));
}

function getRows(fields: Field[], serieColumn: string, serieName: string): DataItem[] {
  let rows: DataItem[] = [];
  let len = 0;
  fields.forEach((field) => {
    if (field.values.length > len) {
      len = field.values.length;
    }
  });

  for (let i = 0; i < len; i++) {
    let rowValues = new Map<string, string>();
    fields.forEach((field) => {
      let value = field.values[i];
      if (typeof value === 'object') {
        try {
          value = JSON.stringify(value);
        } catch (err) {
          value = err instanceof Error ? err.message : String(err) + ': ' + String(value);
        }
      } else {
        value = String(value);
      }
      rowValues.set(field.name, value);
    });
    rowValues.set(serieColumn, serieName);

    rows.push({
      id: '',
      text: '',
      rows: [],
      groups: new Map<string, DataItem>(),
      values: rowValues,
    });
  }

  return rows;
}

function stringTree(item: DataItem, indent: string, showId: boolean): string {
  let stringItem = (showId ? indent + item.id + '\n' : '') + indent + item.text + '\n';
  item.groups.forEach((child) => {
    stringItem += stringTree(child, indent + '  ', showId);
  });

  return stringItem;
}

/*
https://www.w3.org/TR/html4/types.html#type-name
ID and NAME tokens must begin with a letter ([A-Za-z]) and may be followed by any number of
letters, digits ([0-9]), hyphens ("-"), underscores ("_"), colons (":"), and periods (".").
*/
export function correctId(id: string): string {
  return id.replace(/[^A-Z^a-z^0-9^\-^_^:^.]/g, '_');
}
