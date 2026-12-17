# SYSCON — Lo que falta

_Actualizado: 15/12/2026_

## Estado actual

| Parte | Estado |
| --- | --- |
| Código | Repositorio privado `KleverGi/syscon`, rama `main`: `platform/` (API Laravel) y `web/` (tienda y backoffice). Todo subido a GitHub (incluye el reCAPTCHA del registro, 08/12). Los repositorios anteriores de devzone-software quedaron congelados el 23/11 (platform `8555c9e`, web `0dba5f0`). |
| Entorno local | `platform/` en `:8000` y `web/` en `:8001`; base SQLite en `platform/database/database.sqlite`. |
| Demo en EC2 | Caddy + PHP-FPM + MySQL. Se despliega desde este repositorio (ver [DESPLIEGUE.md](DESPLIEGUE.md)), y está al día con `main` (`10e8ba0`, desplegado el 09/12: textos legales, IP real del visitante, reCAPTCHA en ingreso y registro, plazos de SUNAT 3/7 días, un solo superadmin, ingreso con Google). Retiro en tienda con la dirección y el horario de demostración (los mismos de local, inventados). IP, accesos y rutas reales: guía privada fuera de git. |
| Entrega | Solo retiro en tienda y envío a provincia por agencia (flete pagado en destino). Sin envío a domicilio (quitado del sistema el 15/12). |
| Pagos | Tienda online **solo con Mercado Pago** (cuenta vendedora de **prueba**), sin verificación manual desde el 01/12: tarjetas por Checkout Pro (sin PagoEfectivo ni PayCash) y **Yape directo** (celular + código de aprobación, se confirma al instante; necesita `MERCADOPAGO_PUBLIC_KEY`). El pago manual con captura quedó apagado (`MANUAL_PAYMENTS=false`). La venta directa sigue aceptando efectivo, tarjeta, Yape, Plin y transferencia. Pasarela simulada apagada en la demo. |
| Facturación | SUNAT **beta** (modalidad SEE – Del contribuyente): boleta, factura, notas y anulaciones; emisión automática al confirmarse el pago. |
| Panel | Un solo superadministrador; administradores y vendedores de tienda física con los módulos que elija el superadmin. |

---

## 1. Esperando a SUNAT

- [ ] Anulaciones enviadas con ticket el 23/11 cuya consulta (`getStatus`) no responde por una caída del servicio beta ("Failed to establish a backside connection"): `RC-20261123-1` (boleta B001-4, entorno local). El cron las vuelve a consultar solo.

## 2. Depende de nosotros

### Revisión de la lógica (15/12/2026): recomendaciones por decidir
Encontradas al evaluar todo el sistema. Los puntos 5 a 9 y 11 de esa revisión ya se corrigieron (ver "Hecho").
- [ ] **Venta en local sin comprobante**: hoy se puede cobrar sin boleta ni factura y la emisión automática nunca la toma. La norma exige comprobante en toda venta (salvo montos de hasta S/ 5 si el cliente no lo pide; que lo confirme el contador). Recomendación: permitir "sin comprobante" solo hasta S/ 5 y, por encima, exigir boleta (anónima hasta S/ 700).
- [ ] **Ingreso de mercadería**: el registro de compras (suma stock, guarda costo e historial) existe en la API pero no tiene pantalla; Existencias indica editar el stock del producto, que no deja rastro ni costo. Recomendación: pantalla "Ingreso de mercadería" con costo y proveedor, y que la ficha del producto ya no cambie el stock a mano (solo ingresos, ventas, retiros y devoluciones).
- [ ] **Devoluciones**: un pedido pagado no puede devolverse; la nota de crédito no repone stock ni cambia el pedido, y el reporte sigue contando la venta. Recomendación: acción "Registrar devolución" (total o por productos) que emita la nota de crédito, reponga el stock si el producto vuelve en buen estado, marque el pedido como devuelto y deje el reembolso pendiente; los reportes restan lo devuelto.
- [ ] **Pagos "Por devolver"**: quedan así para siempre. Recomendación: botón "Devolver en Mercado Pago" que haga el reembolso por su API (o "Marcar como devuelto" con el número de operación si se devolvió por fuera), con estado REFUNDED y registro de quién lo hizo.
- [ ] **Última unidad pagada dos veces**: como una compra sin pagar no aparta stock, dos clientes pueden pagar la última unidad y uno queda con cobro por devolver. Recomendación: apartar el stock solo mientras el cliente está en Mercado Pago (los minutos del plazo de pago), devolverlo al vencer, y avisar "quedan pocas unidades"; si aun así pasa, el reembolso automático del punto anterior lo resuelve.

