// Excel'de formül olarak çalışabilecek hücrelerin başına kesme işareti konur
const cell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Türkçe Excel'in doğrudan açtığı biçim: noktalı virgül ve UTF-8 BOM */
export const downloadCsv = (name: string, header: string[], rows: unknown[][]) => {
  const text = [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}-${new Date().toLocaleDateString('sv-SE')}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
