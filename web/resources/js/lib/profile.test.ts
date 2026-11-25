import { describe, expect, it } from 'vitest';
import { documentError, joinSpanish, missingProfileData } from './profile';
import type { Profile } from '../types';

const profile = (patch: Partial<Profile> = {}): Profile => ({
  email: 'ana@correo.com',
  firstName: 'Ana',
  lastName: null,
  documentType: null,
  documentNumber: null,
  phone: null,
  ...patch,
});

describe('profile reminders', () => {
  it('lists the checkout data still missing', () => {
    expect(missingProfileData(profile())).toEqual(['celular', 'documento de identidad']);
    expect(missingProfileData(profile({ phone: '987654321' }))).toEqual(['documento de identidad']);
    expect(
      missingProfileData(
        profile({ phone: '987654321', documentType: 'DNI', documentNumber: '12345678' }),
      ),
    ).toEqual([]);
  });

  it('joins the items in Spanish', () => {
    expect(joinSpanish(['celular', 'documento de identidad'])).toBe(
      'celular y documento de identidad',
    );
    expect(joinSpanish(['celular'])).toBe('celular');
  });
});

describe('document check', () => {
  it('accepts an empty document and validates DNI and other documents', () => {
    expect(documentError('', '')).toBe('');
    expect(documentError('DNI', '')).toBe('Escribe el número de documento.');
    expect(documentError('', '12345678')).toBe('Elige el tipo de documento.');
    expect(documentError('DNI', '1234567')).toBe('El DNI debe tener 8 dígitos.');
    expect(documentError('DNI', '12345678')).toBe('');
    expect(documentError('CE', 'AB-123')).not.toBe('');
    expect(documentError('PASAPORTE', 'AB12345')).toBe('');
  });
});
