import type { AssetInput } from '../services/types';
import { ASSET_STATUSES, CATEGORIES } from './inventory';

/** Dışa aktarılan dosya aynı sütunlarla geri alınabilir. */
export const CSV_COLUMNS = [
  'Demirbaş no', 'Kategori', 'Marka ve model', 'Seri no', 'Durum', 'Yer', 'Birim', 'Zimmetli kişi',
  'IP adresi', 'Tedarikçi', 'Alım tarihi', 'Garanti bitişi', 'Not',
];

const key = (text: string) => text.trim().toLocaleLowerCase('tr');

const readText = async (file: File) => {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Türkçe Excel "CSV" seçeneğini bu kodlamayla kaydeder
    return new TextDecoder('windows-1254').decode(bytes);
  }
};

const parse = (text: string): string[][] => {
  const first = text.slice(0, text.search(/\r?\n|$/));
  const separator = [';', '\t', ','].find((s) => first.includes(s)) ?? ';';
  const rows: string[][] = [[]];
  let value = '';
  let quoted = false;
  const endCell = () => {
    rows.at(-1)!.push(value.replace(/^'(?=[=+\-@])/, '').trim());
    value = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') value += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) endCell();
    else if (c === '\n') {
      endCell();
      rows.push([]);
    } else if (c !== '\r') value += c;
  }
  endCell();
  return rows.filter((r) => r.some(Boolean));
};

const readDate = (text: string, line: number) => {
  if (!text) return null;
  const [, d, m, y] = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text) ?? [];
  const iso = y ? `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` : text;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) {
    throw new Error(`${line}. satır: "${text}" tarihi okunamadı. 31.12.2026 biçiminde yazın.`);
  }
  return iso;
};

const choose = (options: { value: string; label: string }[], text: string, fallback: string, name: string, line: number) => {
  if (!text) return fallback;
  const found = options.find((o) => key(o.label) === key(text) || key(o.value) === key(text));
  if (!found) throw new Error(`${line}. satır: "${text}" geçerli bir ${name} değil. Kullanılabilecekler: ${options.map((o) => o.label).join(', ')}.`);
  return found.value;
};

/** Hata olursa satır numarasıyla birlikte ne olduğunu söyleyen bir Error fırlatır. */
export const readAssets = async (file: File): Promise<AssetInput[]> => {
  const [header, ...rows] = parse((await readText(file)).replace(/^\uFEFF/, ''));
  const index = new Map((header ?? []).map((name, i) => [key(name), i]));
  if (!index.has(key('Marka ve model'))) throw new Error('İlk satırda "Marka ve model" başlığı yok. Örnek dosyayı kullanın.');
  if (rows.length === 0) throw new Error('Dosyada başlıktan başka satır yok.');
  return rows.map((row, i) => {
    const line = i + 2;
    const get = (name: string) => row[index.get(key(name)) ?? -1] ?? '';
    return {
      tag: get('Demirbaş no'),
      category: choose(CATEGORIES, get('Kategori'), 'Other', 'kategori', line),
      name: get('Marka ve model'),
      serialNumber: get('Seri no'),
      status: choose(ASSET_STATUSES, get('Durum'), 'InUse', 'durum', line),
      location: get('Yer'),
      department: get('Birim'),
      assignedTo: get('Zimmetli kişi'),
      ipAddress: get('IP adresi'),
      supplier: get('Tedarikçi'),
      purchasedOn: readDate(get('Alım tarihi'), line),
      warrantyEndsOn: readDate(get('Garanti bitişi'), line),
      notes: get('Not'),
      computerId: null,
    };
  });
};
