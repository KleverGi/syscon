import { AccountMenu } from '../layout/AccountMenu';
import { BackToPanel } from '../layout/BackToPanel';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { catalogSearchQuery } from '../../lib/catalog';
import logo from '../../../images/header/logo-grupo-syscon.jpg';
import { canUseBackoffice, displayName, initials, isSuperadmin } from '../../lib/auth';
import { useShop } from '../../state';
import {
  BoxIcon,
  CartIcon,
  CloseIcon,
  ChatIcon,
  ClockIcon,
  GridIcon,
  HelpIcon,
  LogoutIcon,
  MenuIcon,
  SearchIcon,
  ShieldIcon,
  StarIcon,
  StoreIcon,
} from '../icons';
import '../../../css/account.css';
import { PageMain } from '../layout/PageMain';

/**
 * Customer portal shell from Figma "Client / Mi cuenta": sidebar with the profile card and the
 * grouped navigation, a top bar with breadcrumb and search, and the legal footer.
 */
export function AccountLayout({ title, children }: { title: string; children: ReactNode }) {
  const { user, count, logout } = useShop();
  const staff = canUseBackoffice(user);
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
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
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (location.pathname === '/cuenta/productos')
      setQuery(new URLSearchParams(location.search).get('q') ?? '');
  }, [location.pathname, location.search]);
  // Go home first: these pages need a session, so closing it first would jump to sign-in.
  const signOut = async () => {
    setOpen(false);
    navigate('/', { replace: true });
    window.scrollTo({ top: 0 });
    await logout();
  };
  const search = (event: FormEvent) => {
    event.preventDefault();
    navigate({
      pathname: '/cuenta/productos',
      search: catalogSearchQuery(
        location.pathname === '/cuenta/productos' ? location.search : '',
        query,
      ),
    });
  };

  return (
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
          <Link to="/" className="portal-brand" aria-label="Grupo SYSCON, ir al inicio">
            <img className="brand-image" src={logo} alt="" width={180} height={50} />
          </Link>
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
          <p>Mi cuenta</p>
          <NavLink to="/cuenta" end>
            <GridIcon size={18} /> Resumen
          </NavLink>
          <p>Pedidos</p>
          {!isSuperadmin(user) && (
            <NavLink to="/cuenta/pedidos">
              <BoxIcon size={18} /> Mis pedidos
            </NavLink>
          )}
          <NavLink to="/cuenta/productos">
            <SearchIcon size={18} /> Productos
          </NavLink>
          <p>Actividad</p>
          <NavLink to="/cuenta/historial">
            <ClockIcon size={18} /> Historial
          </NavLink>
          <NavLink to="/cuenta/preguntas">
            <ChatIcon size={18} /> Preguntas
          </NavLink>
          <NavLink to="/cuenta/opiniones">
            <StarIcon size={18} /> Opiniones
          </NavLink>
          <p>Ayuda</p>
          <NavLink to="/cuenta/soporte">
            <ChatIcon size={18} /> Ayuda y contacto
          </NavLink>
          {staff && (
            <Link to="/admin">
              <StoreIcon size={18} /> Volver a administración
            </Link>
          )}
          <button type="button" onClick={signOut}>
            <LogoutIcon size={18} /> Cerrar sesión
          </button>
        </nav>
      </aside>
      <div className="portal-main" inert={open || undefined}>
        <header className="portal-topbar">
          <button
            type="button"
            className="portal-menu"
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={open}
            aria-controls="account-menu"
            onClick={() => setOpen((value) => !value)}
          >
            <MenuIcon />
          </button>
          <p className="portal-crumb">
            {staff ? 'Mis compras' : 'Mi cuenta'} <span aria-hidden="true">/</span>{' '}
            <strong>{title}</strong>
          </p>
          <form className="portal-search" role="search" onSubmit={search}>
            <SearchIcon size={16} />
            <label className="visually-hidden" htmlFor="portal-search">
              Buscar productos
            </label>
            <input
              id="portal-search"
              type="search"
              placeholder="Buscar productos..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </form>
          <Link className="portal-store" to="/">
            <StoreIcon size={16} /> Ir a la tienda
          </Link>
          {!isSuperadmin(user) && (
            <Link
              className="portal-icon"
              to="/cuenta/carrito"
              aria-label={
                count ? `Carrito con ${count} ${count === 1 ? 'producto' : 'productos'}` : 'Carrito'
              }
              title="Mi carrito"
            >
              <CartIcon size={20} />
              {count > 0 && (
                <span className="portal-count" aria-hidden="true">
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </Link>
          )}
          <Link className="portal-icon" to="/cuenta/soporte" aria-label="Ayuda">
            <HelpIcon size={20} />
          </Link>
          {user && (
            <div className="portal-account">
              <AccountMenu user={user} onSignOut={() => void signOut()} />
            </div>
          )}
          <Link to="/" className="portal-logo" aria-label="Grupo SYSCON, ir a la tienda">
            <img className="brand-image" src={logo} alt="Grupo SYSCON" width={112} height={32} />
          </Link>
        </header>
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
  );
}
