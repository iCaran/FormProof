"""Pack the three untrusted CSVs as literal, deterministic XLSForm tables."""
import csv
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

directory = Path(sys.argv[1])
names = ('survey', 'choices', 'settings')
main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
pkg = 'http://schemas.openxmlformats.org/package/2006/'
mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
types = [f'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
         f'<Override PartName="/xl/workbook.xml" ContentType="{mime}sheet.main+xml"/>']
links, sheets = [], []


def relation(i, kind, target):
    return f'<Relationship Id="r{i}" Type="{rel}/{kind}" Target="{target}"/>'


def add(path, xml):
    archive.writestr(zipfile.ZipInfo(path), xml.encode('utf8'), zipfile.ZIP_DEFLATED)


with zipfile.ZipFile(directory / 'form.xlsx', 'w') as archive:
    add('_rels/.rels', f'<Relationships xmlns="{pkg}relationships">' +
        relation(1, 'officeDocument', 'xl/workbook.xml') + '</Relationships>')
    for i, name in enumerate(names, 1):
        path = directory / (name + '.csv')
        if path.stat().st_size > 100000:
            raise ValueError('CSV too large')
        target = f'worksheets/sheet{i}.xml'
        types.append(f'<Override PartName="/xl/{target}" ContentType="{mime}worksheet+xml"/>')
        links.append(relation(i, 'worksheet', target))
        sheets.append(f'<sheet name="{name}" sheetId="{i}" r:id="r{i}"/>')
        rows = []
        with path.open(encoding='utf-8-sig', newline='') as f:
            for r, row in enumerate(csv.reader(f, strict=True), 1):
                if r > 1000 or len(row) > 26 or any(len(s) > 8192 for s in row):
                    raise ValueError('CSV outside study limits')
                cells = ''.join(f'<c r="{chr(65+c)}{r}" t="inlineStr"><is><t xml:space="preserve">{escape(s)}</t></is></c>'
                                for c, s in enumerate(row))
                rows.append(f'<row r="{r}">{cells}</row>')
        add('xl/' + target, f'<worksheet xmlns="{main}"><sheetData>{"".join(rows)}</sheetData></worksheet>')
    add('xl/_rels/workbook.xml.rels', f'<Relationships xmlns="{pkg}relationships">{"".join(links)}</Relationships>')
    add('xl/workbook.xml', f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets>{"".join(sheets)}</sheets></workbook>')
    add('[Content_Types].xml', f'<Types xmlns="{pkg}content-types">{"".join(types)}</Types>')
