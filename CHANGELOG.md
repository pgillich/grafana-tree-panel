# Changelog

<!-- 0.2.0 START -->

## 0.2.0 (2026-12-24)

### Features and enhancements

* Grafana 13 support (requires Grafana >= 13.2.4)
* Migrated from deprecated `@grafana/toolkit` to `@grafana/create-plugin` (webpack, Jest 30, ESLint 9, Playwright e2e), Node.js 24, npm
* React 19: Material-UI tree replaced by a Grafana UI themed tree
* Recommended datasource: [Infinity](https://grafana.com/grafana/plugins/yesoreyeram-infinity-datasource/) (JSONata parser) instead of the deprecated JSON API, examples migrated
* New option: `Show root`
* Bundle size reduced from 442 KB to 6 KB

### Breaking changes

* Handlebars template engine removed, only the `${field}` syntax is supported. Migration: replace `{{field}}` by `${field}`.
* `printPodColumn` removed: use the kubectl columns of [kubeproxy-ext](https://github.com/pgillich/kubeproxy-ext) (for example `${Status}` from `$v.kubectl.Status`), or build the text in the JSONata query.
* `null` values are shown as `undefined` (same as missing fields).
* A field with the same name as the Serie column name is an error.

### Bug fixes

* Serie column is not added to the query result data frames anymore
* Leaves with the same label are not merged anymore
* Empty list returned by Infinity is shown as an empty tree

<!-- 0.2.0 END -->

<!-- 0.1.9 START -->

## 0.1.9 (2022-06-)

### Features and enhancements

### Bug fixes

* Remove kubernetes/client-node dependency
* Handling empty and undefined JSON list

<!-- 0.1.9 END -->

<!-- 0.1.8 START -->

## 0.1.8 (2022-02-)

### Features and enhancements

* Add [Handlebars](https://github.com/handlebars-lang/handlebars.js) template engine.
* Add generated [@kubernetes/client-node](https://www.npmjs.com/package/@kubernetes/client-node) model to the source code
* Add `kubectl get pod -o wide`-like column evaluating to Handlebars template engine.

### Bug fixes

* Better handling empty JSON list
* Kubernetes developer info

<!-- 0.1.8 END -->

<!-- 0.1.7 START -->

## 0.1.7 (2022-05-26)

### Features and enhancements

Signed plugin.

### Bug fixes

<!-- 0.1.6 START -->

## 0.1.6 (2022-02-01)

The first version to send it to Grafana for jury.

### Features and enhancements

### Bug fixes

<!-- 0.1.6 END -->