### Demo en EC2
- [ ] `.env` de la plataforma: cambiar `PICKUP_ADDRESS` y `PICKUP_HOURS` por los reales cuando SYSCON los dé (desde el 09/12 tienen los de demostración) y poner `MERCADOPAGO_PUBLIC_KEY` cuando se usen las credenciales reales.

### Otros
- [ ] **Quitar las credenciales reales de Yape de EC2** después de la prueba de S/ 1: `backups/clave-yape.sh quitar` (y devolver el sol desde Mercado Pago).
- [ ] Después de la demo: limpiar pedidos y pagos de prueba de MySQL y restaurar el stock.
- [ ] La emisión automática de comprobantes y el vencimiento de compras sin pagar necesitan el **scheduler**: `php artisan schedule:work` en local (en la demo corre por cron).

## 3. Depende de SYSCON o de terceros

### Datos de la empresa
- [x] Número de contacto real: WhatsApp y teléfono `983 760 153` (dado por el usuario el 17/12/2026), en `web/resources/js/components/layout/Header.tsx` → `company`; también lo usa el anuncio de Ficon de la cabecera.
- [ ] Dirección real de la tienda para el pie (hoy "Juliaca, Puno, Perú").
- [ ] Dirección y horario reales de **retiro en tienda**: en local son inventados ("Jr. Moquegua 245, oficina 3 - Juliaca, Puno"; lunes a sábado de 9:00 a. m. a 6:00 p. m.).
- [ ] Confirmar las agencias de envío que usa SYSCON (hoy Shalom, Olva Courier, Marvisur y Cruz del Sur Cargo).
- [ ] Logo SYSCON en alta resolución (SVG o PNG grande).
- [ ] Ficon: logo (hoy texto "FICON") y video (`FICON_VIDEO` en `web/resources/js/components/home/FiconBanner.tsx`).
- [ ] Precios de demostración de cámaras, licencias/antivirus y planes Ficon (scripts para cargarlos en otra base: `scripts-demo/` fuera del repositorio).
- [ ] Precios de referencia: webs reales de los mayoristas (¿muestran el precio mayorista o el público?).
- [ ] Proveedores: la sección y su sincronización automática están **en pausa** (ocultas en el panel). Si se retoman, probar con un CSV real por HTTPS (host en `SUPPLIER_ALLOWED_HOSTS`, SKU nuevos con `imageUrl`).

### Correo
- [ ] **Correos reales a los clientes** (11/12): en la demo `MAIL_MAILER=log`, así que los avisos (compra creada, pago confirmado y comprobante con su PDF) quedan en el log y no llegan al cliente. Falta un servicio de envío (SMTP o API) con un correo de la empresa, p. ej. `ventas@…`, y su configuración en el `.env` de la plataforma. Mientras tanto el cliente descarga PDF, XML y CDR desde Mis compras. Opciones (15/12, pendiente de elegir): **Brevo** (gratis hasta 300 al día, recomendado), Gmail con contraseña de aplicación o Amazon SES (empieza en modo prueba). Desde el 15/12 también se envían los avisos de compra lista para recoger, pedido enviado con número de guía, pedido entregado y recordatorios de retiro.

### Decisiones del gerente
- [ ] **Avisos por Telegram** (pedidos, pagos, comprobantes, reclamos y alertas de abuso de pagos): la instancia de n8n Cloud (prueba gratuita) dejó de existir y los avisos fallan desde el 02/12. Consultar al gerente si se usarán y cómo: (A) Telegram directo desde la plataforma, (B) plan de n8n Cloud o (C) n8n en el servidor. El flujo `n8n-flujo-telegram.json` (fuera del repositorio) ya tiene la rama "Alerta de pago" para `payment.alert`.

