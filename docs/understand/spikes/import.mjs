import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const dependenciesRoot = new URL('../../../node_modules/u5-import/node_modules/', import.meta.url);
const packages = createRequire(new URL('../package.json', dependenciesRoot));
const { BlobReader, TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipReader, ZipWriter } = packages('@zip.js/zip.js');
const ExcelJS = packages('exceljs');
const { chromium } = packages('playwright-core');

const limits = { uploadBytes: 128 * 1024, entryBytes: 256 * 1024, expandedBytes: 512 * 1024,
  entries: 64, rows: 1000, columns: 32 };

async function workbook(surveyRows) {
  const book = new ExcelJS.Workbook();
  book.created = book.modified = new Date('2026-01-01T00:00:00Z');
  book.addWorksheet('survey').addRows(surveyRows);
  book.addWorksheet('choices').addRow(['list_name', 'name']);
  book.addWorksheet('settings').addRow(['form_title', 'Example']);
  return book.xlsx.writeBuffer();
}

const header = ['type', 'label'];
const ordinary = ['text', 'ordinary, "quoted"'];
const clean = await workbook([header, ordinary]);
const formulas = await workbook([header, ['text', { formula: '40+2', result: 7 }], ['text', { formula: '40+2' }]]);
const hugeRows = Array.from({ length: 1500 }, () => ['text', 'a']);
const huge = await workbook([header, ...hugeRows]);

// Keep the compressed fixture small, and bound its real expansion to under 1 MB.
const zipReader = new ZipReader(new BlobReader(new Blob([clean])));
const zipWriter = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
const inflatedPadding = 'x'.repeat(600_000);
for (const entry of await zipReader.getEntries()) {
  if (entry.directory) continue;
  const bytes = await entry.getData(new Uint8ArrayWriter());
  let input = new Uint8ArrayReader(bytes);
  if (entry.filename === 'xl/worksheets/sheet1.xml') {
    const xml = new TextDecoder().decode(bytes);
    input = new TextReader(xml.replace('</worksheet>', `<!--${inflatedPadding}--></worksheet>`));
  }
  await zipWriter.add(entry.filename, input, { level: 9, lastModDate: new Date('2026-01-01T00:00:00Z') });
}
await zipReader.close();
const bomb = await zipWriter.close();
const bombReader = new ZipReader(new Uint8ArrayReader(bomb));
const bombEntry = (await bombReader.getEntries()).find(entry => entry.filename === 'xl/worksheets/sheet1.xml');
assert(bombEntry.uncompressedSize > limits.expandedBytes && bomb.length < limits.uploadBytes);
await bombReader.close();

const csvText = [header.join(','), 'text,"ordinary, ""quoted"""', 'text,"=40+2"'].join('\r\n') + '\r\n';
const fixtures = [
  ['clean.xlsx', clean, 'accepted'], ['formula.xlsx', formulas, 'formula cell'],
  ['huge.xlsx', huge, 'row limit'], ['zip-bomb.xlsx', bomb, 'declared expansion limit'],
  ['clean.csv', csvText, 'accepted'], ['huge.csv', `${header.join(',')}\n${'text,a\n'.repeat(hugeRows.length)}`, 'row limit'],
].map(([name, data, expected]) => ({ name, data: Buffer.from(data).toString('base64'), expected }));

