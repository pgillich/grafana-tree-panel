export const INFINITY_PLUGIN_ID = 'yesoreyeram-infinity-datasource';

export type InfinityColumnType = 'string' | 'number' | 'boolean' | 'timestamp';

export interface InfinityColumn {
  selector: string;
  text: string;
  type?: InfinityColumnType;
}

export interface InfinityKV {
  key: string;
  value: string;
}

export interface InfinityQuery {
  refId: string;
  type: 'json';
  source: 'url' | 'inline';
  parser: 'backend';
  format: 'table';
  url?: string;
  url_options?: {
    method: 'GET' | 'POST';
    params?: InfinityKV[];
    headers?: InfinityKV[];
    data?: string;
    body_type?: 'raw';
    body_content_type?: string;
  };
  data?: string;
  root_selector: string;
  columns: InfinityColumn[];
  computed_columns: [];
  filters: [];
}
