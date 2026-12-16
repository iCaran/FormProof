import { crc32, deflateRawSync } from 'node:zlib';

const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
export const sheet = (body) => `<worksheet xmlns="${spreadsheet}"><sheetData>${body}</sheetData></worksheet>`;
export const inline = (address, text) => `<c r="${address}" t="inlineStr"><is><t>${text}</t></is></c>`;
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const relationship = (id, role, target) => `<Relationship Id="${id}" Type="${office}/${role}" Target="${target}"/>`;
export const rels = (...records) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${records.join('')}</Relationships>`;

export const surveyHeaders = ['type', 'name'];
const basics = [
  ['[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  </Types>`],
  ['_rels/.rels', rels(relationship('r1', 'officeDocument', 'xl/workbook.xml'))],
  ['xl/workbook.xml', `<workbook xmlns="${spreadsheet}" xmlns:r="${office}"><sheets><sheet name="survey" sheetId="1" r:id="r1"/></sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', rels(relationship('r1', 'worksheet', 'worksheets/s1.xml'))],
  ['xl/worksheets/s1.xml', sheet(`<row r="1">${inline('A1', surveyHeaders[0])}${inline('B1', surveyHeaders[1])}</row>`)],
];

// Small synthetic archives allow boundary tests without dangerous large files.
export function archive(replacements = [], extras = [], metadata = {}) {
  const overrides = new Map(replacements), local = [], central = [];
  let offset = 0;
  const parts = basics.map(([name, text]) => [name, overrides.has(name) ? overrides.get(name) : text]);
  for (const [name, text] of [...parts, ...extras]) {
    if (text === null) continue;
    const raw = Buffer.from(text), body = deflateRawSync(raw), filename = Buffer.from(name);
    const header = Buffer.alloc(30), entry = Buffer.alloc(46);
    const size = metadata.size ?? raw.length, checksum = metadata.checksum ?? crc32(raw);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(8, 8);
    header.writeUInt32LE(checksum, 14); header.writeUInt32LE(body.length, 18);
    header.writeUInt32LE(size, 22); header.writeUInt16LE(filename.length, 26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(checksum, 16); entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(size, 24); entry.writeUInt16LE(filename.length, 28);
    entry.writeUInt32LE(offset, 42);
    local.push(header, filename, body); central.push(entry, filename);
    offset += header.length + filename.length + body.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return new File([Buffer.concat([...local, directory, end])], 'hostile.xlsx');
}
