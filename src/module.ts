import { PanelPlugin } from '@grafana/data';
import { TreeOptions, TreeLevelOrderMode } from './types';
import { TreePanel } from './TreePanel';

export const plugin = new PanelPlugin<TreeOptions>(TreePanel).setPanelOptions((builder) => {
  return builder
    .addTextInput({
      path: 'rootName',
      name: 'Tree root name',
      description: '1 line',
      defaultValue: 'Root',
    })
    .addBooleanSwitch({
      path: 'showRoot',
      name: 'Show root',
      description: 'If disabled, the first level is shown at the top',
      defaultValue: true,
    })
    .addTextInput({
      path: 'treeFields',
      name: 'Tree level definitions',
      description:
        'One level per line. ${field} is replaced by the value of the field, other text is kept, for example: (${Status}) ${Name}',
      defaultValue: '${field_1} ${field_2}\n${field_3}',
      settings: {
        rows: 5,
        useTextarea: true,
      },
    })
    .addTextInput({
      path: 'serieColumn',
      name: 'Serie column name',
      description:
        'Name of a virtual field, which contains the serie (frame) name. It must differ from the real field names.\nExample: ${serieColumn}',
      defaultValue: 'serieColumn',
    })
    .addNumberInput({
      path: 'expandLevel',
      name: 'Expanded levels',
      description: 'Number of visible levels expanded by default. Applied after save and apply (page refresh)',
      defaultValue: 1,
    })
    .addBooleanSwitch({
      path: 'showItemCount',
      name: 'Show item count',
      defaultValue: true,
    })
    .addRadio({
      path: 'orderLevels',
      name: 'Order in each level',
      defaultValue: TreeLevelOrderMode.Asc,
      settings: {
        options: [
          { value: TreeLevelOrderMode.Asc, label: 'Ascendent' },
          { value: TreeLevelOrderMode.Desc, label: 'Descendent' },
        ],
      },
    });
});
