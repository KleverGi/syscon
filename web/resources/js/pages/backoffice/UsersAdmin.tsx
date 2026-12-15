import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useShop } from '../../state';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { BackToList } from '../../components/backoffice/BackToList';
import { Pagination } from '../../components/shared/Pagination';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { accountStatusLabels, roleLabel } from '../../lib/auth';
import { formatDateTime } from '../../lib/orders';
import { moduleRiskLevel, riskLabels, riskReasons } from '../../lib/staffRisk';
import { api } from '../../services/api';
import type { AccountRole, IssuedPassword, NewAdmin, StaffAccount } from '../../types';
import { useData, ErrorBox, Loading, Empty } from '../../ui';

const PER_PAGE = 20;
const emptyAdmin: NewAdmin = {
  role: 'ADMIN',
  permissions: null,
  email: '',
  firstName: '',
  lastName: '',
  documentType: 'DNI',
  documentNumber: '',
  phone: '',
};

/**
 * Data of a staff member when editing: names, surnames, DNI and mobile are required; the e-mail is
 * optional (empty keeps the current one) but must be valid when written.
 */
function personError(person: Omit<NewAdmin, 'role' | 'permissions'>) {
  if (!person.firstName.trim()) return 'Ingresa los nombres.';
  if (!person.lastName.trim()) return 'Ingresa los apellidos.';
  if (!person.documentNumber.trim()) return 'Ingresa el número de documento.';
  if (person.documentType === 'DNI' && !/^\d{8}$/.test(person.documentNumber.trim()))
    return 'El DNI tiene 8 dígitos.';
  if (!/^9\d{8}$/.test(person.phone.trim())) return 'El celular tiene 9 dígitos y empieza con 9.';
  if (person.email.trim() && !/^\S+@\S+\.\S+$/.test(person.email.trim()))
    return 'El correo no es válido.';
  return null;
}

function adminError(admin: NewAdmin) {
  if (!/^\S+@\S+\.\S+$/.test(admin.email.trim())) return 'Ingresa un correo válido.';
  if (!admin.firstName.trim() || !admin.lastName.trim()) return 'Ingresa nombres y apellidos.';
  if (admin.documentType === 'DNI' && !/^\d{8}$/.test(admin.documentNumber.trim()))
    return 'El DNI tiene 8 dígitos.';
  if (!admin.documentNumber.trim()) return 'Ingresa el número de documento.';
  if (!/^9\d{8}$/.test(admin.phone.trim())) return 'El celular tiene 9 dígitos y empieza con 9.';
  return null;
}

