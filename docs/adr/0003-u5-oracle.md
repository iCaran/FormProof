# ADR 0003 · U5 expression spike dependencies

Status: accepted for the throwaway expression experiment. Versions were checked against the npm registry and the installed XPath and jsdom manifests.

| Dependency | Version | Why | Alternative |
| --- | --- | --- | --- |
| @getodk/xpath | 1.1.0 | Exercise ODK's XForms comparison semantics as requested | Browser XPath or JavaRosa |
| jsdom | 31.2.0 | Provide an XML DOM to the ODK adapter in Node | Browser test context |
| temporal-polyfill | 1.0.9 | Satisfy the published ODK bundle's external Temporal import | Build the evaluator from upstream source |

The spike setup verifies the published XPath tarball's registry integrity and uses its compiled code unchanged. It installs under a dedicated prefix inside the repository's ignored root `node_modules`.
