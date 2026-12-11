import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LoginFlow } from '../components/auth/LoginFlow';
import { SignUpFlow } from '../components/auth/SignUpFlow';
import { loginDestination, offerToSavePassword, safeRedirect } from '../lib/auth';
import { api, ApiError } from '../services/api';
import { useShop } from '../state';
import type { SignUp } from '../types';

/** Sign-in (`/ingresar`) and sign-up (`/registro`): shared session handling for both flows. */
export function Auth({ register = false }: { register?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { reloadUser } = useShop();
  // Page requested before RequireAuth sent the visitor here, e.g. the checkout.
  const requested = location.state as { from?: unknown; fromState?: unknown } | null;
  const requestedFrom = requested?.from;
  // Goes on to the requested page with what it was opened with (the "Comprar ahora" product).
  const goOn = (destination: string) =>
    navigate(destination, {
      replace: true,
      state: destination === requestedFrom ? requested?.fromState : undefined,
    });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const [takenEmail, setTakenEmail] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);
  // Sign-up token already accepted by Google: a second try (e.g. after "e-mail taken") reuses
  // the session pass instead of sending a spent token again.
  const verifiedCaptcha = useRef('');

  // Confirm the new session before leaving: reloadUser() alone swallows errors, which
  // would send the visitor straight back to this form without explanation.
  const finish = async (isNew: boolean) => {
    const signedInUser = await api.me();
    await reloadUser();
    if (isNew) setCreated(true);
    else goOn(loginDestination(signedInUser, requestedFrom));
  };
  const run = async (action: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const signIn = (login: string, password: string) =>
    void run(async () => {
      try {
        await api.login(login, password);
      } catch (e) {
        // 428: the "No soy un robot" check expired or ran out of tries; LoginFlow goes back to it.
        if (e instanceof ApiError && e.status === 428) setCaptchaReset((n) => n + 1);
        throw e;
      }
      await finish(false);
    });
  const withGoogle = (credential: string) =>
    void run(async () => {
      const { created: isNew } = await api.googleLogin(credential);
      await finish(Boolean(isNew));
    });
  const signUp = (profile: SignUp, captcha: string) =>
    void run(async () => {
      setTakenEmail(null);
      // A new or renewed "No soy un robot" token is checked first; the session pass then
      // covers the sign-up and the sign-in right after it.
      if (captcha && captcha !== verifiedCaptcha.current) {
        try {
          await api.captcha(captcha);
          verifiedCaptcha.current = captcha;
        } catch (e) {
          setCaptchaReset((n) => n + 1);
          throw e;
        }
      }
      try {
        await api.register(profile);
      } catch (e) {
        // 409: an account already uses this e-mail; the form explains it next to the field.
        if (e instanceof ApiError && e.status === 409) return setTakenEmail(profile.email);
        // 428: the check expired or ran out of tries; the form asks for a new one.
        if (e instanceof ApiError && e.status === 428) {
          verifiedCaptcha.current = '';
          setCaptchaReset((n) => n + 1);
        }
        throw e;
      }
      await api.login(profile.email, profile.password);
      // Not awaited: Chrome's "save password?" bubble must not hold up the confirmation.
      void offerToSavePassword(profile.email, profile.password, profile.firstName);
      await finish(true);
    });
  // After the confirmation a new account continues where it was going (e.g. paying the
  // product of "Comprar ahora"); otherwise it lands on the home page.
  const onContinue = () => goOn(safeRedirect(requestedFrom, '/'));
  const buying = safeRedirect(requestedFrom, '/').startsWith('/checkout');

  return register ? (
    <SignUpFlow
      busy={busy}
      error={error}
      takenEmail={takenEmail}
      created={created}
      captchaReset={captchaReset}
      onSubmit={signUp}
      onGoogle={withGoogle}
      onContinue={onContinue}
      purchase={buying}
    />
  ) : (
    <LoginFlow
      busy={busy}
      error={error}
      created={created}
      captchaReset={captchaReset}
      onSubmit={signIn}
      onGoogle={withGoogle}
      onContinue={onContinue}
      purchase={buying}
    />
  );
}
