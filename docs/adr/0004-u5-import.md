# ADR 0004 · U5 import spike dependencies

Status: accepted for the throwaway import experiment. Versions were checked against npm and are read from installed manifests in the benchmark output.

| Dependency | Version | Why | Alternative |
| --- | --- | --- | --- |
| @zip.js/zip.js | 2.25.1 | Inspect ZIP metadata and count actual emitted bytes in a browser stream | fflate with an equivalent output budget |
| exceljs | 4.4.0 | Generate XLSX fixtures and provide the full-workbook baseline | SheetJS CE |
| d3-dsv | 3.0.2 | Measure the whole-file CSV baseline with literal strings | Papa Parse whole-file mode |
| papaparse | 5.7.1 | Read a browser File in chunks and abort on the row cap | Custom CSV streaming parser |
| playwright-core | 1.66.0 | Run both paths offline in installed Chrome | Browser driver and local HTML page |

The dependencies install under a dedicated prefix inside the repository's ignored root `node_modules`.
