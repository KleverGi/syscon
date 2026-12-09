import { useState, type FormEvent } from 'react';
import { AccountLayout } from '../components/account/AccountLayout';
import { CloseIcon, UserIcon } from '../components/icons';
import { initials } from '../lib/auth';
import { formatDateTime } from '../lib/orders';
import { documentError, joinSpanish, missingProfileData } from '../lib/profile';
import { api } from '../services/api';
import { useShop } from '../state';
import type { Profile, ProfileInput } from '../types';
import { ErrorBox, Loading, useData } from '../ui';
import '../../css/storefront.css';
import '../../css/profile.css';

const REMINDER_KEY = 'syscon.profile-reminder-closed';

const fullName = (profile: Profile) =>
  [profile.firstName, profile.lastName].filter((part) => part?.trim()).join(' ') || profile.email;

/**
 * "Mi perfil": who is signed in and their data, edited right here (name, mobile and
 * identity document). Opened from the account menu.
 */
export function ProfileHome() {
  const { data, error, loading, reload } = useData(api.profile);
  // The saved profile replaces the loaded one, so the name and reminder update at once.
  const [saved, setSaved] = useState<Profile | null>(null);
  const profile = saved ?? data;
  const [reminderClosed, setReminderClosed] = useState(
    () => sessionStorage.getItem(REMINDER_KEY) === '1',
  );
  const missing = profile ? missingProfileData(profile) : [];
  const completeNow = () =>
    document.getElementById(profile?.phone ? 'profile-document-type' : 'profile-phone')?.focus();

  return (
    <AccountLayout title="Mi perfil">
      {loading ? (
        <Loading />
      ) : error || !profile ? (
        <ErrorBox message={error || 'No se pudo cargar tu perfil.'} retry={reload} />
      ) : (
        <div className="profile-home">
          <header className="profile-identity">
            <span className="profile-avatar" aria-hidden="true">
              {initials(profile)}
            </span>
            <div>
              <h1>{fullName(profile)}</h1>
              <p>{profile.email}</p>
            </div>
          </header>
          {missing.length > 0 && !reminderClosed && (
            <div className="profile-reminder" role="status">
              <UserIcon size={22} />
              <p>Agrega tu {joinSpanish(missing)} para comprar más rápido.</p>
              <button type="button" className="button button-primary" onClick={completeNow}>
                Completar
              </button>
              <button
                type="button"
                className="profile-reminder-close"
                aria-label="Cerrar aviso"
                onClick={() => {
                  sessionStorage.setItem(REMINDER_KEY, '1');
                  setReminderClosed(true);
                }}
              >
                <CloseIcon />
              </button>
            </div>
          )}
          <section className="portal-card profile-data" aria-labelledby="profile-data-title">
            <div>
              <h2 id="profile-data-title">Información de tu perfil</h2>
              <p className="profile-section-text">
                Usamos estos datos para tus pedidos, entregas y comprobantes.
              </p>
            </div>
            <DataForm profile={profile} onSaved={setSaved} />
          </section>
          <DeleteAccount profile={profile} onChange={setSaved} />
        </div>
      )}
    </AccountLayout>
  );
}

/**
 * "Eliminar mi cuenta": it is a request. The superadmin reviews it (for example, that no order is
 * on its way) and approves or rejects it; until then the account works and it can be cancelled.
 */
function DeleteAccount({
  profile,
  onChange,
}: {
  profile: Profile;
  onChange: (profile: Profile) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requested = profile.deletionRequestedAt;
  const run = async (action: () => Promise<Profile>) => {
    setBusy(true);
    setError('');
    try {
      onChange(await action());
      setOpen(false);
      setReason('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="portal-card profile-delete" aria-labelledby="profile-delete-title">
      <div>
        <h2 id="profile-delete-title">Eliminar cuenta</h2>
        <p className="profile-section-text">
          Tu solicitud la revisa el equipo de SYSCON. Al aprobarla borramos tus datos personales y
          ya no podrás ingresar. Tus comprobantes electrónicos se conservan, como exige la SUNAT.
        </p>
      </div>
      {error && <ErrorBox message={error} />}
      {requested ? (
        <>
          <p className="notice" role="status">
            Enviaste tu solicitud el {formatDateTime(requested)}; mientras la revisamos, tu cuenta
            sigue activa.
          </p>
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => void run(api.cancelAccountDeletion)}
          >
            {busy ? 'Cancelando…' : 'Cancelar solicitud'}
          </button>
        </>
      ) : open ? (
        <form
          className="profile-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => api.requestAccountDeletion(reason.trim()));
          }}
        >
          <label className="field">
            <span>
              ¿Por qué quieres eliminarla? <small>(opcional)</small>
            </span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={3}
            />
          </label>
          <div className="profile-delete-actions">
            <button type="submit" className="button button-danger" disabled={busy}>
              {busy ? 'Enviando…' : 'Enviar solicitud'}
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              No, mantener mi cuenta
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="button button-danger" onClick={() => setOpen(true)}>
          Solicitar eliminación de mi cuenta
        </button>
      )}
    </section>
  );
}

