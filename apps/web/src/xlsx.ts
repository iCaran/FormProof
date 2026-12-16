import { SaxesParser } from 'saxes';
import type { ImportedForm } from '../../../packages/core/src/model.ts';

const officeRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationshipNamespace = 'http://schemas.openxmlformats.org/package/2006/relationships';
const limit = 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });
function requirePart(test: unknown, message: string): asserts test {
  if (!test) throw new Error(message);
}

async function unzip(file: File) {
  requirePart(file.size <= limit, 'Workbook exceeds 1 MB.');
  const archive = await file.arrayBuffer();
  const bytes = new Uint8Array(archive), view = new DataView(archive);
  const short = (i: number) => view.getUint16(i, true), word = (i: number) => view.getUint32(i, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && (word(end) !== 0x06054b50 || end + 22 + short(end + 20) !== bytes.length)) end--;
  requirePart(end >= Math.max(0, bytes.length - 65557) && word(end + 4) === 0, 'Invalid XLSX archive.');
  const count = short(end + 10), directory = word(end + 16);
  requirePart(count <= 128 && count === short(end + 8) && directory + word(end + 12) === end, 'Unsupported XLSX directory.');
  const entries = new Map<string, { start: number; stop: number; offset: number; size: number; method: number; checksum: number }>();
  let total = 0, cursor = directory;
  for (let i = 0; i < count; i++) {
    requirePart(cursor + 46 <= end && word(cursor) === 0x02014b50, 'Invalid XLSX entry.');
    const flags = short(cursor + 8), method = short(cursor + 10), checksum = word(cursor + 16);
    const length = word(cursor + 20), size = word(cursor + 24), names = short(cursor + 28), offset = word(cursor + 42);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + names));
    cursor += 46 + names + short(cursor + 30) + short(cursor + 32);
    requirePart(/^[\w[\]./-]+$/u.test(name) && !name.startsWith('/') && !/(^|\/)\.{1,2}(\/|$)|\/\//u.test(name) &&
      !entries.has(name) && !/vba|activex|embeddings|externallinks|macrosheets/iu.test(name), 'Unsupported or duplicate workbook part.');
    requirePart(!(flags & ~0x080e) && (method === 0 || method === 8) && size <= limit && (total += size) <= 4 * limit &&
      offset + 30 <= directory && word(offset) === 0x04034b50 && short(offset + 6) === flags && short(offset + 8) === method,
      'Invalid or oversized workbook entry.');
    const start = offset + 30 + short(offset + 26) + short(offset + 28), stop = start + length;
    requirePart(stop <= directory && decoder.decode(bytes.subarray(offset + 30, offset + 30 + short(offset + 26))) === name &&
      [...entries.values()].every((entry) => stop <= entry.offset || offset >= entry.stop), 'Overlapping or mismatched workbook parts.');
    entries.set(name, { start, stop, offset, size, method, checksum });
  }
  requirePart(cursor === end, 'Invalid XLSX directory size.');
  return { names: [...entries.keys()], async read(name: string) {
    const entry = entries.get(name);
    requirePart(entry, `Missing workbook part ${name}.`);
    const source = new Blob([bytes.subarray(entry.start, entry.stop)]).stream();
    const reader = (entry.method ? source.pipeThrough(new DecompressionStream('deflate-raw')) : source).getReader();
    const buffer = new Uint8Array(entry.size);
    let position = 0, crc = -1;
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        requirePart(position + chunk.value.length <= buffer.length, 'Workbook exceeds its declared expansion size.');
        buffer.set(chunk.value, position);
        position += chunk.value.length;
        for (const byte of chunk.value) {
          crc ^= byte;
          for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
        }
      }
      requirePart(position === buffer.length && (~crc >>> 0) === entry.checksum, 'Workbook entry failed its integrity check.');
      return decoder.decode(buffer);
    } finally { await reader.cancel(); }
  } };
}