async function browserExperiment({ fixtures, limits }) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  function enforce(condition, reason) {
    if (!condition) throw new Error(reason);
  }

  function xml(bytes) {
    enforce(bytes, 'missing workbook part');
    const source = decoder.decode(bytes);
    enforce(!/<!DOCTYPE/i.test(source), 'XML document type');
    const document = new DOMParser().parseFromString(source, 'application/xml');
    enforce(document.getElementsByTagName('parsererror').length === 0, 'invalid XML');
    return document;
  }

  async function preflight(file, retain, counts) {
    const reader = new zip.ZipReader(new zip.BlobReader(file));
    const parts = new Map();
    try {
      let declared = 0;
      let entries = 0;
      for await (const entry of reader.getEntriesGenerator()) {
        enforce(++entries <= limits.entries, 'ZIP entry limit');
        const name = entry.filename;
        enforce(!entry.encrypted && !parts.has(name) && /^[\w./[\]-]+$/.test(name) &&
          !name.startsWith('/') && !name.split('/').some(part => part === '..' || part === '.'), 'unsupported ZIP entry');
        parts.set(name, entry);
        declared += entry.uncompressedSize;
        enforce(entry.uncompressedSize <= limits.entryBytes && declared <= limits.expandedBytes, 'declared expansion limit');
      }
      for (const [name, entry] of parts) {
        if (entry.directory) continue;
        let size = 0;
        const buffer = retain ? new Uint8Array(entry.uncompressedSize) : null;
        await entry.getData(new WritableStream({ write(chunk) {
          size += chunk.byteLength;
          counts.inflatedBytes += chunk.byteLength;
          enforce(size <= entry.uncompressedSize && counts.inflatedBytes <= limits.expandedBytes, 'actual expansion limit');
          buffer?.set(chunk, size - chunk.byteLength);
        } }), { useWebWorkers: false, checkSignature: true, checkOverlappingEntry: true });
        enforce(size === entry.uncompressedSize, 'ZIP size mismatch');
        if (retain) parts.set(name, buffer);
      }
      return parts;
    } finally {
      await reader.close();
    }
  }

  function capRow(row, rows) {
    enforce(rows <= limits.rows, 'row limit');
    enforce(row.length <= limits.columns, 'column limit');
  }

  async function fullXlsx(file, counts) {
    await preflight(file, false, counts);
    const workbook = new window.ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    counts.materializedRows = Math.max(0, ...workbook.worksheets.map(sheet => sheet.actualRowCount));
    counts.formulaCells = workbook.worksheets.reduce((total, sheet) => {
      sheet.eachRow(row => row.eachCell(cell => { if (cell.type === window.ExcelJS.ValueType.Formula) total++; }));
      return total;
    }, 0);
    enforce(counts.formulaCells === 0, 'formula cell');
    for (const sheet of workbook.worksheets) {
      enforce(sheet.rowCount <= limits.rows, 'row limit');
      enforce(sheet.columnCount <= limits.columns, 'column limit');
    }
    return { sheets: workbook.worksheets.map(sheet => sheet.name), label: workbook.getWorksheet('survey').getCell('B2').value };
  }

  async function focusedXlsx(file, counts) {
    const parts = await preflight(file, true, counts);
    const workbook = xml(parts.get('xl/workbook.xml'));
    const rels = xml(parts.get('xl/_rels/workbook.xml.rels'));
    const manifest = [...workbook.getElementsByTagNameNS('*', 'sheet')];
    const sheets = manifest.map(sheet => sheet.getAttribute('name'));
    let label;
    for (const sheet of manifest) {
      const id = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const rel = [...rels.getElementsByTagNameNS('*', 'Relationship')].find(part => part.getAttribute('Id') === id);
      const target = rel?.getAttribute('Target');
      enforce(rel?.getAttribute('TargetMode') !== 'External' && /^(?:\/xl\/)?worksheets\/sheet\d+\.xml$/.test(target ?? ''),
        'unsupported worksheet target');
      const sheetXml = xml(parts.get(target.startsWith('/') ? target.slice(1) : `xl/${target}`));
      const rows = sheetXml.getElementsByTagNameNS('*', 'row');
      counts.materializedRows = Math.max(counts.materializedRows, rows.length);
      enforce(rows.length <= limits.rows, 'row limit');
      counts.formulaCells += sheetXml.getElementsByTagNameNS('*', 'f').length;
      enforce(counts.formulaCells === 0, 'formula cell');
      for (const row of rows) {
        const cells = [...row.getElementsByTagNameNS('*', 'c')];
        capRow(cells, Number(row.getAttribute('r')));
        for (const cell of cells) {
          const ref = cell.getAttribute('r');
          const column = /^[A-Z]+/.exec(ref)?.[0];
          const position = [...(column ?? '')].reduce((acc, letter) => acc * 26 + letter.charCodeAt(0) - 64, 0);
          enforce(position > 0 && position <= limits.columns, 'column limit');
          if (sheet.getAttribute('name') !== 'survey' || ref !== 'B2') continue;
          const text = cell.getElementsByTagNameNS('*', 'v')[0]?.textContent;
          if (cell.getAttribute('t') === 's') {
            const shared = xml(parts.get('xl/sharedStrings.xml')).getElementsByTagNameNS('*', 'si')[Number(text)];
            label = [...shared.getElementsByTagNameNS('*', 't')].map(element => element.textContent).join('');
          } else {
            label = cell.getElementsByTagNameNS('*', 't')[0]?.textContent ?? text;
          }
        }
      }
    }
    return { sheets, label };
  }

  async function fullCsv(file, counts) {
    const rows = d3.csvParseRows(await file.text());
    counts.materializedRows = rows.length;
    rows.forEach((row, index) => capRow(row, index + 1));
    return { rows };
  }

  function steppedCsv(file, counts) {
    return new Promise((resolve, reject) => {
      const rows = [];
      Papa.parse(file, { delimiter: ',', dynamicTyping: false, skipEmptyLines: true, chunkSize: 4096,
        step({ data, errors }, parser) {
          try {
            enforce(errors.length === 0, 'invalid CSV');
            capRow(data, ++counts.materializedRows);
            rows.push(data);
          } catch (error) {
            reject(error);
            parser.abort();
          }
        }, complete: () => resolve({ rows }), error: reject });
    });
  }

  const observations = [];
  for (const { name, data } of fixtures) {
    const file = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name);
    const readers = name.endsWith('.xlsx') ? [fullXlsx, focusedXlsx] : [fullCsv, steppedCsv];
    for (const reader of readers) {
      const counts = { inflatedBytes: 0, materializedRows: 0, formulaCells: 0 };
      let result;
      let status = 'accepted';
      try {
        enforce(file.size <= limits.uploadBytes, 'upload byte limit');
        result = await reader(file, counts);
      } catch (error) {
        status = error.message;
      }
      observations.push({ fixture: name, reader: reader.name, inputBytes: file.size, ...counts, status, result });
    }
  }
  return observations;
}

