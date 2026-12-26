# Changelog

<!-- 0.1.10 START -->

## 0.1.10 (2026-12-)

### Features and enhancements

* Grafana 12.4 and 13 support (requires Grafana >= 12.4.0, runs on React 18 and React 19)
* Migrated from deprecated `@grafana/toolkit` to `@grafana/create-plugin` (webpack, TypeScript 6, Jest 30, ESLint 9, Playwright e2e), Node.js 24, npm
* Material-UI tree replaced by a Grafana UI themed tree

### Bug fixes

* Serie column is not added to the query result data frames anymore
* No console logging in the panel (plugin validator `code-rules-console-logging`)

<!-- 0.1.10 END -->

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