function parse(xml: string, open: (path: string, get: (name: string) => string, namespace: string) => void,
  close?: (path: string) => void, content?: (path: string, value: string) => void) {
  const stack: string[] = [];
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('Workbook XML cannot contain a document type.'); });
  parser.on('opentag', (tag) => {
    requirePart(stack.push(tag.local) <= 32, 'Workbook XML exceeds the nesting limit.');
    open(stack.join('/'), (name) => name === 'r:id' ? Object.values(tag.attributes).find(({ local, uri }) =>
      local === 'id' && uri === officeRelationships)?.value ?? '' :
      tag.attributes[name]?.value ?? '', tag.uri);
  });
  parser.on('closetag', () => { close?.(stack.join('/')); stack.pop(); });
  parser.on('text', (value) => content?.(stack.join('/'), value));
  parser.on('cdata', (value) => content?.(stack.join('/'), value));
  parser.write(xml).close();
}

export async function importWorkbook(file: File): Promise<ImportedForm> {
  const zip = await unzip(file);
  parse(await zip.read('[Content_Types].xml'), (_path, attr) => {
    requirePart(!/macroenabled|vba|activex/iu.test(attr('ContentType')), 'Active workbook content is unsupported.');
  });
  type Relationship = { type: string; part: string };
  const packageRelationships = new Map<string, Relationship>();
  const workbookRelationships = new Map<string, Relationship>();
  for (const name of zip.names.filter((name) => name.endsWith('.rels'))) {
    const root = name === '_rels/.rels';
    const relationships = root ? packageRelationships : name === 'xl/_rels/workbook.xml.rels' ? workbookRelationships : undefined;
    parse(await zip.read(name), (path, attr, namespace) => {
      if (relationships && (path === 'Relationships' || path === 'Relationships/Relationship')) {
        requirePart(namespace === packageRelationshipNamespace, 'Invalid package relationship namespace.');
      }
      if (path !== 'Relationships/Relationship') return;
      requirePart(attr('TargetMode').toLowerCase() !== 'external', 'External workbook relationships are unsupported.');
      if (!relationships) return;
      const id = attr('Id'), target = attr('Target');
      requirePart(id && !relationships.has(id), root ? 'Duplicate package relationship.' : 'Duplicate workbook relationship.');
      const part = target.startsWith('/') ? target.slice(1) : (root ? '' : 'xl/') + target;
      relationships.set(id, { type: attr('Type'), part });
    });
  }

  const [officeDocument, conflict] = [...packageRelationships.values()].filter(({ type }) =>
    type === `${officeRelationships}/officeDocument`);
  requirePart(officeDocument && !conflict, 'Package must have exactly one office-document relationship.');
  requirePart(officeDocument.part === 'xl/workbook.xml', 'Unsupported workbook target.');

  const sheets = new Map<string, string>();
  parse(await zip.read(officeDocument.part), (path, attr) => {
    if (path === 'workbook/sheets/sheet') {
      const name = attr('name').toLowerCase();
      requirePart(name && !sheets.has(name), 'Invalid or duplicate worksheet name.');
      sheets.set(name, attr('r:id'));
    }
  });
  const parts = new Map<string, string>();
  for (const [name, id] of sheets) {
    const relationship = workbookRelationships.get(id);
    requirePart(relationship, 'Invalid worksheet target.');
    requirePart(relationship.type === `${officeRelationships}/worksheet`, 'Invalid worksheet relationship type.');
    const { part } = relationship;
    requirePart(/^xl\/worksheets\/[\w.-]+\.xml$/u.test(part) && zip.names.includes(part) && !parts.has(part), 'Invalid worksheet target.');
    parts.set(part, name);
  }
  const strings: string[] = [];
  if (zip.names.includes('xl/sharedStrings.xml')) parse(await zip.read('xl/sharedStrings.xml'), (path) => {
    if (path === 'sst/si') requirePart(strings.push('') <= 32_000, 'Too many shared strings.');
  }, undefined, (path, value) => {
    if (/^sst\/si\/(r\/)?t$/u.test(path)) {
      requirePart(strings.at(-1)!.length + value.length <= 8192, 'Shared string exceeds 8,192 characters.');
      strings[strings.length - 1] += value;
    }
  });
  const grids = new Map<string, string[][]>();
  const cell = 'worksheet/sheetData/row/c';
  let characters = 0;
  for (const part of zip.names.filter((name) => /^xl\/worksheets\/[^/]+\.xml$/u.test(name))) {
    const grid: string[][] = [];
    let row = 0, col = 0, type = '', value = '', representation = '';
    parse(await zip.read(part), (path, attr) => {
      requirePart(!path.endsWith('/f'), 'Spreadsheet formulas are unsupported.');
      if (path === 'worksheet/sheetData/row') {
        const index = Number(attr('r') || row + 1);
        requirePart(Number.isInteger(index) && index > row && index <= 1000, 'Invalid row or 1,000-row limit exceeded.');
        row = index;
      }
      if (path === cell) {
        const address = /^([A-Z]{1,2})([1-9]\d*)$/u.exec(attr('r'));
        requirePart(address && Number(address[2]) === row, 'Invalid worksheet cell address.');
        col = [...address[1]].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0);
        requirePart(col <= 64 && grid[row - 1]?.[col - 1] === undefined, 'Duplicate cell or 64-column limit exceeded.');
        type = attr('t'); value = ''; representation = '';
        requirePart(['', 'n', 's', 'inlineStr', 'b', 'str'].includes(type), 'Unsupported spreadsheet cell type.');
      }
      if (path === `${cell}/v` || path === `${cell}/is`) {
        const inline = path === `${cell}/is`;
        requirePart(!representation && inline === (type === 'inlineStr'), 'Invalid or duplicate worksheet cell value.');
        representation = path;
      }
    }, (path) => {
      if (path !== cell) return;
      if (type === 's') {
        requirePart(/^\d+$/u.test(value) && strings[Number(value)] !== undefined, 'Invalid shared string reference.');
        value = strings[Number(value)];
      }
      if (type === 'b') {
        requirePart(value === '1' || value === '0', 'Invalid spreadsheet boolean.');
        value = value === '1' ? 'true' : 'false';
      }
      requirePart(value.length <= 8192, 'Workbook cell exceeds 8,192 characters.');
      requirePart((characters += value.length) <= 4 * limit, 'Decoded workbook text exceeds 4 MB.');
      (grid[row - 1] ??= [])[col - 1] = value;
    }, (path, text) => {
      if (path === `${cell}/v` || /^worksheet\/sheetData\/row\/c\/is\/(r\/)?t$/u.test(path)) {
        requirePart(value.length + text.length <= 8192, 'Workbook cell exceeds 8,192 characters.');
        value += text;
      }
    });
    grids.set(parts.get(part) ?? part, Array.from(grid, (line) => Array.from(line ?? [], (value) => value ?? '')));
  }
  const survey = grids.get('survey');
  requirePart(survey, 'Workbook needs a survey sheet.');
  const [settings = [], ...values] = grids.get('settings') ?? [];
  const issues = settings.flatMap((feature, index) => {
    const row = values.findIndex((entry) => entry[index]?.trim());
    return row >= 0 && !['form_title', 'form_id', 'version', 'default_language'].includes(feature) ?
      [{ feature: feature || 'Unnamed setting', source: `settings row ${row + 2}, column ${index + 1}` }] : [];
  });
  return { survey, choices: grids.get('choices'), issues };
}

/** Recheck bounds when decoded forms return across the worker boundary. */
export function assertImportedForm(form: ImportedForm) {
  requirePart(form && Array.isArray(form.survey), 'Invalid workbook form.');
  let cells = 0, characters = 0;
  for (const grid of [form.survey, form.choices ?? []]) {
    requirePart(Array.isArray(grid) && grid.length <= 1000, 'Invalid workbook rows.');
    for (const row of grid) {
      requirePart(Array.isArray(row) && row.length <= 64 && (cells += row.length) <= 64_000, 'Invalid workbook cells.');
      for (const value of row) requirePart(typeof value === 'string' && value.length <= 8192 &&
        (characters += value.length) <= 4 * limit, 'Invalid or oversized workbook text.');
    }
  }
  requirePart(!form.issues || (Array.isArray(form.issues) && form.issues.length <= 1000), 'Invalid workbook issues.');
  for (const issue of form.issues ?? []) for (const value of [issue?.source, issue?.feature]) {
    requirePart(typeof value === 'string' && value.length <= 8192 &&
      (characters += value.length) <= 4 * limit, 'Invalid workbook issue.');
  }
}
