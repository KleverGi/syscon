import { describe, expect, it } from 'vitest';
import { validateYape, yapeAllows } from './yape';

describe('validateYape', () => {
  it('accepts a Peruvian mobile number and a 6-digit code, spaces allowed', () => {
    expect(validateYape({ phone: '987 654 321', otp: '123 456' })).toEqual({});
  });

  it('asks for the 9 digits of the phone, starting with 9', () => {
    expect(validateYape({ phone: '87654321', otp: '123456' }).phone).toBeTruthy();
    expect(validateYape({ phone: '887654321', otp: '123456' }).phone).toBeTruthy();
  });

  it('asks for the 6 digits of the approval code', () => {
    expect(validateYape({ phone: '987654321', otp: '12345' }).otp).toBeTruthy();
    expect(validateYape({ phone: '987654321', otp: '' }).otp).toBeTruthy();
  });
});

describe('yapeAllows', () => {
  it('takes purchases up to S/ 2000, not above', () => {
    expect(yapeAllows(1)).toBe(true);
    expect(yapeAllows(2000)).toBe(true);
    expect(yapeAllows(2000.01)).toBe(false);
  });
});