### Para operar de verdad
- [ ] **SUNAT**: certificado digital (entidad acreditada por INDECOPI), afiliación como emisor "desde los sistemas del contribuyente" en SUNAT Operaciones en Línea, registro del certificado y usuario SOL secundario; confirmar si aún piden homologación. Luego `SUNAT_ENDPOINT=https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService` y `SUNAT_CONSULT_ENDPOINT=https://e-factura.sunat.gob.pe/ol-it-wsconscpegem/billConsultService`.
- [ ] **Guía de remisión electrónica** (10/12): según la RS 000123-2022/SUNAT, el traslado fuera de la provincia por transporte público se sustenta con la guía de remisión **remitente** (la emite SYSCON) más la del transportista (la emite la agencia). Hoy el sistema no la emite. Que el contador lo confirme; luego elegir entre emitirla a mano en el portal gratuito de SUNAT o desde el sistema (GRE por la API REST de SUNAT). Norma en `proy2Syscon/documentacion-sunat/01-normas-oficiales/`.
- [ ] Plazo de envío de **boletas** (`SUNAT_BOLETA_SEND_MAX_DAYS`, hoy 7 días como el resumen diario): confirmarlo con el contador.
- [ ] **Mercado Pago**: credenciales `APP_USR-…` de la cuenta real y su webhook (hoy, cuenta vendedora de prueba).
- [ ] **Yape directo**: código listo pero **oculto** (sin `MERCADOPAGO_PUBLIC_KEY`). El 01/12 se comprobó que Mercado Pago acepta la Public Key y genera el token de Yape con los celulares de prueba, pero **no deja cobrarlo** con las credenciales de las cuentas de prueba del panel nuevo (401 "Unauthorized use of live credentials", también con el correo del comprador de prueba). Prueba final con las **credenciales reales** de SYSCON: poner su Public Key, pagar S/ 1 con un Yape real y devolverlo desde el panel de Mercado Pago. Mientras tanto, el cliente paga con Yape dentro de Checkout Pro.
- [ ] Fuera de alcance mientras SYSCON no los necesite: ventas al crédito con cuotas, productos exonerados/inafectos o gratuitos, descuentos, detracciones, percepciones y moneda extranjera.

### Legal
- [ ] **Textos legales listos sin abogado (09/12/2026)**: Términos, Privacidad y Libro de Reclamaciones adaptados al sistema y a la ley vigente (Ley 29571 al DL 1729, DS 011-2011-PCM al DS 101-2022-PCM, Ley 29733 y DS 016-2024-JUS); normas y resumen en `proy2Syscon/documentacion-legal/`. Queda de la empresa:
  - Razón social, RUC y domicilio fiscal reales en `SUNAT_LEGAL_NAME`, `SUNAT_RUC`, `SUNAT_ADDRESS` (salen en las hojas de reclamación, la privacidad y los términos).
  - Correo, teléfono y WhatsApp reales en `company` (`Header.tsx`): hoy son datos de ejemplo y el correo es el canal para los derechos de datos personales.
  - Inscribir el banco de datos "Clientes" (y el flujo transfronterizo a AWS) en el Registro Nacional de Protección de Datos Personales: trámite gratuito ante el MINJUSDH.
  - Libro de Reclamaciones **físico de respaldo** en la tienda y el aviso del Libro en el local (DS 006-2014-PCM).

## 4. Notas para pruebas

- Mercado Pago Perú (entorno de prueba): la Mastercard `5031 7557 3453 0604` (titular `APRO`) se aprueba; la Visa de prueba `4009 1753 3280 6176` siempre sale `cc_rejected_other_reason`. Con la cuenta vendedora de prueba no se pueden crear pagos por API: el pago lo hace una persona en Checkout Pro con el comprador de prueba.
- Una compra sin pagar no aparta stock y vence a los 20 minutos (`ORDER_PAYMENT_MINUTES`). Yape directo y tarjetas se confirman al instante; si Yape rechaza el código, la página de la compra deja reintentar con uno nuevo.
- La venta directa necesita una caja abierta del vendedor; solo el botón **Cobrar** registra la venta.
- Los proveedores de prueba de la base local tienen `feed_url` `.example` (no existen): no ejecutar "Sincronizar" con ellos.
- La PC de desarrollo tiene poca RAM libre: el sistema llega a detener los servidores locales. Cerrar Docker Desktop y otros programas pesados mientras se trabaja.

## 5. Hecho (resumen)

- **Revisión de la lógica (15/12)**: el vendedor de tienda física trae "Pedidos" (entrega recojos y alista envíos) y el administrador ya no trae "Caja" sin venta directa; "ventas en el local hoy" por día de Lima; el envío a provincia se marca como enviado con el **número de guía** de la agencia, que el cliente ve en Mis compras y recibe por correo; correos nuevos: compra lista para recoger (con código, dirección y horario), pedido enviado, pedido entregado y recordatorios de retiro (unos días antes del plazo y al vencer; la compra sigue guardada y se entrega igual); quitados el envío a domicilio, el Yape verificado a mano (formulario de captura, verificación en Pagos y datos de pago en el correo) y "Pagos pendientes" de Mi cuenta (ahora "Por recoger").

