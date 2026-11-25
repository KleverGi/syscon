import type { Profile } from '../types';

/**
 * Data the store asks for at checkout and is still missing from the profile: the mobile
 * (delivery contact) and an identity document (boletas). Shown as "!" on "Mi perfil".
 */
export function missingProfileData(profile: Profile) {
  const missing: string[] = [];
  if (!profile.phone) missing.push('celular');
  if (!profile.documentNumber) missing.push('documento de identidad');
  return missing;
}

/** "celular y documento de identidad" for the reminder text. */
export const joinSpanish = (items: string[]) =>
  items.length > 1
    ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
    : (items[0] ?? '');

/** Document rules the platform applies, checked before sending. */
export function documentError(type: string, number: string) {
  const value = number.trim();
  if (!type && !value) return '';
  if (!type) return 'Elige el tipo de documento.';
  if (!value) return 'Escribe el número de documento.';
  if (type === 'DNI') return /^\d{8}$/.test(value) ? '' : 'El DNI debe tener 8 dígitos.';
  return /^[A-Za-z0-9]{6,15}$/.test(value)
    ? ''
    : 'El documento debe tener de 6 a 15 letras o números.';
}
