import { afterEach, describe, expect, it, vi } from 'vitest';
import { offerToSavePassword } from './auth';

afterEach(() => vi.unstubAllGlobals());

describe('offerToSavePassword', () => {
  it('stores the e-mail, password and name with the browser password manager', async () => {
    const store = vi.fn().mockResolvedValue(undefined);
    class PasswordCredential {
      constructor(public data: { id: string; password: string; name?: string }) {}
    }
    vi.stubGlobal('window', { PasswordCredential });
    vi.stubGlobal('navigator', { credentials: { store } });

    await offerToSavePassword('ana@correo.com', 'x7#Kp2mQ9!vRt4Lz', 'Ana Pérez');

    expect(store).toHaveBeenCalledOnce();
    expect(store.mock.calls[0][0].data).toEqual({
      id: 'ana@correo.com',
      password: 'x7#Kp2mQ9!vRt4Lz',
      name: 'Ana Pérez',
    });
  });

  it('does nothing in browsers without the Credential Management API', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {});
    await expect(offerToSavePassword('ana@correo.com', 'secreto-largo')).resolves.toBeUndefined();
  });

  it('never fails sign-up when the browser refuses to store', async () => {
    class PasswordCredential {}
    vi.stubGlobal('window', { PasswordCredential });
    vi.stubGlobal('navigator', {
      credentials: { store: vi.fn().mockRejectedValue(new Error('NotAllowedError')) },
    });
    await expect(offerToSavePassword('ana@correo.com', 'secreto-largo')).resolves.toBeUndefined();
  });
});
