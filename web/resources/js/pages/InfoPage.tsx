import { Link } from 'react-router-dom';
import { company } from '../components/layout/Header';
import { PageHero, PageSection } from '../components/layout/PageHero';
import { providerLine, useProvider } from '../lib/provider';
import '../../css/storefront.css';

type Block = { title: string; paragraphs: string[] };
type Info = { eyebrow: string; title: string; text: string; updated: string; blocks: Block[] };

/** Replaced on the page by the legal name, RUC and fiscal address (the SUNAT_* settings). */
const PROVIDER = '{PROVEEDOR}';

/**
 * Footer legal pages. Written for how this shop really works (pickup in store or agency shipping,
 * Mercado Pago, electronic invoices) and for the Peruvian rules in force in December 2026: Código
 * de Protección y Defensa del Consumidor (Ley 29571, last changed by DL 1729 of February 2026), the
 * Reglamento del Libro de Reclamaciones (DS 011-2011-PCM and its changes up to DS 101-2022-PCM),
 * Ley 29733 and its Reglamento DS 016-2024-JUS. The sources are in documentacion-legal/.
 */
export const infoPages: Record<string, Info> = {
  'terminos-y-condiciones': {
    eyebrow: 'Legal',
    title: 'Términos y condiciones',
    text: 'Las condiciones con las que vendemos en esta tienda en línea, explicadas de forma sencilla.',
    updated: '9 de diciembre de 2026',
    blocks: [
      {
        title: '1. Quiénes somos y cuándo se aplican',
        paragraphs: [
          `Esta tienda en línea es de ${PROVIDER}. Estos términos se aplican a las compras que haces en esta web. Los aceptas al crear tu cuenta y al confirmar cada compra; los términos que rigen tu compra son los vigentes el día en que la confirmas.`,
          'Si cambiamos estos términos, publicaremos la nueva versión con su fecha. Los cambios no modifican las compras que ya hiciste. Si nos pides una copia de los términos que aceptaste, te la enviamos en un plazo máximo de 15 días hábiles.',
          'Estas condiciones no limitan ni reemplazan los derechos que te da el Código de Protección y Defensa del Consumidor (Ley 29571). Si algo de lo aquí escrito se opusiera a la ley, se aplica la ley.',
        ],
      },
      {
        title: '2. Tu cuenta',
        paragraphs: [
          'Para comprar necesitas una cuenta. Puedes crearla con tu correo o ingresar con tu cuenta de Google. Los datos que registres deben ser verdaderos, y tu contraseña es personal: no la compartas. Para evitar cuentas y accesos automáticos te pedimos marcar la casilla «No soy un robot».',
          'Por seguridad, tu sesión se cierra sola después de un tiempo sin actividad.',
          'Para comprar debes ser mayor de edad, o hacerlo con la autorización de tu padre, madre o tutor.',
          'Puedes pedir que eliminemos tu cuenta desde «Mi perfil». Revisamos la solicitud (por ejemplo, que no tengas un pedido en curso) y te avisamos. Los pedidos y comprobantes ya emitidos se conservan el tiempo que exige la ley tributaria.',
        ],
      },
      {
        title: '3. Precios, ofertas y stock',
        paragraphs: [
          'Todos los precios están en soles (S/) e incluyen el IGV. El total que ves antes de pagar es el que pagas: no cobramos recargos adicionales. El único costo aparte es el flete de la agencia de transporte si eliges envío a provincia, que pagas directamente a la agencia al recoger (punto 5).',
          'Si una oferta tiene un plazo o un stock limitado, lo indicamos en la misma oferta.',
          'Los productos no se reservan en el carrito: el stock se descuenta cuando se confirma tu pago. Por eso cada compra tiene un tiempo para pagarse, que verás en la pantalla de pago; si vence sin pago, la compra se anula sola y no se te cobra nada.',
          'Si un pago se aprueba cuando la compra ya estaba anulada o vencida, o se cobra dos veces, te devolvemos el dinero completo por el mismo medio de pago.',
          'Si un precio publicado tuviera un error evidente, te lo diremos antes de entregarte el pedido y podrás elegir entre seguir con el precio correcto o recibir la devolución total de lo pagado. Nunca te cobraremos un monto distinto sin tu aceptación expresa.',
        ],
      },
      {
        title: '4. Pagos',
        paragraphs: [
          'Los pagos en línea se procesan con Mercado Pago: tarjeta de crédito o débito, Yape y los demás medios que Mercado Pago muestre al pagar. Tus datos de tarjeta los recibe y guarda Mercado Pago; nuestra tienda no los ve ni los almacena. Si eliges guardar una tarjeta, queda guardada en Mercado Pago.',
          'Cuando la tienda ofrezca pagar por transferencia o depósito, lo indicará al pagar: subes tu constancia, la revisamos y te avisamos si el pago fue confirmado.',
          'La compra se confirma cuando el pago es aprobado. Te avisamos por correo.',
        ],
      },
      {
        title: '5. Entrega',
        paragraphs: [
          'Tenemos dos formas de entrega. No hacemos envíos a domicilio.',
          'Retiro en tienda, sin costo: la dirección y el horario se muestran al elegir esta opción. Puedes seguir el estado de tu pedido en «Mis compras» y te contactamos para coordinar cuándo recogerlo. Puede recogerlo la persona que indiques al comprar, mostrando su documento de identidad.',
          'Envío a provincia por agencia de transporte (por ejemplo Shalom, Olva Courier, Marvisur o Cruz del Sur Cargo): llevamos tu pedido a la agencia que elijas y lo recoges en su sucursal de destino. El flete se paga en destino, directamente a la agencia, y no está incluido en el precio. Para el envío compartimos con la agencia el nombre, el celular y el documento de quien recoge.',
          'Coordinamos la entrega contigo por teléfono, WhatsApp o correo. Si no podemos entregarte el pedido en el tiempo acordado, puedes elegir esperar o recibir la devolución de lo pagado.',
        ],
      },
      {
        title: '6. Comprobantes de pago',
        paragraphs: [
          'Cuando se confirma tu pago emitimos automáticamente una boleta o una factura electrónica y la enviamos a SUNAT. Puedes verla y descargarla en el detalle de tu pedido, y también te llega por correo.',
          'Elige el comprobante antes de pagar: la factura requiere el RUC de la empresa, y desde S/ 700 la boleta debe llevar el documento de identidad del comprador. Un comprobante ya emitido no se puede cambiar de boleta a factura ni de titular; si hay un error en el comprobante, lo corregimos con los documentos que permite SUNAT.',
        ],
      },
      {
        title: '7. Garantía',
        paragraphs: [
          'Todo producto que vendemos debe servir para lo que normalmente se usa y corresponder a lo que ofrecimos en la web y en la publicidad. Esa es la garantía legal y no se puede renunciar a ella.',
          'Además, muchos productos tienen garantía del fabricante o de la marca. Su plazo y sus condiciones se indican en la página del producto o en su documentación, y no reducen tus derechos legales.',
          'Si tu producto tiene una falla de fábrica o no es lo que ofrecimos, escríbenos con tu número de pedido o comprobante. Según el caso, tienes derecho a la reparación, al cambio del producto o a la devolución de lo pagado (artículo 97 del Código). El tiempo de reparación no se descuenta del plazo de la garantía, y si cambiamos el producto, la garantía vuelve a empezar.',
        ],
      },
      {
        title: '8. Cambios y devoluciones',
        paragraphs: [
          'Puedes devolver un producto y recibir tu dinero si tiene una falla, si no corresponde a lo que ofrecimos o si no te lo entregamos a tiempo (punto 7).',
          'Si alguna vez una venta se hubiera hecho con presión o información engañosa, tienes 7 días calendario desde que recibiste el producto para pedir la devolución de lo pagado, devolviendo el producto (artículo 59 del Código).',
          'No aceptamos cambios ni devoluciones de productos sin falla por otros motivos, como cambiar de opinión o haber elegido un modelo distinto, porque la ley no lo exige. Antes de comprar, revisa las características y la compatibilidad en la página del producto y, si tienes dudas, consúltanos por Ayuda y contacto.',
          'Las devoluciones de dinero se hacen por el mismo medio con el que pagaste. El tiempo en que el dinero aparece en tu cuenta depende de Mercado Pago o de tu banco.',
        ],
      },
      {
        title: '9. Reclamos y quejas',
        paragraphs: [
          'Puedes escribirnos por los canales de Ayuda y contacto. También tienes a tu disposición nuestro Libro de Reclamaciones virtual, enlazado al pie de todas las páginas: no necesitas cuenta ni haber pagado un pedido para usarlo, y no tiene costo. Al registrar tu hoja recibes su número y una copia en tu correo, y te respondemos en un plazo máximo de 15 días hábiles.',
          'Presentar un reclamo no te impide acudir a otras vías ni es requisito previo para presentar una denuncia ante el INDECOPI.',
        ],
      },
      {
        title: '10. Ley aplicable',
        paragraphs: [
          'Estos términos se rigen por las leyes del Perú, en especial por el Código de Protección y Defensa del Consumidor. Cualquier controversia puede verse ante el INDECOPI o ante los jueces competentes, según elijas.',
        ],
      },
    ],
  },
  privacidad: {
    eyebrow: 'Legal',
    title: 'Política de privacidad',
    text: 'Qué datos personales usamos, para qué, con quién los compartimos y cómo ejerces tus derechos.',
    updated: '9 de diciembre de 2026',
    blocks: [
      {
        title: '1. Quién es responsable de tus datos',
        paragraphs: [
          `El responsable del tratamiento de tus datos personales es ${PROVIDER}. Para cualquier consulta sobre tus datos o para ejercer tus derechos, escríbenos a ${company.email}.`,
          'Tratamos tus datos conforme a la Ley 29733, Ley de Protección de Datos Personales, y su Reglamento (Decreto Supremo 016-2024-JUS).',
        ],
      },
      {
        title: '2. Qué datos usamos',
        paragraphs: [
          'Datos de tu cuenta: nombre, correo, celular, tipo y número de documento, y tu contraseña, que guardamos cifrada. Si ingresas con Google, Google nos da tu nombre y tu correo.',
          'Datos de tus compras: productos, montos, estado de los pedidos y pagos, datos del comprobante (incluidos RUC y razón social si pides factura) y datos de entrega (quién recoge, su celular y documento y, si eliges envío por agencia, la ciudad y la agencia de destino).',
          'Datos del pago: Mercado Pago nos informa si el pago fue aprobado, el medio usado y su número de operación. No recibimos los datos de tu tarjeta.',
          'Lo que escribes en la tienda: tus preguntas y opiniones sobre productos (en las opiniones publicadas solo se muestra tu primer nombre) y las hojas que registres en el Libro de Reclamaciones. También guardamos los productos que viste, para mostrarte tu historial.',
          'Datos técnicos: tu dirección IP, el navegador que usas y registros de inicio de sesión, que usamos para la seguridad de la tienda.',
        ],
      },
      {
        title: '3. Para qué los usamos',
        paragraphs: [
          'Para venderte y entregarte lo que compras: gestionar tu cuenta y tus pedidos, cobrar, emitir y enviar tus comprobantes a SUNAT, coordinar la entrega, darte soporte, atender la garantía y responder tus reclamos y quejas. Estos usos son necesarios para la compra y para cumplir la ley (Ley 29733, artículo 14, numeral 5), por lo que no dependen de un consentimiento aparte.',
          'Para proteger la tienda y a sus clientes: limitar intentos de acceso, detectar el uso automatizado y revisar operaciones sospechosas.',
          'Solo con tu consentimiento: contactarte por SMS y WhatsApp. Es opcional, lo marcas al crear tu cuenta y puedes retirarlo en cualquier momento desmarcándolo en «Mi perfil»; lo aplicamos en un plazo máximo de 10 días. Negarte no afecta tus compras.',
          'No vendemos tus datos ni los usamos para fines distintos de los que aquí se indican. No tomamos decisiones automatizadas ni elaboramos perfiles que produzcan efectos sobre ti.',
        ],
      },
      {
        title: '4. Qué datos son obligatorios',
        paragraphs: [
          'Para crear tu cuenta necesitas nombre, correo y contraseña. Para comprar necesitamos los datos del comprobante y de la entrega; sin ellos no podemos completar la venta. El documento de identidad solo es obligatorio en una boleta desde S/ 700 o para recoger un pedido, y el RUC, en una factura. Todo lo demás es opcional.',
        ],
      },
      {
        title: '5. Con quién los compartimos',
        paragraphs: [
          'Solo con quienes hacen posible tu compra o cuando la ley lo exige:',
          'Mercado Pago, para procesar tus pagos. SUNAT, que recibe cada comprobante electrónico. La agencia de transporte que elijas, si pides envío a provincia. Google, si ingresas con tu cuenta de Google y por la casilla «No soy un robot» (reCAPTCHA). Amazon Web Services, que aloja los servidores de la tienda. Nuestro proveedor de correo, para enviarte avisos y comprobantes. El INDECOPI, los jueces u otras autoridades, cuando lo pidan conforme a ley.',
          'Los servidores de la tienda están en Estados Unidos, y algunos de estos proveedores pueden tratar datos en otros países. Esa transferencia internacional es necesaria para atender tu compra (Ley 29733, artículo 15, numeral 4), y elegimos proveedores que protegen los datos con un nivel de seguridad adecuado.',
        ],
      },
      {
        title: '6. Cuánto tiempo los guardamos',
        paragraphs: [
          'Los datos de tu cuenta, mientras la tengas. Si la eliminas, borramos de ella tu nombre, correo, celular, documento y los datos de compra guardados para la próxima vez.',
          'Los pedidos, pagos y comprobantes, durante el plazo que exige la ley tributaria: cinco años o el plazo de prescripción del tributo, el que sea mayor (Código Tributario, artículo 87).',
          'Las hojas del Libro de Reclamaciones, al menos dos años desde que se presentan, como exige su Reglamento.',
          'Los registros técnicos de seguridad, solo el tiempo necesario para ese fin.',
        ],
      },
      {
        title: '7. Tus derechos y cómo ejercerlos',
        paragraphs: [
          'Puedes pedir información sobre el uso de tus datos, acceder a ellos (incluso en un formato digital para llevarlos a otro proveedor), corregirlos, eliminarlos, oponerte a su uso y retirar tu consentimiento.',
          'Puedes corregir tu nombre, celular y documento en «Mi perfil», retirar ahí el permiso de contacto y pedir la eliminación de tu cuenta. Para lo demás, escríbenos a ' +
            company.email +
            ' indicando qué pides y adjuntando una copia de tu documento de identidad (o el poder de tu representante). Es gratuito.',
          'Respondemos la información en 8 días, el acceso en 20 días y la corrección, eliminación u oposición en 10 días, contados desde el día siguiente a tu solicitud.',
          'Si no estás conforme con nuestra respuesta, puedes presentar una reclamación ante la Autoridad Nacional de Protección de Datos Personales del Ministerio de Justicia y Derechos Humanos.',
        ],
      },
      {
        title: '8. Cómo protegemos tus datos',
        paragraphs: [
          'La tienda funciona con conexión cifrada (HTTPS), las contraseñas se guardan cifradas, cada trabajador solo accede a lo que necesita según su rol y los accesos quedan registrados. Los datos de tarjeta nunca pasan por nuestros servidores.',
          'Si ocurriera un incidente de seguridad que afecte tus datos, te avisaremos y lo comunicaremos a la Autoridad Nacional de Protección de Datos Personales dentro de las 48 horas, como exige el Reglamento.',
        ],
      },
      {
        title: '9. Cookies y almacenamiento del navegador',
        paragraphs: [
          'Usamos solo lo necesario para que la tienda funcione: una cookie de sesión para mantenerte conectado y proteger los formularios, y el almacenamiento de tu navegador para recordar tu carrito y algunas preferencias. La casilla «No soy un robot» de Google usa sus propias cookies para distinguir personas de programas automáticos.',
          'No usamos cookies de publicidad ni de seguimiento. Si borras las cookies, tendrás que volver a ingresar a tu cuenta.',
        ],
      },
      {
        title: '10. Menores de edad',
        paragraphs: [
          'La tienda no está dirigida a menores de 14 años: para usarla necesitan el consentimiento de su padre, madre o tutor. Las personas de 14 a 17 años pueden registrarse por sí mismas, y para comprar se aplica el punto 2 de los Términos y condiciones.',
        ],
      },
      {
        title: '11. Cambios en esta política',
        paragraphs: [
          'Si cambiamos esta política, publicaremos la nueva versión con su fecha. Si quisiéramos usar tus datos para una finalidad nueva, te pediremos antes tu consentimiento.',
        ],
      },
    ],
  },
};

export function InfoPage({ slug }: { slug: keyof typeof infoPages }) {
  const page = infoPages[slug];
  const provider = providerLine(useProvider(), 'Grupo SYSCON Tecnología Informática');
  const fill = (text: string) => text.replaceAll(PROVIDER, provider);
  return (
    <>
      <PageHero eyebrow={page.eyebrow} title={page.title} text={page.text} />
      <PageSection>
        <div className="info-page">
          <p className="info-updated">Última actualización: {page.updated}</p>
          {page.blocks.map((block) => (
            <section key={block.title}>
              <h2>{block.title}</h2>
              {block.paragraphs.map((text) => (
                <p key={text}>{fill(text)}</p>
              ))}
            </section>
          ))}
          <p>
            ¿Tienes dudas? Escríbenos desde <Link to="/contacto">Ayuda y contacto</Link> o, si
            tienes un reclamo, usa el{' '}
            <Link to="/libro-de-reclamaciones">Libro de Reclamaciones</Link>.
          </p>
        </div>
      </PageSection>
    </>
  );
}