function Saved({ message }: { message: string }) {
  return message ? (
    <p className="notice" role="status">
      {message}
    </p>
  ) : null;
}

function DataForm({ profile, onSaved }: { profile: Profile; onSaved: (profile: Profile) => void }) {
  const { reloadUser } = useShop();
  const [form, setForm] = useState({
    firstName: profile.firstName ?? '',
    lastName: profile.lastName ?? '',
    phone: profile.phone ?? '',
    documentType: profile.documentType === 'RUC' ? '' : (profile.documentType ?? ''),
    documentNumber: profile.documentType === 'RUC' ? '' : (profile.documentNumber ?? ''),
  });
  const [contactConsent, setContactConsent] = useState(Boolean(profile.contactConsent));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name: keyof typeof form) => ({
    value: form[name],
    onChange: (event: { target: { value: string } }) => {
      setForm((current) => ({ ...current, [name]: event.target.value }));
      setSaved('');
    },
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const phone = form.phone.replace(/\s/g, '');
    if (!form.firstName.trim()) return setError('Escribe tu nombre.');
    if (phone && !/^9\d{8}$/.test(phone))
      return setError('El celular debe tener 9 dígitos y empezar con 9.');
    const documentProblem = documentError(form.documentType, form.documentNumber);
    if (documentProblem) return setError(documentProblem);
    setBusy(true);
    setError('');
    try {
      const input: ProfileInput = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: phone || null,
        documentType: (form.documentType || null) as ProfileInput['documentType'],
        documentNumber: form.documentNumber.trim() || null,
        contactConsent,
      };
      onSaved(await api.updateProfile(input));
      await reloadUser(); // the header shows the new name
      setSaved('Guardamos tus datos.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="profile-form" onSubmit={(event) => void submit(event)} noValidate>
      <div className="profile-form-row">
        <label className="field">
          <span>Nombre</span>
          <input {...field('firstName')} required maxLength={80} autoComplete="given-name" />
        </label>
        <label className="field">
          <span>Apellidos (opcional)</span>
          <input {...field('lastName')} maxLength={80} autoComplete="family-name" />
        </label>
      </div>
      <label className="field">
        <span>E-mail</span>
        <input value={profile.email} readOnly disabled />
      </label>
      <label className="field">
        <span>Celular</span>
        <input
          {...field('phone')}
          id="profile-phone"
          type="tel"
          inputMode="numeric"
          maxLength={9}
          placeholder="9XXXXXXXX"
          autoComplete="tel-national"
          aria-describedby="profile-phone-help"
        />
        <small id="profile-phone-help">
          Te contactamos por aquí para coordinar tus entregas. También puedes ingresar con él.
        </small>
      </label>
      <div className="profile-form-row">
        <label className="field">
          <span>Tipo de documento</span>
          <select {...field('documentType')} id="profile-document-type">
            <option value="">Sin documento</option>
            <option value="DNI">DNI</option>
            <option value="CE">Carné de extranjería</option>
            <option value="PASAPORTE">Pasaporte</option>
          </select>
        </label>
        <label className="field">
          <span>Número de documento</span>
          <input
            {...field('documentNumber')}
            maxLength={15}
            inputMode={form.documentType === 'DNI' ? 'numeric' : 'text'}
            disabled={!form.documentType}
          />
        </label>
      </div>
      <label className="profile-check">
        <input
          type="checkbox"
          checked={contactConsent}
          onChange={(event) => {
            setContactConsent(event.target.checked);
            setSaved('');
          }}
        />
        <span>Acepto que me contacten por SMS y WhatsApp.</span>
      </label>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <Saved message={saved} />
      <button type="submit" className="button button-primary" disabled={busy}>
        {busy ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </form>
  );
}
