import { APIRequestContext, request } from '@playwright/test';
import { INFINITY_PLUGIN_ID } from '../../src/infinity/types';

export const grafanaUrl = process.env.GRAFANA_URL || 'http://localhost:3000';

const dashboardApi = '/apis/dashboard.grafana.app/v2/namespaces/default/dashboards';

export async function newGrafanaApi(): Promise<GrafanaApi> {
  const context = await request.newContext({
    baseURL: grafanaUrl,
    httpCredentials: {
      username: process.env.GRAFANA_ADMIN_USER || 'admin',
      password: process.env.GRAFANA_ADMIN_PASSWORD || 'admin',
      send: 'always',
    },
  });

  return new GrafanaApi(context);
}

export class GrafanaApi {
  constructor(readonly context: APIRequestContext) {}

  async dispose() {
    await this.context.dispose();
  }

  async isPluginInstalled(pluginId: string): Promise<boolean> {
    const response = await this.context.get(`/api/plugins/${pluginId}/settings`);
    return response.ok();
  }

  async getDatasource(uid: string): Promise<any | undefined> {
    const response = await this.context.get(`/api/datasources/uid/${encodeURIComponent(uid)}`);
    return response.ok() ? response.json() : undefined;
  }

  // Creates an Infinity datasource with the given uid, if it doesn't exist yet.
  async ensureInfinityDatasource(uid: string, name: string, url: string): Promise<any> {
    const existing = await this.getDatasource(uid);
    if (existing) {
      return existing;
    }
    const response = await this.context.post('/api/datasources', {
      data: {
        uid,
        name,
        type: INFINITY_PLUGIN_ID,
        access: 'proxy',
        url,
        jsonData: url ? { allowedHosts: [url] } : {},
      },
    });
    // a parallel worker may have created it in the meantime
    if (!response.ok() && response.status() !== 409) {
      throw new Error(`Cannot create datasource ${uid}: ${response.status()} ${await response.text()}`);
    }

    return this.getDatasource(uid);
  }

  async dsQuery(queries: any[]): Promise<any> {
    const response = await this.context.post('/api/ds/query', {
      data: { queries, from: 'now-1h', to: 'now' },
    });
    const body = await response.json();
    if (!response.ok() && !body?.results) {
      throw new Error(`/api/ds/query failed: ${response.status()} ${JSON.stringify(body)}`);
    }

    return body;
  }

  // Raw response of a JSON API (or any proxy) datasource, as the JSON API frontend receives it.
  async proxyGet(datasourceUid: string, path: string, timeout?: number): Promise<any> {
    const response = await this.context.get(`/api/datasources/proxy/uid/${datasourceUid}${path}`, { timeout });
    if (!response.ok()) {
      throw new Error(`proxy GET ${path} failed: ${response.status()} ${await response.text()}`);
    }

    return response.json();
  }

  async getDashboardV2(uid: string): Promise<any | undefined> {
    const response = await this.context.get(`${dashboardApi}/${uid}`);
    return response.ok() ? response.json() : undefined;
  }

  async saveDashboardV2(dashboard: any): Promise<void> {
    await this.deleteDashboardV2(dashboard.metadata.name);
    const response = await this.context.post(dashboardApi, {
      data: {
        apiVersion: 'dashboard.grafana.app/v2',
        kind: 'Dashboard',
        metadata: { name: dashboard.metadata.name },
        spec: dashboard.spec,
      },
    });
    if (!response.ok()) {
      throw new Error(
        `Cannot save dashboard ${dashboard.metadata.name}: ${response.status()} ${await response.text()}`
      );
    }
  }

  async deleteDashboardV2(uid: string): Promise<void> {
    await this.context.delete(`${dashboardApi}/${uid}`);
  }
}

// Grafana template variable interpolation for $var, ${var} and [[var]].
export function interpolate(text: string, vars: Record<string, string>): string {
  return text.replace(/\$\{(\w+)(?::\w+)?\}|\$(\w+)|\[\[(\w+)\]\]/g, (match, a, b, c) => {
    const name = a ?? b ?? c;
    return name in vars ? vars[name] : match;
  });
}
