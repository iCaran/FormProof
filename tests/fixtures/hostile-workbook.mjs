import { crc32, deflateRawSync } from 'node:zlib';

export const sheet = (body) => `<worksheet><sheetData>${body}</sheetData></worksheet>`;
export const inline = (address, text) => `<c r="${address}" t="inlineStr"><is><t>${text}</t></is></c>`;
const basics = [
  ['[Content_Types].xml', '<Types/>'],
  ['xl/workbook.xml', '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="survey" r:id="r1"/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="r1" Target="worksheets/s1.xml"/></Relationships>'],
  ['xl/worksheets/s1.xml', sheet(`<row r="1">${inline('A1', 'type')}${inline('B1', 'name')}</row>`)],
];

// Small synthetic archives allow boundary tests without dangerous large files.
export function archive(replacements = [], extras = [], metadata = {}) {
  const overrides = new Map(replacements), local = [], central = [];
  let offset = 0;
  for (const [name, text] of [...basics.map(([name, text]) => [name, overrides.get(name) ?? text]), ...extras]) {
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
