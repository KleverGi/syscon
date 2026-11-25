import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CloseIcon } from '../icons';

export type HelpTopic = 'login' | 'password';

/** Help text for each sign-in step, written for the SYSCON store. */
const topics: Record<HelpTopic, { title: string; intro: string; steps: ReactNode[] }> = {
  login: {
    title: '¿Cómo inicio sesión en SYSCON?',
    intro: 'Para iniciar sesión en tu cuenta de Grupo SYSCON, sigue estos pasos:',
    steps: [
      <>
        Ingresa a la tienda y selecciona <q>Ingresa</q>, arriba a la derecha.
      </>,
      <>
        Escribe tu e-mail o tu celular de 9 dígitos y selecciona <q>Continuar</q>.
      </>,
      <>
        Escribe tu contraseña y selecciona <q>Iniciar sesión</q>. Si creaste tu cuenta con Google,
        usa el botón <q>Continuar con Google</q>.
      </>,
    ],
  },
  password: {
    title: '¿Qué hago si no recuerdo mi contraseña?',
    intro: 'Si no puedes ingresar con tu contraseña, sigue estos pasos:',
    steps: [
      <>
        Revisa que el e-mail o celular de arriba sea el de tu cuenta. Si no, selecciona{' '}
        <q>Cambiar</q>.
      </>,
      <>
        Selecciona <q>¿Olvidaste tu contraseña?</q>.
      </>,
      <>
        Escríbenos desde el correo de tu cuenta o llámanos: nuestro equipo verificará tu identidad y
        restablecerá tu contraseña.
      </>,
    ],
  },
};

const ThumbIcon = ({ down = false }: { down?: boolean }) => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    style={down ? { transform: 'rotate(180deg)' } : undefined}
  >
    <path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3Z" />
    <path d="M7 10l4-7a2.5 2.5 0 0 1 3 2.6L13.5 9H19a2 2 0 0 1 2 2.3l-1.2 7.6a2.5 2.5 0 0 1-2.5 2.1H7" />
  </svg>
);

/**
 * Side panel with step-by-step help for the sign-in page ("Necesito ayuda"). It is a modal
 * dialog: Escape, the close button or a click outside closes it and focus returns to the link.
 */
export function HelpPanel({ topic, onClose }: { topic: HelpTopic; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [vote, setVote] = useState<'yes' | 'no' | null>(null);
  const help = topics[topic];

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    // showModal() focuses the first button (the close X, with its ring): start on the title
    // instead, so screen readers announce it and nothing looks selected.
    heading.current?.focus();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="help-panel"
      aria-labelledby="help-panel-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click on the backdrop (the dialog element itself) closes the panel.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="help-panel-body">
        <button
          type="button"
          className="help-panel-close"
          onClick={onClose}
          aria-label="Cerrar ayuda"
        >
          <CloseIcon />
        </button>
        <h2 id="help-panel-title" ref={heading} tabIndex={-1}>
          {help.title}
        </h2>
        <p>{help.intro}</p>
        <ol>
          {help.steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      </div>
      <div className="help-panel-feedback">
        {vote ? (
          <p role="status">
            {vote === 'yes' ? (
              '¡Gracias por tu opinión!'
            ) : (
              <>
                Gracias por avisarnos. Si necesitas más ayuda,{' '}
                <Link to="/contacto" onClick={onClose}>
                  escríbenos o llámanos
                </Link>
                .
              </>
            )}
          </p>
        ) : (
          <>
            <p id="help-panel-useful">¿Te fue útil?</p>
            <div role="group" aria-labelledby="help-panel-useful">
              <button type="button" onClick={() => setVote('yes')} aria-label="Sí, me fue útil">
                <ThumbIcon />
              </button>
              <button type="button" onClick={() => setVote('no')} aria-label="No me fue útil">
                <ThumbIcon down />
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
