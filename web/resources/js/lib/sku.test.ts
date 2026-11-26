import { describe, expect, it } from 'vitest';
import { categoryCode, productCode, suggestSku } from './sku';

describe('product codes', () => {
  it('maps catalog categories to three letters', () => {
    expect(categoryCode('Cámaras IP')).toBe('CAM');
    expect(categoryCode('Access Points')).toBe('APT');
    expect(categoryCode('Impresoras')).toBe('IMP');
    expect(categoryCode('')).toBe('GEN');
  });
  it('takes the initials of the important words of the product name', () => {
    expect(productCode('Cámara IP Full HD para interiores', 'Cámaras IP')).toBe('FHI');
    expect(productCode('Cable UTP Cat 6 de 5 metros', 'Cables de red')).toBe('UC6');
    expect(productCode('Router Wi-Fi 6 AX1500', 'Routers')).toBe('WF6');
    expect(productCode('Switch Gigabit', 'Switches')).toBe('GIG');
    expect(productCode('Router', 'Routers')).toBe('ROU');
    expect(productCode('', 'Routers')).toBe('PRD');
  });
  it('suggests the next free number for the category and product', () => {
    const name = 'Cámara IP Full HD para interiores';
    expect(suggestSku('Cámaras IP', name, [])).toBe('CAM-FHI-001');
    expect(suggestSku('Cámaras IP', name, ['cam-fhi-001', 'CAM-FHI-007', 'RTR-FHI-020'])).toBe(
      'CAM-FHI-008',
    );
  });
});
