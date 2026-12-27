# Grafana Tree Panel Plugin

[![Build](https://github.com/pgillich/grafana-tree-panel/workflows/CI/badge.svg)](https://github.com/pgillich/grafana-tree-panel/actions?query=workflow%3A%22CI%22)

This panel plugin shows a tree from records (rows of data frames), provided by any datasource. The recommended datasource for JSON REST APIs is [Infinity](https://grafana.com/grafana/plugins/yesoreyeram-infinity-datasource/) with its JSONata parser.

This plugin presents for example Kubernetes resources received from Kubernetes API. A possible production environment is described at <https://github.com/pgillich/grafana-kubernetes>.

Requirements: Grafana >= 13.2.4 (React 19). Older Grafana versions can use plugin version 0.1.9.

> This version is refactored and simplified, for example **NO SUPPORT** for [JSON API](https://grafana.com/grafana/plugins/marcusolsson-json-datasource/) datasource and  [Handlebars](https://github.com/handlebars-lang/handlebars.js), see [Migration from 0.1.x](#migration-from-01x).

Example screenshot about a Kubernetes Namespace:

![2 panels](https://github.com/pgillich/grafana-tree-panel/raw/main/images/2panels.jpg)

## Panel Options

* **Tree root name**: text of the root item.
* **Show root**: if disabled, the first level is shown at the top.
* **Tree level definitions**: one level per line. `${field}` is replaced by the value of the field, other text is kept. Rows with the same text are grouped on each level, except the last level (leaves).
* **Serie column name**: name of a virtual field, which contains the serie (data frame) name, for example to separate the results of several queries. It must differ from the real field names.
* **Expanded levels**: number of visible levels expanded by default.
* **Show item count**, **Order in each level**.

Example:

```text
${Status}
${Namespace}
${App}
(${Status}) ${Name} [${Image}]
```

All values are converted to text: objects to JSON text, `null`, `undefined` and missing fields to `undefined`.
Complex formatting should be done in the query (for example JSONata), see below.

![simple-editor](https://github.com/pgillich/grafana-tree-panel/raw/main/images/v2/simple-editor.png)

Another example is a Grafana API tree, which shows the datasources responses of the same Grafana instance using the provisioned `Grafana API` Infinity datasource, in `examples/Grafana API (tree).json` and `provisioning/datasources/datasources.yml:datasources[Grafana API]`:

![grafana-api-tree](https://github.com/pgillich/grafana-tree-panel/raw/main/images/v2/grafana-api-tree.png)

## Datasource

### Infinity

Recommended query settings (panel editor, Queries tab):

* **Type**: `JSON`, **Parser**: `JSONata` (Backend), **Source**: `URL`, **Format**: `Table`
* **URL**: for example `/api/v1/namespaces/${Namespace}/pods` (relative to the datasource URL)
* **Parsing options & Result fields** / **Rows/Root**: a JSONata expression, which returns one object per tree item. Each object key becomes a field. **Columns** can be left empty.

The datasource URL must be added to the **Allowed hosts** of the Infinity datasource.

Example JSONata expression for the Kubernetes API extended by [kubeproxy-ext](https://github.com/pgillich/kubeproxy-ext) (`kubectl` columns, for example the same `STATUS` as `kubectl get pod`):

```jsonata
$map(items, function($v) {
  {
    "Namespace": $v.metadata.namespace,
    "App": $v.metadata.labels."app.kubernetes.io/name" ? $v.metadata.labels."app.kubernetes.io/name" : ($v.metadata.labels.app ? $v.metadata.labels.app : "-"),
    "Name": $v.metadata.name,
    "Image": $join($v.spec.containers.image, " "),
    "Phase": $v.status.phase,
    "State": $v.status.containerStatuses ? $string($v.status.containerStatuses.state) : "-",
    "Status": $v.kubectl.Status,
    "Ready": $v.kubectl.Ready,
    "Restarts": $v.kubectl.Restarts,
    "Conditions": $v.kubectl.Conditions
  }
})
```

A label can also be built in the query, for example `"Pod": "(" & $v.kubectl.Status & ") " & $v.metadata.name`, and used as `${Pod}`.

If Grafana runs outside of the Kubernetes cluster, a `kubectl proxy` command creates an API endpoint for kubeproxy-ext:

```sh
# With full access from outside the cluster
kubectl proxy --address 0.0.0.0 --accept-hosts='.*' --reject-methods=POST,PUT,PATCH -v5
# Or port-forward to kubeproxy-ext only
kubectl --namespace monitoring port-forward svc/kubectl-proxy --address 0.0.0.0 8003:8003
```

Notes:

* Dashboard variables are inserted as text into the JSONata expression, so string values must be quoted, for example `"${Namespace}"`.
* Infinity sorts the object keys of JSON values (for example the result of `$string()`).

### Other datasources

Any datasource can be used, which returns data frames, for example TestData Logs or Loki:

![TestData, Logs](https://github.com/pgillich/grafana-tree-panel/raw/main/images/v2/testdata.jpg)

### JSON API (deprecated)

The deprecated [JSON API](https://grafana.com/grafana/plugins/marcusolsson-json-datasource/) datasource still works, but its support ends on 2027-02-01.

## Migration from 0.1.x

* The Handlebars template engine is removed: replace `{{field}}` by `${field}`.
* `printPodColumn` is removed: use the `kubectl` columns of kubeproxy-ext (for example `${Status}`), or build the text in the JSONata query.
* JSON API queries: move the common JSONata expression of the fields to the Infinity **Rows/Root**, the object keys become the field names.

## Example Dashboards

Example dashboards can be found in [examples](https://github.com/pgillich/grafana-tree-panel/raw/main/examples) (Infinity + kubeproxy-ext).

* `Namespace Pods (tree).json` Pods of a selected Namespace
* `All Pods (tree).json` Pods of all Namespaces, raw Kubernetes phase and `kubectl` columns.
* `Grafana API (tree).json` Example dashboard for Grafana API data

## Creating Issues

Please attach sample json file(s) to the new Issue.

## Contributing

See more details in [CONTRIBUTING.md](https://github.com/pgillich/grafana-tree-panel/raw/main/CONTRIBUTING.md).
