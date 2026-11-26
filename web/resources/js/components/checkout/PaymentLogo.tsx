import mercadoPagoLogo from '../../../images/payments/mercadopago.svg';
import plinLogo from '../../../images/payments/plin.png';
import yapeLogo from '../../../images/payments/yape.jpg';
import { BuildingIcon } from '../icons';

/** Payment methods with a logo: the online gateway and what the customer pays outside the store. */
export type PaymentBrand = 'MERCADOPAGO' | 'SANDBOX' | 'YAPE' | 'PLIN' | 'TRANSFER';

/**
 * Logos supplied by SYSCON in resources/images/payments: Mercado Pago's official RGB file
 * (its guide asks not to edit the SVG), Yape's app icon and Plin's bubble, scaled for the web.
 */
const logos: Partial<Record<PaymentBrand, string>> = {
  MERCADOPAGO: mercadoPagoLogo,
  YAPE: yapeLogo,
  PLIN: plinLogo,
};

const names: Record<PaymentBrand, string> = {
  MERCADOPAGO: 'Mercado Pago',
  SANDBOX: 'Pasarela de prueba',
  YAPE: 'Yape',
  PLIN: 'Plin',
  TRANSFER: 'Transferencia bancaria',
};

export function PaymentLogo({ brand, size = 40 }: { brand: PaymentBrand; size?: number }) {
  const logo = logos[brand];
  if (logo)
    return (
      <img
        className={`payment-logo is-${brand.toLowerCase()}`}
        src={logo}
        alt={names[brand]}
        width={size}
        height={size}
      />
    );
  // Transfers (and the test gateway) have no brand: a bank icon.
  return (
    <span
      className="payment-logo is-transfer"
      style={{ width: size, height: size }}
      role="img"
      aria-label={names[brand]}
    >
      <BuildingIcon size={Math.round(size * 0.5)} />
    </span>
  );
}
