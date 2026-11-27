import { describe, expect, it } from 'vitest';
import { moduleRiskLevel } from './staffRisk';

describe('riesgo de cada módulo', () => {
  it('mover dinero es crítico y solo consultar es bajo', () => {
    expect(moduleRiskLevel('cash:manage')).toBe('CRITICO');
    expect(moduleRiskLevel('payments:confirm')).toBe('CRITICO');
    expect(moduleRiskLevel('sales:create')).toBe('CRITICO');
    expect(moduleRiskLevel('invoices:submit')).toBe('ALTO');
    expect(moduleRiskLevel('catalog:write')).toBe('MEDIO');
    expect(moduleRiskLevel('reports:view')).toBe('BAJO');
  });
  it('un permiso desconocido no tiene nivel', () => {
    expect(moduleRiskLevel('users:manage')).toBeNull();
  });
});