/** Shown once: the platform never returns this password again. */
function IssuedPasswordNotice({
  issued,
  onClose,
}: {
  issued: IssuedPassword;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(issued.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section className="bo-card form-stack" aria-labelledby="issued-title" role="status">
      <h2 id="issued-title">Contraseña temporal de {issued.user.email}</h2>
      <p className="notice success">
        Entrégala a la persona por un medio seguro. <strong>No se volverá a mostrar</strong>: si se
        pierde, puede usar «¿Olvidaste tu contraseña?» al ingresar. Al entrar se le pedirá
        cambiarla.
      </p>
      <p>
        <code className="bo-secret">{issued.temporaryPassword}</code>
      </p>
      <div className="form-actions">
        <button type="button" className="button button-secondary" onClick={copy}>
          {copied ? 'Copiada' : 'Copiar'}
        </button>
        <button type="button" className="button button-primary" onClick={onClose}>
          Ya la entregué
        </button>
      </div>
    </section>
  );
}

function AdminForm({ onCreated }: { onCreated: (issued: IssuedPassword) => void }) {
  const [admin, setAdmin] = useState<NewAdmin>(emptyAdmin);
  const [modules, setModules] = useState<string[]>(STANDARD_PERMISSIONS);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name: Exclude<keyof NewAdmin, 'role' | 'permissions'>) => ({
    value: admin[name],
    onChange: (event: { target: { value: string } }) =>
      setAdmin((current) => ({ ...current, [name]: event.target.value })),
  });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found =
      adminError(admin) ??
      (admin.role === 'ADMIN' && !modules.length ? 'Elige al menos un módulo.' : null);
    if (found) return setError(found);
    setBusy(true);
    setError('');
    try {
      const issued = await api.createAdmin({
        ...admin,
        permissions: admin.role === 'ADMIN' ? chosenModules(withRequirements(modules)) : null,
        email: admin.email.trim(),
        firstName: admin.firstName.trim(),
        lastName: admin.lastName.trim(),
        documentNumber: admin.documentNumber.trim(),
        phone: admin.phone.trim(),
      });
      setAdmin(emptyAdmin);
      onCreated(issued);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="bo-card form-stack"
      onSubmit={submit}
      noValidate
      aria-labelledby="admin-form-title"
    >
      <h2 id="admin-form-title">Registrar usuario</h2>
      <p className="muted">
        1. Registra sus datos · 2. Elige su rol (administrador, vendedor de tienda física o cliente)
        · 3. Si es administrador, marca los módulos que podrá usar. Recibe una contraseña temporal
        que debe cambiar al ingresar.
      </p>
      <div className="field-row">
        <label className="field">
          Correo
          <input type="email" autoComplete="off" maxLength={255} required {...field('email')} />
        </label>
        <label className="field">
          Nombres
          <input maxLength={80} required {...field('firstName')} />
        </label>
        <label className="field">
          Apellidos
          <input maxLength={80} required {...field('lastName')} />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          Documento
          <select {...field('documentType')}>
            <option value="DNI">DNI</option>
            <option value="CE">Carné de extranjería</option>
            <option value="PASAPORTE">Pasaporte</option>
          </select>
        </label>
        <label className="field">
          Número de documento
          <input inputMode="numeric" maxLength={15} required {...field('documentNumber')} />
        </label>
        <label className="field">
          Celular
          <input
            inputMode="tel"
            maxLength={9}
            placeholder="9XXXXXXXX"
            required
            {...field('phone')}
          />
        </label>
      </div>
      <RolePicker
        role={admin.role}
        onRole={(role) => setAdmin((current) => ({ ...current, role }))}
        modules={modules}
        onModules={setModules}
      />
      {error && <ErrorBox message={error} />}
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? 'Registrando…' : `Registrar ${roleNames[admin.role].toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}

type Action =
  'validate' | 'suspend' | 'reactivate' | 'reset' | 'role' | 'approveDeletion' | 'rejectDeletion';
type ConfirmAction = Exclude<Action, 'role'>;
const actionLabels: Record<Action, string> = {
  validate: 'Validar',
  suspend: 'Suspender',
  reactivate: 'Reactivar',
  reset: 'Nueva contraseña',
  role: 'Editar',
  approveDeletion: 'Eliminar cuenta',
  rejectDeletion: 'Rechazar solicitud',
};
const actionHints: Record<ConfirmAction, string> = {
  validate: '¿Verificaste su identidad? La cuenta podrá ingresar.',
  suspend: 'Se cerrarán sus sesiones de inmediato.',
  reactivate: 'Volverá a su estado anterior a la suspensión.',
  reset: 'Se cerrarán sus sesiones y deberá ingresar con la nueva contraseña.',
  approveDeletion:
    'Se borran su nombre, correo, celular y documento, y no podrá volver a ingresar. Sus pedidos y comprobantes se conservan. No se puede deshacer.',
  rejectDeletion: 'La cuenta sigue igual; podrá volver a pedirlo.',
};

/**
 * Permissions the superadmin can give an admin. "Usuarios" stays with the superadmin so nobody
 * below can raise their own access.
 */
const permissionGroups: {
  title: string;
  items: { value: string; label: string; hint: string }[];
}[] = [
  {
    title: 'Operación diaria',
    items: [
      {
        value: 'catalog:write',
        label: 'Catálogo y precios',
        hint: 'Productos, categorías y precios de referencia.',
      },
      {
        value: 'orders:manage',
        label: 'Pedidos y reclamaciones',
        hint: 'Preparar, enviar y entregar pedidos; Libro de Reclamaciones.',
      },
      {
        value: 'payments:confirm',
        label: 'Pagos',
        hint: 'Consultar pagos, rechazos y devoluciones.',
      },
      {
        value: 'invoices:submit',
        label: 'Comprobantes SUNAT',
        hint: 'Emitir boletas, facturas y notas.',
      },
    ],
  },
  {
    title: 'Permisos adicionales',
    items: [
      {
        value: 'sales:create',
        label: 'Venta directa',
        hint: 'Vender y cobrar en la tienda física. Incluye Caja y Comprobantes SUNAT.',
      },
      {
        value: 'cash:manage',
        label: 'Caja',
        hint: 'Abrir, registrar movimientos y cerrar caja. Va con la venta directa.',
      },
      {
        value: 'inventory:manage',
        label: 'Uso interno',
        hint: 'Registrar retiros de productos para uso de la empresa.',
      },
      {
        value: 'reports:view',
        label: 'Reportes',
        hint: 'Ventas, conciliación y resumen del catálogo.',
      },
      {
        value: 'audit:view',
        label: 'Actividad del personal',
        hint: 'Bitácora de cambios del personal.',
      },
    ],
  },
];
const STANDARD_PERMISSIONS = permissionGroups[0].items.map((item) => item.value);
/**
 * What each task needs to be done completely (the platform applies the same rule): selling in the
 * physical store needs the open cash register and issuing the boleta or factura when charging.
 */
const REQUIRES: Record<string, { needs: string[]; by: string }> = {
  'sales:create': { needs: ['cash:manage', 'invoices:submit'], by: 'Venta directa' },
};
/** Modules included by the chosen tasks, with the task that brings each one. */
const includedBy = (modules: string[]) => {
  const included = new Map<string, string>();
  Object.entries(REQUIRES).forEach(([task, { needs, by }]) => {
    if (modules.includes(task)) needs.forEach((need) => included.set(need, by));
  });
  return included;
};
/** The chosen modules plus what their tasks need. */
const withRequirements = (modules: string[]) => [
  ...new Set([...modules, ...includedBy(modules).keys()]),
];

const roleNames: Record<AccountRole, string> = {
  CUSTOMER: 'Cliente',
  ADMIN: 'Administrador',
  SELLER: 'Vendedor de tienda física',
  SUPERADMIN: 'Superadministrador',
};
const roleHints: Record<AccountRole, string> = {
  CUSTOMER: 'Compra en la tienda y ve sus pedidos. No entra al panel.',
  ADMIN: 'Entra al panel y usa solo los módulos que marques abajo.',
  SELLER:
    'Vende y cobra en la tienda física, y entrega los recojos y envíos. Sus módulos son fijos.',
  SUPERADMIN: 'Hay uno solo y no se cambia desde aquí.',
};
const rank: Record<AccountRole, number> = { CUSTOMER: 0, SELLER: 1, ADMIN: 2, SUPERADMIN: 3 };
/** The fixed modules of a physical store seller (the platform gives the same ones). */
const SELLER_MODULES = ['orders:manage', 'sales:create', 'cash:manage', 'invoices:submit'];
/** The standard modules are sent as "no choice", so a later change of the standard reaches them. */
const chosenModules = (modules: string[]) =>
  modules.length === STANDARD_PERMISSIONS.length &&
  STANDARD_PERMISSIONS.every((value) => modules.includes(value))
    ? null
    : modules;

function actionsFor(account: StaffAccount, self: boolean): Action[] {
  if (account.status === 'DELETED' || self) return [];
  const deletion: Action[] = account.deletionRequestedAt
    ? ['approveDeletion', 'rejectDeletion']
    : [];
  return [...deletion, ...roleActions(account)];
}

function roleActions(account: StaffAccount): Action[] {
  // The only superadmin is not changed from the panel, and a store customer gets no role nor
  // permissions (staff accounts are registered as such).
  if (account.role === 'SUPERADMIN' || account.role === 'CUSTOMER') return [];
  // "Editar" also opens with a click on the row.
  if (account.status === 'PENDING') return ['role', 'suspend'];
  if (account.status === 'SUSPENDED') return ['reactivate', 'role'];
  return ['role', 'suspend'];
}

/** The risk of one module, beside its name. */
function ModuleRisk({ permission }: { permission: string }) {
  const level = moduleRiskLevel(permission);
  if (!level) return null;
  return (
    <span className={`users-risk is-${level.toLowerCase()}`} title={riskReasons[level]}>
      {riskLabels[level]}
    </span>
  );
}

/** Role dropdown and, for an admin, the modules (permissions) it may use. */
function RolePicker({
  role,
  onRole,
  modules,
  onModules,
}: {
  role: AccountRole;
  onRole: (role: AccountRole) => void;
  modules: string[];
  onModules: (modules: string[]) => void;
}) {
  const included = includedBy(modules);
  const toggle = (value: string) =>
    onModules(
      modules.includes(value) ? modules.filter((item) => item !== value) : [...modules, value],
    );
  return (
    <div className="users-role-picker">
      <label className="field">
        Rol
        <select value={role} onChange={(event) => onRole(event.target.value as AccountRole)}>
          {/* There is only one superadmin: the panel gives customer or admin. */}
          {(['ADMIN', 'SELLER', 'CUSTOMER'] as AccountRole[]).map((value) => (
            <option key={value} value={value}>
              {roleNames[value]}
            </option>
          ))}
        </select>
        <small>{roleHints[role]}</small>
      </label>
      {role === 'SELLER' && (
        <div className="users-seller-modules" role="group" aria-label="Módulos del vendedor">
          <p>Módulos del vendedor (fijos):</p>
          <ul>
            {permissionGroups
              .flatMap((group) => group.items)
              .filter((item) => SELLER_MODULES.includes(item.value))
              .map((item) => (
                <li key={item.value}>
                  <strong>
                    {item.label} <ModuleRisk permission={item.value} />
                  </strong>
                  <small>{item.hint}</small>
                </li>
              ))}
          </ul>
        </div>
      )}
      {role === 'ADMIN' && (
        <div
          className="users-permissions-groups"
          role="group"
          aria-label="Módulos del administrador"
        >
          {permissionGroups.map((group) => (
            <fieldset key={group.title}>
              <legend>{group.title}</legend>
              {group.items.map((item) => (
                <label key={item.value} className="users-permission">
                  <input
                    type="checkbox"
                    checked={modules.includes(item.value) || included.has(item.value)}
                    disabled={included.has(item.value)}
                    onChange={() => toggle(item.value)}
                  />
                  <span>
                    <strong>
                      {item.label} <ModuleRisk permission={item.value} />
                    </strong>
                    <small>
                      {included.has(item.value)
                        ? `Incluido en ${included.get(item.value)}.`
                        : item.hint}
                    </small>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
          <button
            type="button"
            className="link-button"
            onClick={() => onModules(STANDARD_PERMISSIONS)}
          >
            Usar los módulos estándar (operación diaria)
          </button>
        </div>
      )}
    </div>
  );
}

/** "Editar" of one admin: personal data, role and modules. */
/**
 * State of an admin account at the top of its editor: active or suspended (or pending until it is
 * validated). It changes at once, without a confirmation step.
 */
function AccountStatus({
  account,
  onChanged,
}: {
  account: StaffAccount;
  onChanged: (account: StaffAccount) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = async (call: () => Promise<StaffAccount>) => {
    setBusy(true);
    setError('');
    try {
      onChanged(await call());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const active = account.status === 'ACTIVE';
  return (
    <div className="users-status">
      <span className="users-status-label">Estado</span>
      <div className="users-status-toggle" role="radiogroup" aria-label="Estado de la cuenta">
        <button
          type="button"
          role="radio"
          aria-checked={active}
          className="is-on"
          disabled={busy || active}
          onClick={() =>
            void change(() =>
              // An old account still pending is turned on the same way.
              account.status === 'PENDING'
                ? api.validateUser(account.id)
                : api.reactivateUser(account.id),
            )
          }
        >
          Activa
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!active}
          className="is-off"
          disabled={busy || !active}
          onClick={() => void change(() => api.suspendUser(account.id))}
        >
          Suspendida
        </button>
      </div>
      <small>
        {active
          ? 'Puede ingresar al panel con sus módulos.'
          : account.status === 'SUSPENDED'
            ? 'No puede ingresar: sus sesiones se cerraron.'
            : 'Aún no puede ingresar: actívala para que ingrese.'}
      </small>
      {error && <ErrorBox message={error} />}
    </div>
  );
}

function RoleEditor({
  account: initial,
  onSaved,
  onClose,
  onStatus,
}: {
  account: StaffAccount;
  onSaved: (account: StaffAccount) => void;
  onClose: () => void;
  /** The state changed (applied at once): the list must show it. */
  onStatus: () => void;
}) {
  const [account, setAccount] = useState(initial);
  const current = account.role as AccountRole;
  const [role, setRole] = useState<AccountRole>(current);
  const [modules, setModules] = useState<string[]>(
    current === 'ADMIN' && account.permissions?.length ? account.permissions : STANDARD_PERMISSIONS,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const original = {
    email: account.email,
    firstName: account.firstName ?? '',
    lastName: account.lastName ?? '',
    documentType: (['DNI', 'CE', 'PASAPORTE'].includes(account.documentType ?? '')
      ? account.documentType
      : 'DNI') as NewAdmin['documentType'],
    documentNumber: account.documentNumber ?? '',
    phone: account.phone ?? '',
  };
  const [person, setPerson] = useState(original);
  const field = (name: keyof typeof original) => ({
    value: person[name],
    onChange: (event: { target: { value: string } }) =>
      setPerson((current) => ({ ...current, [name]: event.target.value })),
  });
  const dataChanged = (Object.keys(original) as (keyof typeof original)[]).some(
    (key) => person[key].trim() !== original[key].trim(),
  );
  const name = [account.firstName, account.lastName].filter(Boolean).join(' ') || account.email;
  const lowers = rank[role] < rank[current];
  const save = async () => {
    if (role === 'ADMIN' && !modules.length) return setError('Elige al menos un módulo.');
    const invalid = dataChanged ? personError(person) : null;
    if (invalid) return setError(invalid);
    setBusy(true);
    setError('');
    try {
      let saved = account;
      if (dataChanged)
        saved = await api.updateUser(account.id, {
          // Empty e-mail: the current one stays.
          email: person.email.trim() || original.email,
          firstName: person.firstName.trim(),
          lastName: person.lastName.trim(),
          documentType: person.documentType,
          documentNumber: person.documentNumber.trim(),
          phone: person.phone.trim(),
        });
      const chosen = chosenModules(withRequirements(modules));
      if (role !== current)
        saved = await api.changeUserRole(account.id, role, role === 'ADMIN' ? chosen : null);
      else if (role === 'ADMIN') saved = await api.setUserPermissions(account.id, chosen);
      onSaved(saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const unchanged = role === current && role !== 'ADMIN' && !dataChanged;
  return (
    <section className="bo-card users-permissions" aria-labelledby="users-permissions-title">
      <div>
        <h2 id="users-permissions-title">Editar a {name}</h2>
        <p className="bo-card-sub">
          {account.email} · hoy es {roleNames[current].toLowerCase()}
          {current === 'ADMIN' &&
            (account.customPermissions ? ' con módulos elegidos' : ' con los módulos estándar')}
        </p>
      </div>
      <AccountStatus
        account={account}
        onChanged={(changed) => {
          setAccount(changed);
          onStatus();
        }}
      />
      <fieldset className="users-person">
        <legend>Datos</legend>
        <div className="field-row">
          <label className="field">
            <span>
              Correo <small>(opcional)</small>
            </span>
            <input
              type="email"
              autoComplete="off"
              maxLength={255}
              placeholder={original.email}
              {...field('email')}
            />
          </label>
          <label className="field">
            Nombres (obligatorio)
            <input maxLength={80} {...field('firstName')} />
          </label>
          <label className="field">
            Apellidos (obligatorio)
            <input maxLength={80} {...field('lastName')} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            Documento
            <select {...field('documentType')}>
              <option value="DNI">DNI</option>
              <option value="CE">Carné de extranjería</option>
              <option value="PASAPORTE">Pasaporte</option>
            </select>
          </label>
          <label className="field">
            Número de documento (obligatorio)
            <input maxLength={15} {...field('documentNumber')} />
          </label>
          <label className="field">
            Celular (obligatorio)
            <input inputMode="tel" maxLength={9} placeholder="9XXXXXXXX" {...field('phone')} />
          </label>
        </div>
        {person.email.trim() !== '' &&
          person.email.trim().toLowerCase() !== original.email.toLowerCase() && (
            <small className="field-warning">
              Con un correo nuevo se cierran sus sesiones: ingresará con ese correo.
            </small>
          )}
      </fieldset>
      <RolePicker role={role} onRole={setRole} modules={modules} onModules={setModules} />
      {lowers && (
        <p className="notice" role="note">
          Baja de {roleNames[current].toLowerCase()} a {roleNames[role].toLowerCase()}: se cerrarán
          sus sesiones de inmediato.
        </p>
      )}
      <p className="muted">
        Los cambios se aplican de inmediato; su menú se actualiza en hasta 15 minutos o al volver a
        ingresar.
      </p>
      {error && <ErrorBox message={error} />}
      <div className="bo-inline-confirm">
        <button
          type="button"
          className={lowers ? 'button button-danger' : 'button button-primary'}
          disabled={busy || unchanged}
          onClick={() => void save()}
        >
          {busy
            ? 'Guardando…'
            : role !== current
              ? `Guardar y hacer ${roleNames[role].toLowerCase()}`
              : 'Guardar cambios'}
        </button>
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

/** The two lists: people who work in the panel, and the store's customers. */
type Audience = 'STAFF' | 'CUSTOMER';
const audiences: { value: Audience; title: string; text: string }[] = [
  { value: 'STAFF', title: 'Personal', text: 'Superadministrador, administradores y vendedores' },
  { value: 'CUSTOMER', title: 'Clientes de la tienda', text: 'Quienes compran en la web' },
];
const statusesFor: Record<Audience, string[]> = {
  STAFF: ['ACTIVE', 'SUSPENDED'],
  CUSTOMER: ['ACTIVE', 'DELETED'],
};

export function UsersAdmin() {
  const [audience, setAudience] = useState<Audience>('STAFF');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  // "Pidió eliminar su cuenta" is a filter of its own, shown in the status list.
  const DELETION = 'DELETION_REQUESTED';
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useData(
    () =>
      api.users({
        role: audience === 'CUSTOMER' ? 'CUSTOMER' : role || 'STAFF',
        status: status === DELETION ? '' : status,
        deletion: status === DELETION ? 'requested' : '',
        q,
        page,
      }),
    [audience, role, status, q, page],
    // New sign-ups and changes made by others show up without reloading the page.
    { keepPreviousData: true, refreshEvery: 30 },
  );
  const [issued, setIssued] = useState<IssuedPassword | null>(null);
  // "Registrar usuario" opens its own view, like "Rol y permisos" of one account.
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<{ id: string; action: ConfirmAction } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<StaffAccount | null>(null);
  const { user } = useShop();
  /** Staff accounts open their "Editar" view with a click on the row. */
  const editable = (account: StaffAccount) =>
    audience === 'STAFF' && account.id !== user?.id && actionsFor(account, false).includes('role');
  /*
   * "Editar" and "Registrar usuario" are in the address (?editar=id, ?nuevo=1): the browser's back
   * button returns to the list of users instead of leaving the page.
   */
  const [params, setParams] = useSearchParams();
  const editingId = params.get('editar');
  const creatingView = params.get('nuevo') === '1';
  const openEditor = (account: StaffAccount) => {
    setConfirm(null);
    setMessage('');
    setEditing(account);
    setParams({ editar: account.id });
  };
  const openCreate = () => {
    setMessage('');
    setCreating(true);
    setParams({ nuevo: '1' });
  };
  /** Back to the list from a view: the address loses its view too (without a new history step). */
  const closeView = () => {
    setEditing(null);
    setCreating(false);
    setIssued(null);
    if (params.has('editar') || params.has('nuevo')) setParams({}, { replace: true });
  };
  // The back button (or a link) took the view out of the address: show the list.
  useEffect(() => {
    if (!editingId && editing) setEditing(null);
    if (!creatingView && (creating || issued)) {
      setCreating(false);
      setIssued(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, creatingView]);
  // Opened with ?editar= (a reload, or forward): find that account in the list.
  useEffect(() => {
    if (editingId && !editing && data) {
      const found = data.items.find((item) => item.id === editingId);
      if (found) setEditing(found);
      else setParams({}, { replace: true });
    }
    if (creatingView && !creating && !issued) setCreating(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, creatingView, data]);

  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const run = async (account: StaffAccount, action: ConfirmAction) => {
    setBusy(true);
    setMessage('');
    setActionError('');
    try {
      if (action === 'reset') setIssued(await api.resetUserPassword(account.id));
      else if (action === 'approveDeletion' || action === 'rejectDeletion') {
        await (action === 'approveDeletion'
          ? api.approveDeletion(account.id)
          : api.rejectDeletion(account.id));
        setMessage(
          action === 'approveDeletion'
            ? `${account.email}: cuenta eliminada.`
            : `${account.email}: solicitud de eliminación rechazada; la cuenta sigue activa.`,
        );
      } else {
        const done =
          action === 'validate'
            ? await api.validateUser(account.id)
            : action === 'suspend'
              ? await api.suspendUser(account.id)
              : await api.reactivateUser(account.id);
        setMessage(`${done.email}: ${accountStatusLabels[done.status] ?? done.status}.`);
      }
      setConfirm(null);
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const deletions = data?.items.filter((account) => account.deletionRequestedAt).length ?? 0;

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Registra usuarios y dales un rol: administrador, vendedor de tienda física o cliente. A cada administrador le eliges los módulos que puede usar. El superadministrador es uno solo."
        actions={
          !creating &&
          !issued &&
          !editing && (
            <button type="button" className="button button-primary" onClick={openCreate}>
              Registrar usuario
            </button>
          )
        }
      />
      {creating || issued ? (
        <>
          <BackToList label="Volver a usuarios" onBack={closeView} />
          {issued ? (
            <IssuedPasswordNotice issued={issued} onClose={closeView} />
          ) : (
            <AdminForm
              onCreated={(created) => {
                setIssued(created);
                reload();
              }}
            />
          )}
        </>
      ) : editing ? (
        <>
          <BackToList label="Volver a usuarios" onBack={closeView} />
          <RoleEditor
            key={editing.id}
            account={editing}
            onStatus={reload}
            onClose={closeView}
            onSaved={(saved) => {
              closeView();
              setMessage(
                `${saved.email}: ${roleLabel(`ROLE_${saved.role}`).toLowerCase()}${
                  saved.role === 'ADMIN'
                    ? saved.customPermissions
                      ? ' con módulos elegidos'
                      : ' con los módulos estándar'
                    : ''
                }.`,
              );
              reload();
            }}
          />
        </>
      ) : (
        <section className="bo-card" aria-labelledby="users-title">
          <h2 id="users-title" className="visually-hidden">
            Cuentas
          </h2>
          <div className="users-tabs" role="tablist" aria-label="Listas de usuarios">
            {audiences.map((item) => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={audience === item.value}
                className={audience === item.value ? 'is-active' : undefined}
                onClick={() => {
                  setAudience(item.value);
                  setRole('');
                  setStatus('');
                  setSearch('');
                  setQ('');
                  setPage(1);
                  setConfirm(null);
                }}
              >
                <strong>
                  {item.title}
                  {data?.counts && (
                    <span>
                      {item.value === 'STAFF' ? data.counts.staff : data.counts.customers}
                    </span>
                  )}
                </strong>
                <small>{item.text}</small>
              </button>
            ))}
          </div>
          <form
            className="bo-filters bo-filters-dates"
            onSubmit={(event) => {
              event.preventDefault();
              filter(() => setQ(search.trim()));
            }}
          >
            <label className="field">
              Buscar
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onBlur={() => search.trim() !== q && filter(() => setQ(search.trim()))}
                placeholder={
                  audience === 'STAFF' ? 'Correo o nombre' : 'Correo, nombre o documento'
                }
                maxLength={100}
              />
            </label>
            {audience === 'STAFF' && (
              <label className="field">
                Rol
                <select
                  value={role}
                  onChange={(event) => filter(() => setRole(event.target.value))}
                >
                  <option value="">Todo el personal</option>
                  <option value="SUPERADMIN">Superadministrador</option>
                  <option value="ADMIN">Administrador</option>
                  <option value="SELLER">Vendedor de tienda física</option>
                </select>
              </label>
            )}
            <label className="field">
              Estado
              <select
                value={status}
                onChange={(event) => filter(() => setStatus(event.target.value))}
              >
                <option value="">Todos</option>
                {statusesFor[audience].map((value) => (
                  <option key={value} value={value}>
                    {accountStatusLabels[value] ?? value}
                  </option>
                ))}
                {audience === 'CUSTOMER' && (
                  <option value={DELETION}>Pidió eliminar su cuenta</option>
                )}
              </select>
            </label>
          </form>
          {deletions > 0 && (
            <p className="notice error" role="note">
              {deletions === 1
                ? 'Hay 1 solicitud para eliminar una cuenta'
                : `Hay ${deletions} solicitudes para eliminar cuentas`}{' '}
              en esta página.
            </p>
          )}
          {message && (
            <p className="notice success" role="status">
              {message}
            </p>
          )}
          {actionError && <ErrorBox message={actionError} />}
          {loading ? (
            <Loading />
          ) : error ? (
            <ErrorBox message={error} retry={reload} />
          ) : data?.items.length ? (
            <>
              <div className="table-wrap responsive-table">
                <table className="data-table users-table">
                  <thead>
                    <tr>
                      <th scope="col">{audience === 'STAFF' ? 'Persona' : 'Cliente'}</th>
                      {audience === 'STAFF' && <th scope="col">Rol</th>}
                      <th scope="col">Estado</th>
                      <th scope="col">Último ingreso</th>
                      <th scope="col">Alta</th>
                      <th scope="col">
                        <span className="visually-hidden">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((account) => (
                      <tr
                        key={account.id}
                        className={editable(account) ? 'users-row-link' : undefined}
                        tabIndex={editable(account) ? 0 : undefined}
                        aria-label={
                          editable(account)
                            ? `Editar a ${[account.firstName, account.lastName].filter(Boolean).join(' ') || account.email}`
                            : undefined
                        }
                        onClick={(event) => {
                          // The action buttons of the row keep their own behaviour.
                          if ((event.target as HTMLElement).closest('button, a')) return;
                          if (editable(account)) openEditor(account);
                        }}
                        onKeyDown={(event) => {
                          if (
                            event.key === 'Enter' &&
                            event.target === event.currentTarget &&
                            editable(account)
                          )
                            openEditor(account);
                        }}
                      >
                        <td data-label="Cuenta">
                          <strong>
                            {[account.firstName, account.lastName].filter(Boolean).join(' ') ||
                              account.email}
                          </strong>
                          <small>{account.email}</small>
                          {account.documentNumber && (
                            <small>
                              {account.documentType} {account.documentNumber}
                              {account.phone && ` · ${account.phone}`}
                            </small>
                          )}
                        </td>
                        {audience === 'STAFF' && (
                          <td data-label="Rol">
                            {roleLabel(`ROLE_${account.role}`)}
                            {account.role === 'ADMIN' && account.permissions && (
                              <small>
                                {account.permissions.length}{' '}
                                {account.permissions.length === 1 ? 'permiso' : 'permisos'} ·{' '}
                                {account.customPermissions ? 'personalizados' : 'estándar'}
                              </small>
                            )}
                          </td>
                        )}
                        <td data-label="Estado">
                          <StatusBadge status={account.status} labels={accountStatusLabels} />
                          {account.mustChangePassword && <small>Con contraseña temporal</small>}
                          {account.deletionRequestedAt && (
                            <small className="users-deletion">
                              Pidió eliminar su cuenta el{' '}
                              {formatDateTime(account.deletionRequestedAt)}
                              {account.deletionReason && `: “${account.deletionReason}”`}
                            </small>
                          )}
                        </td>
                        <td data-label="Último ingreso">{formatDateTime(account.lastLoginAt)}</td>
                        <td data-label="Alta">
                          {formatDateTime(account.createdAt)}
                          {account.createdBy && <small>Creada por {account.createdBy}</small>}
                          {account.validatedBy && <small>Validada por {account.validatedBy}</small>}
                        </td>
                        <td data-label="Acciones" className="num">
                          {confirm?.id === account.id ? (
                            <span className="bo-confirm">
                              {actionHints[confirm.action]}
                              <span className="bo-inline-confirm">
                                <button
                                  type="button"
                                  className={
                                    confirm.action === 'suspend' ||
                                    confirm.action === 'approveDeletion'
                                      ? 'button button-danger'
                                      : 'button button-primary'
                                  }
                                  disabled={busy}
                                  onClick={() => run(account, confirm.action)}
                                >
                                  {busy ? 'Procesando…' : actionLabels[confirm.action]}
                                </button>
                                <button
                                  type="button"
                                  className="link-button"
                                  onClick={() => setConfirm(null)}
                                >
                                  Cancelar
                                </button>
                              </span>
                            </span>
                          ) : (
                            <span className="bo-inline-confirm">
                              {account.id === user?.id && <small>Tu cuenta</small>}
                              {actionsFor(account, account.id === user?.id).map((action) => (
                                <button
                                  key={action}
                                  type="button"
                                  className="link-button"
                                  onClick={() => {
                                    if (action === 'role') openEditor(account);
                                    else if (action === 'suspend' || action === 'reactivate')
                                      void run(account, action);
                                    else setConfirm({ id: account.id, action });
                                  }}
                                >
                                  {actionLabels[action]}
                                  <span className="visually-hidden"> {account.email}</span>
                                </button>
                              ))}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pages={Math.ceil(data.total / PER_PAGE)} onChange={setPage} />
            </>
          ) : (
            <Empty title="Sin cuentas" text="No hay cuentas con esos filtros." />
          )}
        </section>
      )}
    </>
  );
}
