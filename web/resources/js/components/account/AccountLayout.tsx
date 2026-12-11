import { Header } from '../layout/Header';
import { BackToPanel } from '../layout/BackToPanel';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { canUseBackoffice, displayName, initials, isSuperadmin } from '../../lib/auth';
import { useShop } from '../../state';
import {
  CloseIcon,
  GridIcon,
  HeadsetIcon,
  LogoutIcon,
  MenuIcon,
  ReceiptIcon,
  ShieldIcon,
  StoreIcon,
  UserIcon,
} from '../icons';
import '../../../css/account.css';
import { PageMain } from '../layout/PageMain';

/**
 * Customer portal shell from Figma "Client / Mi cuenta": sidebar with the profile card and the
 * grouped navigation, a top bar with breadcrumb, and the legal footer.
 */
export function AccountLayout({ title, children }: { title: string; children: ReactNode }) {
  const { user, logout } = useShop();
  const staff = canUseBackoffice(user);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  // The page name goes to the browser tab (no breadcrumb in the account header).
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · SYSCON`;
    return () => {
      document.title = previous;
    };
  }, [title]);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 960px)').matches);
  const sidebarRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 960px)');
    const resize = () => {
      setMobile(media.matches);
      if (!media.matches) setOpen(false);
    };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const controls = () =>
      Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [],
      ).filter((element) => element.getClientRects().length);
    controls()[0]?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
      if (event.key !== 'Tab') return;
      const elements = controls();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', keydown);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);
  // Go home first: these pages need a session, so closing it first would jump to sign-in.
  const signOut = async () => {
    setOpen(false);
    navigate('/', { replace: true });
    window.scrollTo({ top: 0 });
    await logout();
  };

  return (
    <div className="portal-shell">
      {/* Same header as the store (search, categories, account and cart), like Mercado Libre. */}
      <Header />
      <div className={`portal${open ? ' is-menu-open' : ''}`}>
        {open && (
          <button
            type="button"
            className="portal-menu-scrim"
            aria-label="Cerrar menú de cuenta"
            onClick={() => setOpen(false)}
            tabIndex={-1}
          />
        )}
        <aside
          ref={sidebarRef}
          id="account-menu"
          className="portal-sidebar"
          aria-label="Mi cuenta"
          role={open ? 'dialog' : undefined}
          aria-modal={open || undefined}
          inert={mobile && !open ? true : undefined}
        >
          <div className="portal-sidebar-heading">
            <p className="portal-sidebar-title">
              <MenuIcon /> Mi cuenta
            </p>
            <button
              type="button"
              className="portal-sidebar-close"
              aria-label="Cerrar menú"
              onClick={() => setOpen(false)}
            >
              <CloseIcon />
            </button>
          </div>
          {user && (
            <div className="portal-user">
              <span className="portal-avatar" aria-hidden="true">
                {initials(user)}
              </span>
              <div>
                <strong>
                  {displayName(user)} <ShieldIcon size={14} />
                </strong>
                <span>{user.email}</span>
                <em>{staff ? 'Compras personales' : 'Cuenta de cliente'}</em>
              </div>
            </div>
          )}
          <nav onClick={() => setOpen(false)}>
            {/* Customers start at their purchases; only staff keep the summary of personal purchases. */}
            {staff && (
              <NavLink to="/cuenta" end>
                <GridIcon size={20} /> Resumen
              </NavLink>
            )}
            <NavLink to="/cuenta/perfil">
              <UserIcon size={20} /> Mi perfil
            </NavLink>
            {!isSuperadmin(user) && (
              <NavLink to="/cuenta/pedidos">
                <ReceiptIcon size={20} /> Mis compras
              </NavLink>
            )}
            <NavLink to="/cuenta/soporte">
              <HeadsetIcon size={20} /> Ayuda y contacto
            </NavLink>
            {staff && (
              <Link to="/admin">
                <StoreIcon size={20} /> Volver a administración
              </Link>
            )}
            <button type="button" onClick={signOut}>
              <LogoutIcon size={20} /> Cerrar sesión
            </button>
          </nav>
        </aside>
        <div className="portal-main" inert={open || undefined}>
          {/* Phones and tablets: opens the account menu (the store header covers the rest). */}
          <div className="portal-topbar">
            <button
              type="button"
              className="portal-menu"
              aria-expanded={open}
              aria-controls="account-menu"
              onClick={() => setOpen((value) => !value)}
            >
              <MenuIcon /> Mi cuenta
            </button>
          </div>
          <PageMain className="portal-content">
            {staff && user && (
              <BackToPanel
                user={user}
                text="Estás en tu cuenta de compras: aquí solo aparecen tus pedidos personales."
              />
            )}
            {children}
          </PageMain>
          <footer className="portal-footer">
            <span>
              © {new Date().getFullYear()} Grupo SYSCON S.A.C. Todos los derechos reservados.
            </span>
            <nav aria-label="Enlaces">
              <Link to="/cuenta/soporte">Ayuda y contacto</Link>
              <Link to="/cuenta/nosotros">Nosotros</Link>
            </nav>
          </footer>
        </div>
      </div>
    </div>
  );
}
