import fs from 'fs';
import path from 'path';
import { JsonApiQuery, JSON_API_PLUGIN_ID } from './jsonApi';
import { INFINITY_PLUGIN_ID, InfinityQuery } from './types';

export interface JsonFixture {
  name: string;
  json: any;
}

// Pod list fixtures of test/*.json, plus all test/pod-status/*.json pods merged into one list.
export function loadPodListFixtures(repoRoot: string): JsonFixture[] {
  const testDir = path.join(repoRoot, 'test');
  const lists = fs
    .readdirSync(testDir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => ({ name: file, json: JSON.parse(fs.readFileSync(path.join(testDir, file), 'utf8')) }));

  const podStatusDir = path.join(testDir, 'pod-status');
  const pods = fs
    .readdirSync(podStatusDir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(fs.readFileSync(path.join(podStatusDir, file), 'utf8')));

  return [...lists, { name: 'pod-status/*.json', json: { kind: 'PodList', apiVersion: 'v1', items: pods } }];
}

export function loadDashboard(file: string): any {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export interface PanelQueryRef {
  panelKey: string;
  title: string;
  panelType: string;
  options: any;
  refId: string;
  datasource: any;
  query: JsonApiQuery;
}

// Lists the JSON API queries of a dashboard.grafana.app/v2 Dashboard resource.
export function jsonApiPanelQueries(dashboard: any): PanelQueryRef[] {
  const refs: PanelQueryRef[] = [];
  Object.entries(dashboard.spec?.elements ?? {}).forEach(([panelKey, element]: [string, any]) => {
    (element.spec?.data?.spec?.queries ?? []).forEach((panelQuery: any) => {
      const dataQuery = panelQuery.spec?.query;
      if (dataQuery?.group !== JSON_API_PLUGIN_ID) {
        return;
      }
      const refId = panelQuery.spec.refId ?? 'A';
      refs.push({
        panelKey,
        title: element.spec.title,
        panelType: element.spec.vizConfig?.group,
        options: element.spec.vizConfig?.spec?.options ?? {},
        refId,
        datasource: dataQuery.datasource,
        query: { ...dataQuery.spec, refId },
      });
    });
  });

  return refs;
}

export function variableNames(dashboard: any): string[] {
  return (dashboard.spec?.variables ?? []).map((variable: any) => variable.spec?.name).filter(Boolean);
}

export interface InfinityPanelQueryRef {
  panelKey: string;
  title: string;
  options: any;
  refId: string;
  query: InfinityQuery;
}

// Lists the Infinity queries of a dashboard.grafana.app/v2 Dashboard resource.
export function infinityPanelQueries(dashboard: any): InfinityPanelQueryRef[] {
  return Object.entries(dashboard.spec?.elements ?? {}).flatMap(([panelKey, element]: [string, any]) =>
    (element.spec?.data?.spec?.queries ?? [])
      .filter((panelQuery: any) => panelQuery.spec?.query?.group === INFINITY_PLUGIN_ID)
      .map((panelQuery: any) => ({
        panelKey,
        title: element.spec.title,
        options: element.spec.vizConfig?.spec?.options ?? {},
        refId: panelQuery.spec.refId ?? 'A',
        query: { ...panelQuery.spec.query.spec, refId: panelQuery.spec.refId ?? 'A' },
      }))
  );
}
