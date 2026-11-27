/**
 * Risk of each module the superadmin can give an admin: what a mistake or a misuse could cost.
 * Moving money is critical; SUNAT documents, high; changing data, medium; only reading, low.
 */
export type RiskLevel = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';

const moduleRisk: Record<string, RiskLevel> = {
  'reports:view': 'BAJO',
  'audit:view': 'BAJO',
  'catalog:write': 'MEDIO',
  'orders:manage': 'MEDIO',
  'inventory:manage': 'MEDIO',
  'invoices:submit': 'ALTO',
  'payments:confirm': 'CRITICO',
  'cash:manage': 'CRITICO',
  'sales:create': 'CRITICO',
};

export const riskLabels: Record<RiskLevel, string> = {
  BAJO: 'Riesgo bajo',
  MEDIO: 'Riesgo medio',
  ALTO: 'Riesgo alto',
  CRITICO: 'Riesgo crítico',
};

/** Why a module has its level, in a few words. */
export const riskReasons: Record<RiskLevel, string> = {
  BAJO: 'Solo consulta información.',
  MEDIO: 'Cambia datos, sin tocar dinero.',
  ALTO: 'Emite y anula comprobantes SUNAT.',
  CRITICO: 'Mueve dinero.',
};

export const moduleRiskLevel = (permission: string): RiskLevel | null =>
  moduleRisk[permission] ?? null;