- **Facturación**: SEE – Del contribuyente; emisión automática al pagar; plazo de envío: factura 3 días (RS 000003-2023) y boleta 7 días (08/12; antes factura 1 día por RS 193-2020); bloqueo de líneas con precio 0; notas de crédito y débito; anulación por RA (serie F) y RC (serie B) con tasa del IGV en el resumen (error 2992 corregido) y lectura de SOAP faults con HTTP 200.
- **Seguridad**: rutas `/internal/` restringidas por red además del token; `PAYMENT_SANDBOX=false` en la demo; logs compartidos entre `www-data` y SSH.
- **Pedidos e inventario**: reservas antiguas sin vencimiento liberadas; la sincronización de proveedores conserva el precio de venta y la imagen.
- **Política de devoluciones (10/12)**: solo las que exige la ley (falla, no es lo ofrecido, entrega tardía, restitución del art. 59); sin cambios por arrepentimiento.
- **Libro de Reclamaciones**: número `R-AAAA-000001`, plazo de 15 días hábiles sin feriados nacionales (`EXTRA_HOLIDAYS` para días decretados).
- **Pruebas**: la suite de la plataforma pasa en SQLite y en MySQL 8 (incluidas las de concurrencia).
- **Repositorio**: unificado y privado (`KleverGi/syscon`); la demo se despliega desde él desde el 24/11.
- **Inicio de la tienda (24/11)**: carrusel promocional de borde a borde con fotos reales y precios reales con IGV, cinco diapositivas por categoría, avance continuo y respeto a "reducir movimiento".
- **Cuenta del cliente (25/11)**: Mi perfil editable, compras, historial de productos vistos, preguntas (las responde el personal) y opiniones de 1 a 5 estrellas solo de quien compró; carrito por cuenta; ingreso con Google y registro simplificado.
- **Compras y pagos (25/11)**: sin pago no hay reserva (vence en 20 min desde el 10/12; 10 min del 30/11 al 10/12; antes 60); Yape con comprobante verificado por el personal (Plin y transferencia quitados el 01/12); si Mercado Pago cobra sin stock, la compra se cancela y el pago queda para devolución.
- **Checkout (25–26/11)**: por pasos (entrega, pago, facturación y quién retira con DNI) con resumen fijo a la derecha; datos de facturación y de quien retira guardados como predeterminados; envío por agencia.
- **Panel por roles y módulos (26/11)**: un solo superadmin (`users:superadmin --reemplazar`); cada módulo trae lo que necesita (venta directa ⇒ caja y comprobantes); editor de producto con vista previa; detalles en su propia vista; solicitudes de eliminación de cuenta; proveedores en pausa.
- **Página de producto y carrito (26/11)**: estilo marketplace, "Agregar" desde las tarjetas, carrito con resumen al costado, guía de búsqueda por categoría y marca.
- **Vendedor de tienda física (27/11)**: rol nuevo con venta directa, caja y comprobantes; listas separadas de personal y clientes; edición del personal (datos, rol, módulos, estado) con el riesgo de cada módulo.
- **Venta directa (27/11)**: tres pasos en una pantalla (productos, cliente y comprobante —boleta, factura o sin comprobante— y pago); solo "Cobrar" cobra; ticket de venta.
- **Retiros para uso interno (26–27/11)**: productos del catálogo y útiles internos (categoría "Útiles internos", SKU `UTI-NNN`, no se publican); revisión antes de confirmar; lo retirado no se vende ni se factura.
- **Pagos solo con Mercado Pago (01/12)**: Yape directo por Checkout API (token en el navegador con MercadoPago.js, cobro inmediato en `/v1/payments`, webhook compartido con Checkout Pro); Checkout Pro sin medios que se pagan después (PagoEfectivo `atm`, PayCash `ticket`); pago manual con captura apagado.
- **Protección contra abuso (02/12)**: máximo 10 compras por minuto por cliente; Yape solo hasta S/ 2000 (en gris por encima); 3 rechazos de Yape por compra y 5 por cuenta en una hora, con registro del motivo y aviso `payment.alert` a n8n; los límites de la plataforma cuentan por cliente (el JWT se valida antes).
