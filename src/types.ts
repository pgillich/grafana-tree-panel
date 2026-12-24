export enum TreeLevelOrderMode {
  Asc = 'asc',
  Desc = 'desc',
}

export interface TreeOptions {
  rootName: string;
  showRoot: boolean;
  treeFields: string;
  serieColumn: string;
  expandLevel: number;
  showItemCount: boolean;
  orderLevels: TreeLevelOrderMode;
}
