import { useState, type FormEvent } from 'react';
import { useShop } from '../../state';
import { PageHeader } from '../../components/backoffice/PageHeader';
import { BackToList } from '../../components/backoffice/BackToList';
import { Pagination } from '../../components/shared/Pagination';
import { StatusBadge } from '../../components/shared/StatusBadge';
import { accountStatusLabels, roleLabel } from '../../lib/auth';
import { formatDateTime } from '../../lib/orders';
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
        pierde, genera otra. Al ingresar se le pedirá cambiarla.
        {issued.user.status === 'PENDING' &&
          ' La cuenta no podrá ingresar hasta que la valides en la lista de usuarios.'}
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
        1. Registra sus datos · 2. Elige su rol (cliente o administrador) · 3. Si es administrador,
        marca los módulos que podrá usar. Recibe una contraseña temporal que debe cambiar al
        ingresar{admin.role === 'CUSTOMER' ? '.' : '; además espera tu validación.'}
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
  role: 'Rol y permisos',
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
      { value: 'payments:confirm', label: 'Pagos', hint: 'Verificar y confirmar pagos manuales.' },
      { value: 'cash:manage', label: 'Caja', hint: 'Abrir, registrar movimientos y cerrar caja.' },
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
  SUPERADMIN: 'Superadministrador',
};
const roleHints: Record<AccountRole, string> = {
  CUSTOMER: 'Compra en la tienda y ve sus pedidos. No entra al panel.',
  ADMIN: 'Entra al panel y usa solo los módulos que marques abajo.',
  SUPERADMIN: 'Hay uno solo y no se cambia desde aquí.',
};
const rank: Record<AccountRole, number> = { CUSTOMER: 0, ADMIN: 1, SUPERADMIN: 2 };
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
  // The only superadmin is not changed from the panel.
  if (account.role === 'SUPERADMIN') return [];
  if (account.role === 'CUSTOMER') return ['role'];
  if (account.status === 'PENDING') return ['validate', 'role', 'reset', 'suspend'];
  if (account.status === 'SUSPENDED') return ['reactivate', 'role'];
  return ['role', 'reset', 'suspend'];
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
          {(['CUSTOMER', 'ADMIN'] as AccountRole[]).map((value) => (
            <option key={value} value={value}>
              {roleNames[value]}
            </option>
          ))}
        </select>
        <small>{roleHints[role]}</small>
      </label>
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
                    <strong>{item.label}</strong>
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

/** "Rol y permisos" of one account: change its role and, for an admin, its modules. */
function RoleEditor({
  account,
  onSaved,
  onClose,
}: {
  account: StaffAccount;
  onSaved: (account: StaffAccount) => void;
  onClose: () => void;
}) {
  const current = account.role as AccountRole;
  const [role, setRole] = useState<AccountRole>(current);
  const [modules, setModules] = useState<string[]>(
    current === 'ADMIN' && account.permissions?.length ? account.permissions : STANDARD_PERMISSIONS,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = [account.firstName, account.lastName].filter(Boolean).join(' ') || account.email;
  const lowers = rank[role] < rank[current];
  const save = async () => {
    if (role === 'ADMIN' && !modules.length) return setError('Elige al menos un módulo.');
    setBusy(true);
    setError('');
    try {
      const chosen = chosenModules(withRequirements(modules));
      onSaved(
        role !== current
          ? await api.changeUserRole(account.id, role, role === 'ADMIN' ? chosen : null)
          : await api.setUserPermissions(account.id, chosen),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const unchanged = role === current && role !== 'ADMIN';
  return (
    <section className="bo-card users-permissions" aria-labelledby="users-permissions-title">
      <div>
        <h2 id="users-permissions-title">Rol y permisos de {name}</h2>
        <p className="bo-card-sub">
          {account.email} · hoy es {roleNames[current].toLowerCase()}
          {current === 'ADMIN' &&
            (account.customPermissions ? ' con módulos elegidos' : ' con los módulos estándar')}
        </p>
      </div>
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
              ? `Hacer ${roleNames[role].toLowerCase()}`
              : 'Guardar módulos'}
        </button>
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

export function UsersAdmin() {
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
        role,
        status: status === DELETION ? '' : status,
        deletion: status === DELETION ? 'requested' : '',
        q,
        page,
      }),
    [role, status, q, page],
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
  const pending = data?.items.filter((account) => account.status === 'PENDING').length ?? 0;
  const deletions = data?.items.filter((account) => account.deletionRequestedAt).length ?? 0;

  return (
    <>
      <PageHeader
        title="Usuarios"
        description="Registra usuarios y dales un rol: cliente o administrador. A cada administrador le eliges los módulos que puede usar. El superadministrador es uno solo."
        actions={
          !creating &&
          !issued &&
          !editing && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setMessage('');
                setCreating(true);
              }}
            >
              Registrar usuario
            </button>
          )
        }
      />
      {creating || issued ? (
        <>
          <BackToList
            label="Volver a usuarios"
            onBack={() => {
              setCreating(false);
              setIssued(null);
            }}
          />
          {issued ? (
            <IssuedPasswordNotice
              issued={issued}
              onClose={() => {
                setCreating(false);
                setIssued(null);
              }}
            />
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
          <BackToList label="Volver a usuarios" onBack={() => setEditing(null)} />
          <RoleEditor
            key={editing.id}
            account={editing}
            onClose={() => setEditing(null)}
            onSaved={(saved) => {
              setEditing(null);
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
          <h2 id="users-title">Cuentas</h2>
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
                placeholder="Correo o nombre"
                maxLength={100}
              />
            </label>
            <label className="field">
              Rol
              <select value={role} onChange={(event) => filter(() => setRole(event.target.value))}>
                <option value="">Todos</option>
                <option value="SUPERADMIN">Superadministrador</option>
                <option value="ADMIN">Administrador</option>
                <option value="CUSTOMER">Cliente</option>
              </select>
            </label>
            <label className="field">
              Estado
              <select
                value={status}
                onChange={(event) => filter(() => setStatus(event.target.value))}
              >
                <option value="">Todos</option>
                {Object.entries(accountStatusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
                <option value={DELETION}>Pidió eliminar su cuenta</option>
              </select>
            </label>
          </form>
          {pending > 0 && (
            <p className="notice error" role="note">
              {pending === 1 ? 'Hay 1 cuenta pendiente' : `Hay ${pending} cuentas pendientes`} de
              validación en esta página.
            </p>
          )}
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
                      <th scope="col">Cuenta</th>
                      <th scope="col">Rol</th>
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
                      <tr key={account.id}>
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
                                    if (action === 'role') {
                                      setConfirm(null);
                                      setEditing(account);
                                    } else setConfirm({ id: account.id, action });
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
