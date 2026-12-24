# Contributing

## Development Environment

The skeleton is maintained by [@grafana/create-plugin](https://grafana.com/developers/plugin-tools/) (see `.config/`, do not edit it directly; update it by `npx @grafana/create-plugin@latest update`). Node.js version is in `.nvmrc` (`nvm use`).
Jest snapshot is also used, so snapshots can be updated by `--updateSnapshot` option.

Typical commands:

```sh
npm install
npm run typecheck
npm run lint
npm run test:ci
npm run build    # or: npm run dev (watch)
npm run server   # Grafana 13.2.4 + Infinity datasource in Docker Compose, http://localhost:3000
npx playwright install chromium && npm run e2e
```

### Tests

* `src/module.test.tsx`: panel unit tests and snapshots, `src/testUtils.tsx` renders the panel and returns the tree as text lines.
* `src/infinity/examples.test.tsx`: snapshots of the example dashboards: the Infinity queries are evaluated by an emulator (`src/infinity/infinityEmulator.ts`) on the `test/` fixtures.
* `tests/infinity/backend.spec.ts`: the example queries in the real Infinity backend (inline fixture data) vs the emulator. Needs only Grafana with Infinity.
* `tests/infinity/dashboards.spec.ts`: uploads the example dashboards (`<uid>-test`) and compares the rendered trees to the Infinity query results. Needs kubeproxy-ext (`KUBEPROXY_EXT_URL`, default `http://host.docker.internal:8003`), skipped if it is not reachable.
* `src/infinity/convert*.test.ts`, `src/infinity/testdata/`: converter of the old JSON API dashboards to Infinity, kept until the `grafana-kubernetes` example dashboards are migrated.

The `kubectl` columns of the fixtures (`test/`) follow the kubeproxy-ext output format.

### Debug

Below example runs only the selected test case:

```sh
npx jest --testNamePattern='one serie'
```

### Docker Compose

`npm run server` starts Grafana with this plugin (from `dist`), the [Infinity](https://grafana.com/grafana/plugins/yesoreyeram-infinity-datasource/) datasource plugin and provisioned datasources (`provisioning/`). The provisioned `Infinity` datasource accesses the Kubernetes API through [kubeproxy-ext](https://github.com/pgillich/kubeproxy-ext) running on the host (port 8003), which forwards to a `kubectl proxy`:

```sh
kubectl proxy --address 0.0.0.0 --accept-hosts='.*' --reject-methods=POST,PUT,PATCH -v5
```

, or port-forward only the `kubectl-ext`:

```sh
kubectl --namespace monitoring port-forward svc/kubectl-proxy --address 0.0.0.0 8003:8003
```

The example dashboards (`examples/`) can be imported with this datasource.

`examples/Grafana API (tree).json` is a simple manual test dashboard, which needs no Kubernetes: it shows the `/api/search` and `/api/datasources` responses of the same Grafana, using the provisioned `Grafana API` Infinity datasource (basic auth `admin`/`admin`). For another Grafana, set the URL and use a Service Account token (Viewer role) as Bearer token instead.

Running Grafana in another Docker Compose environment is also possible. The URL of the Infinity datasource (and its Allowed hosts) should be set to the external or docker IP address of the host.

The `dist` directory should be mounted to the Grafana container and should be able to load without signature, see the related config options for a `docker-compose.yml`:

```yaml
services:
  grafana:
    volumes:
      - ./grafana/grafana-tree-panel/dist:/var/lib/grafana/plugins/pgillich-tree-panel
    environment:
      - GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=pgillich-tree-panel
```

Above should be added to a `docker-compose.yml`, see example environment here: <https://github.com/stefanprodan/dockprom>. After running `npm run build` or `npm run dev`, Below command restarts the Grafana container:

```sh
docker-compose stop grafana && docker rm -f grafana && docker-compose up -d grafana
```

### Kubernetes

It's possible to install a local Kubernetes on a laptop with Infinity, kubeproxy-ext and this plugin, see more details here:

* <https://github.com/pgillich/grafana-kubernetes>
* <https://github.com/pgillich/kind-on-dev>

Perhaps the official pgillich-tree-panel plugin should be uninstalled, for example on <https://monitoring.kind-01.company.com/grafana/plugins/pgillich-tree-panel?page=overview>.

Edit Grafana pod ConfigMap to remove pgillich-tree-panel from plugin list:

```sh
GRAFANA_POD=$(kubectl get pod -n monitoring -l 'app.kubernetes.io/name=grafana' -o name | sed 's#^pod/##g'); kubectl edit cm -n monitoring prometheus-stack-grafana;
```

After `npm run build` or `npm run dev`, below command copies the package files to the Grafana container:

```sh
export GRAFANA_POD=$(kubectl get pod -n monitoring -l 'app.kubernetes.io/name=grafana' -o name | sed 's#^pod/##g'); kubectl exec -n monitoring ${GRAFANA_POD} -c grafana -- /bin/sh -c 'rm -rf /var/lib/grafana/plugins/pgillich-tree-panel'; kubectl cp ./dist -n monitoring -c grafana ${GRAFANA_POD}:/var/lib/grafana/plugins/pgillich-tree-panel; kubectl exec -n monitoring ${GRAFANA_POD} -c grafana -- /bin/sh -c 'rm -f /var/lib/grafana/plugins/pgillich-tree-panel/MANIFEST.txt'; kubectl exec -n monitoring ${GRAFANA_POD} -c grafana -- /bin/sh -c 'grep version /var/lib/grafana/plugins/pgillich-tree-panel/plugin.json';
```

Below command restarts the container:

```sh
kubectl exec -n monitoring ${GRAFANA_POD} -c grafana -- /bin/sh -c 'ps -ef; kill 1'
```

The container restart takes a few seconds, which can be checked by below command:

```sh
GRAFANA_POD=$(kubectl get pod -n monitoring -l 'app.kubernetes.io/name=grafana' -o name | sed 's#^pod/##g'); kubectl exec -n monitoring ${GRAFANA_POD} -c grafana -- /bin/sh -c 'ps -ef'
```

After restart, the page must be refreshed.

### Fake JSON server

For testing purposes, a fake JSON server can be setup, for example: <https://github.com/typicode/json-server>.

Below example starts a fake JSON server from a sample JSON directory:

```sh
touch /tmp/db.json; json-server --host '0.0.0.0' --port 3001 --static ./test/tmp/ /tmp/db.json
```
