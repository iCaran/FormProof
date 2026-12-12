# Browser import

**Go for one bounded ZIP pass with targeted workbook reads, plus Papa Parse for CSV.** Compared in offline headless Chrome 158.0.8127.108 using browser `File` objects. Both paths check upload size, ZIP entry count, declared and actual expansion, CRC and overlapping payloads before handing data to worksheet logic. The full-workbook path uses ExcelJS and a whole-file d3-dsv parse. The targeted path uses zip.js output directly, reads workbook and worksheet XML with `DOMParser`, and uses Papa Parse's per-row CSV callback.

| Fixture | Input bytes | Full workbook / whole CSV | Targeted XLSX / per-row CSV |
| --- | ---: | --- | --- |
| Clean XLSX | 7,696 | Read three sheet names and the quoted label | Same |
| Formula XLSX | 7,697 | Rejected two formula cells | Same |
| Oversized XLSX | 20,664 | Rejected at the 1,000-row cap after materializing 1,501 rows | Same |
| ZIP bomb | 8,205 | Rejected before inflation | Same |
| Clean CSV | 55 | Preserved three rows, quotes and literal `=40+2` | Same |
| Oversized CSV | 10,511 | Materialized all 1,501 rows before rejection | Stopped at the 1,001st delivered row |

The ZIP fixture declares a 600,976-byte worksheet against a 262,144-byte per-entry budget and a 524,288-byte archive expansion budget. Both readers recorded zero inflated bytes for it. The formula workbook used one incorrect cached result and one formula without a cache. Both rejected the workbook on formula metadata. CSV values stayed strings.

**Plan change.** Reuse the bounded ZIP output instead of inflating again with ExcelJS. Stream worksheet XML tokens in the importer so row and column limits can stop worksheet parsing early. The DOM spike materialized the complete oversized worksheet, and its extractor demonstrates workbook relationships and one shared-string field. Validate supported workbook layouts and malformed containers across the intended browsers before selecting production limits. [zip.js](https://github.com/gildas-lormeau/zip.js) · [Papa Parse streaming](https://www.papaparse.com/docs#streaming)

**Reproduce.** From the repository root, with Chrome installed, run:

```sh
npm install --prefix node_modules/u5-import --no-save --package-lock=false --ignore-scripts --no-audit --no-fund "@zip.js/zip.js@2.25.1" exceljs@4.4.0 d3-dsv@3.0.2 papaparse@5.7.1 playwright-core@1.66.0
node docs/understand/spikes/import.mjs
```
