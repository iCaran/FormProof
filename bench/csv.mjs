const headers = {
  'survey.csv': ['type', 'name', 'label', 'relevant', 'required', 'constraint'],
  'choices.csv': ['list_name', 'name', 'label'],
  'settings.csv': ['form_title', 'form_id'],
};

// Match the limits used when the CSVs are packed into a workbook.
function checkSheet(text, header) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > 100000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/u.test(text)) throw Error('Invalid CSV');
  text = text.replace(/^\uFEFF/u, '');
  const rows = [];
  let row = [], field = '', quoted = false, closed = false, started = false;
  const finishField = () => {
    if (field.length > 8192) throw Error('Invalid CSV');
    row.push(field);
    field = '';
    closed = false;
    started = false;
  };
  const finishRow = () => {
    finishField();
    if (row.length !== header.length || rows.length >= 1000) throw Error('Invalid CSV');
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else field += c;
    } else if (c === ',') finishField();
    else if (c === '\n' || c === '\r') {
      finishRow();
      if (c === '\r' && text[i + 1] === '\n') i++;
    } else if (closed) throw Error('Invalid CSV');
    else if (c === '"' && !started) { quoted = true; started = true; }
    else { field += c; started = true; }
  }
  if (quoted) throw Error('Invalid CSV');
  if (started || closed || row.length) finishRow();
  if (!rows.length || header.some((name, i) => rows[0][i] !== name)) throw Error('Invalid CSV');
}

export function parseCsvResponse(raw) {
  let csv;
  try {
    if (typeof raw !== 'string' || raw.length > 100000) throw Error();
    csv = JSON.parse(raw);
  } catch { throw Error('Malformed CSV response'); }
  if (!csv || typeof csv !== 'object' || Array.isArray(csv) ||
      Object.keys(csv).length !== Object.keys(headers).length ||
      Object.keys(headers).some(key => typeof csv[key] !== 'string')) throw Error('Missing CSV');
  for (const [key, header] of Object.entries(headers)) checkSheet(csv[key], header);
  return csv;
}