const browser = await chromium.launch({ channel: process.env.U5_BROWSER_CHANNEL ?? 'chrome', headless: true, chromiumSandbox: true });
try {
  const page = await browser.newPage({ offline: true });
  const dependencies = ['@zip.js/zip.js/dist/zip-native.min.js', 'exceljs/dist/exceljs.min.js',
    'd3-dsv/dist/d3-dsv.min.js', 'papaparse/papaparse.min.js'];
  for (const dependency of dependencies) {
    await page.addScriptTag({ path: fileURLToPath(new URL(dependency, dependenciesRoot)) });
  }
  const observations = await page.evaluate(browserExperiment, { fixtures, limits });
  const versions = Object.fromEntries([...dependencies.map(path => path.split('/dist/')[0].split('/papaparse.min.js')[0]),
    'playwright-core'].map(name => [name, JSON.parse(readFileSync(new URL(`${name}/package.json`, dependenciesRoot))).version]));
  console.log(JSON.stringify({ browser: browser.version(), node: process.version, versions, limits,
    oversizedSheetRows: hugeRows.length + 1, bombEntryBytes: bombEntry.uncompressedSize }));
  assert.equal(observations.length, fixtures.length * 2);
  for (const observation of observations) {
    console.log(JSON.stringify(observation));
    const expected = fixtures.find(({ name }) => name === observation.fixture).expected;
    assert.equal(observation.status, expected);
    if (observation.fixture === 'clean.xlsx') {
      assert.deepEqual(observation.result, { sheets: ['survey', 'choices', 'settings'], label: ordinary[1] });
    }
    if (observation.fixture === 'clean.csv') assert.deepEqual(observation.result.rows, [header, ordinary, ['text', '=40+2']]);
    if (observation.fixture === 'formula.xlsx') assert.equal(observation.formulaCells, 2);
    if (observation.fixture === 'zip-bomb.xlsx') assert.equal(observation.inflatedBytes, 0);
  }
} finally {
  await browser.close();
}
