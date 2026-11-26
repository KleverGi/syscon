import { normalize } from './catalog';

/**
 * Product codes are built as CATEGORY-PRODUCT-NUMBER, e.g. CAM-FHI-001 for
 * "Cámara IP Full HD para interiores": three letters for the category, three from the
 * product name and a running number per pair. Existing codes are never changed: orders
 * and invoices keep pointing to them.
 */

export type CategoryCode = {
  code: string;
  /** Category name as used in the catalog. */
  name: string;
  /** What goes in the category, shown in the classification guide. */
  includes: string;
  pattern: RegExp;
};

/** Order matters: the first match wins (as in categoryPhoto). */
export const categoryCodes: CategoryCode[] = [
  {
    code: 'CAM',
    name: 'Cámaras IP',
    includes: 'Cámaras de vigilancia, domo, bullet, PTZ, Wi-Fi.',
    pattern: /camara|vigilan|cctv/,
  },
  {
    code: 'ANT',
    name: 'Antivirus',
    includes: 'Licencias de antivirus y seguridad para equipos.',
    pattern: /antivirus|segur/,
  },
  {
    code: 'LIC',
    name: 'Licencias de software',
    includes: 'Windows, Office y otras licencias de programas.',
    pattern: /licenc|software|office|windows/,
  },
  {
    code: 'FIB',
    name: 'Internet de fibra óptica',
    includes: 'Planes de internet y servicios de fibra.',
    pattern: /fibra|internet/,
  },
  {
    code: 'APT',
    name: 'Access Points',
    includes: 'Puntos de acceso Wi-Fi de techo o pared.',
    pattern: /access/,
  },
  {
    code: 'RTR',
    name: 'Routers',
    includes: 'Routers domésticos y empresariales.',
    pattern: /router/,
  },
  {
    code: 'SWT',
    name: 'Switches',
    includes: 'Switches de red administrables y no administrables.',
    pattern: /switch/,
  },
  {
    code: 'RCK',
    name: 'Racks',
    includes: 'Gabinetes, racks y bandejas.',
    pattern: /rack|gabinete/,
  },
  {
    code: 'CBL',
    name: 'Cables de red',
    includes: 'Cables UTP, patch cords y bobinas.',
    pattern: /cable/,
  },
  {
    code: 'ACC',
    name: 'Accesorios de red',
    includes: 'Conectores RJ45, patch panels, herramientas de red.',
    pattern: /accesorio/,
  },
  {
    code: 'CON',
    name: 'Conectividad',
    includes: 'Adaptadores USB, tarjetas de red, antenas.',
    pattern: /conect|adaptador|tarjeta de red/,
  },
  {
    code: 'ALM',
    name: 'Almacenamiento',
    includes: 'Discos duros, SSD, NAS y USB.',
    pattern: /almacen|disco|ssd|nas/,
  },
  {
    code: 'MEM',
    name: 'Memorias',
    includes: 'Memorias RAM para PC y laptop.',
    pattern: /memoria|ram/,
  },
  {
    code: 'PER',
    name: 'Periféricos',
    includes: 'Teclados, mouse, audífonos, webcams.',
    pattern: /periferic|teclado|mouse/,
  },
  {
    code: 'ENE',
    name: 'Energía',
    includes: 'UPS, estabilizadores y supresores.',
    pattern: /energ|ups|estabiliz/,
  },
  {
    code: 'CMP',
    name: 'Computación',
    includes: 'Laptops, PC de escritorio y all-in-one.',
    pattern: /comput|laptop|notebook|\bpc\b/,
  },
];

/** Letters and digits only, without accents, in capitals. */
const letters = (text: string) =>
  normalize(text)
    .replace(/[^a-z0-9]/g, '')
    .toUpperCase();

/** Three-letter code of a category; unknown categories use their first letters, none uses GEN. */
export function categoryCode(category?: string | null) {
  const name = normalize(category ?? '').trim();
  if (!name) return 'GEN';
  const known = categoryCodes.find(({ pattern }) => pattern.test(name));
  return known?.code ?? (letters(name).slice(0, 3).padEnd(3, 'X') || 'GEN');
}

/** Words that say nothing about the product itself. */
const fillers = new Set([
  'de',
  'del',
  'la',
  'el',
  'los',
  'las',
  'para',
  'con',
  'sin',
  'y',
  'en',
  'por',
  'a',
  'un',
  'una',
  'tipo',
  'demo',
]);

/**
 * Three characters for the product: the initials of the important words of its name,
 * skipping fillers and the words already said by the category ("Cámara" in Cámaras IP).
 * With fewer than three such words the first one completes the code.
 */
export function productCode(name?: string | null, category?: string | null) {
  const categoryWords = normalize(category ?? '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const repeatsCategory = (word: string) =>
    categoryWords.some(
      (item) => item === word || item.startsWith(word) || word.startsWith(item.replace(/e?s$/, '')),
    );
  const words = normalize(name ?? '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !fillers.has(word));
  const important = words.filter((word) => !repeatsCategory(word));
  const pool = important.length ? important : words;
  if (!pool.length) return 'PRD';
  let code = pool
    .slice(0, 3)
    .map((word) => word[0])
    .join('');
  if (code.length < 3) code += pool[0].slice(1, 1 + 3 - code.length);
  return letters(code).padEnd(3, 'X');
}

/** Next free code CAT-PRO-001 for the category and product name, skipping codes in use. */
export function suggestSku(
  category: string | null | undefined,
  name: string | null | undefined,
  existing: Iterable<string>,
) {
  const prefix = `${categoryCode(category)}-${productCode(name, category)}-`;
  const used = new Set([...existing].map((sku) => sku.toUpperCase()));
  let highest = 0;
  for (const sku of used) {
    if (!sku.startsWith(prefix)) continue;
    const number = Number(sku.slice(prefix.length));
    if (Number.isInteger(number)) highest = Math.max(highest, number);
  }
  let next = highest + 1;
  while (used.has(`${prefix}${String(next).padStart(3, '0')}`)) next++;
  return `${prefix}${String(next).padStart(3, '0')}`;
}
