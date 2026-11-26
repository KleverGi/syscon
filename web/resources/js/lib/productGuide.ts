import { categoryCodes } from './sku';
import type { ExportTable } from './spreadsheet';

/** Steps to classify and code a product; shown in the panel and in the Excel template. */
export const classificationSteps: [string, string][] = [
  [
    'Elige la categoría',
    'Por lo que ES el producto, no por su marca ni su uso: una cámara Wi-Fi va en Cámaras IP, no en Conectividad. Usa una categoría de la tabla; crea una nueva solo si ninguna encaja.',
  ],
  [
    'Escribe la marca',
    'Tal como la escribe el fabricante (TP-Link, Hikvision). Escríbela siempre igual para que sus productos aparezcan juntos. Si no tiene marca, déjala vacía.',
  ],
  [
    'Nombre claro',
    'Tipo + característica principal + variante. Ejemplo: "Cable UTP Cat 6 de 5 metros", "Cámara IP Full HD para interiores".',
  ],
  [
    'Código de producto',
    'Formato CATEGORÍA-PRODUCTO-NÚMERO. Ejemplo: CAM-FHI-001 para "Cámara IP Full HD para interiores": CAM por la categoría (ver tabla), FHI por las iniciales de las palabras importantes del nombre (Full HD Interiores; no se repite la categoría ni palabras como de, para, con) y 001 como correlativo. Si dejas la celda vacía, el sistema lo genera al importar o al guardar.',
  ],
  [
    'No reutilices códigos',
    'Cada código es de un solo producto y no cambia: los pedidos y comprobantes lo usan. Si el código ya existe, la importación actualiza ese producto.',
  ],
  [
    'Variantes',
    'Cada variante que se vende por separado (otro color, capacidad o largo) es un producto con su propio código; el número final las distingue: CBL-UC6-001 (cable UTP Cat 6 de 1 m), CBL-UC6-002 (de 5 m).',
  ],
];

/** Sheets added after the import sheet in the Excel template. */
export function guideSheets(): ExportTable[] {
  return [
    {
      title: 'Guía - Pasos',
      headers: ['Paso', 'Qué hacer'],
      rows: classificationSteps.map(([step, text], index) => [`${index + 1}. ${step}`, text]),
    },
    {
      title: 'Guía - Categorías',
      headers: ['Categoría', 'Código', 'Qué incluye'],
      rows: categoryCodes.map((item) => [item.name, item.code, item.includes]),
    },
  ];
}
