# SYSCON — Lo que falta

_Actualizado: 01/12/2026_

## Estado actual

| Parte | Estado |
| --- | --- |
| Código | Repositorio privado `KleverGi/syscon`, rama `main`: `platform/` (API Laravel) y `web/` (tienda y backoffice). Último commit local `dd093ae` (27/11), **aún sin subir**; en GitHub está hasta `bf204bc` (26/11). Los repositorios anteriores de devzone-software quedaron congelados el 23/11 (platform `8555c9e`, web `0dba5f0`). |
| Entorno local | `platform/` en `:8000` y `web/` en `:8001`; base SQLite en `platform/database/database.sqlite`. |
| Demo en EC2 | Caddy + PHP-FPM + MySQL. Se despliega desde este repositorio (ver [DESPLIEGUE.md](DESPLIEGUE.md)), pero **los cambios del 25/11 en adelante todavía no están en la demo**. IP, accesos y rutas reales: guía privada fuera de git. |
| Entrega | Solo retiro en tienda y envío a provincia por agencia (flete pagado en destino). Sin envío a domicilio (`DELIVERY_FEE` vacío). |
| Pagos | Tienda online **solo con Mercado Pago** (cuenta vendedora de **prueba**), sin verificación manual desde el 01/12: tarjetas por Checkout Pro (sin PagoEfectivo ni PayCash) y **Yape directo** (celular + código de aprobación, se confirma al instante; necesita `MERCADOPAGO_PUBLIC_KEY`). El pago manual con captura quedó apagado (`MANUAL_PAYMENTS=false`). La venta directa sigue aceptando efectivo, tarjeta, Yape, Plin y transferencia. Pasarela simulada apagada en la demo. |
| Facturación | SUNAT **beta** (modalidad SEE – Del contribuyente): boleta, factura, notas y anulaciones; emisión automática al confirmarse el pago. |
| Panel | Un solo superadministrador; administradores y vendedores de tienda física con los módulos que elija el superadmin. |

---

## 1. Esperando a SUNAT

- [ ] Anulaciones enviadas con ticket el 23/11 cuya consulta (`getStatus`) no responde por una caída del servicio beta ("Failed to establish a backside connection"): `RC-20261123-1` (boleta B001-4, entorno local). El cron las vuelve a consultar solo.

## 2. Depende de nosotros

### En curso
- [ ] **Módulos del vendedor editables** (sin commit): el vendedor de tienda física tiene por defecto venta directa, caja y comprobantes, pero ahora el superadmin puede cambiarle los módulos como a un administrador y volver a los de su rol (`platform/app/Models/User.php`, `UserController.php`, `RolesTest.php`). Falta correr las pruebas, hacer commit y subirlo junto con `dd093ae`.

### Desplegar en EC2
- [ ] `git push` de los commits pendientes y luego `backups/desplegar.sh` en el servidor.
- [ ] Migraciones nuevas: `2026_11_25_000003` (envío por agencia), `2026_11_26_000000` (datos de facturación predeterminados) y `2026_11_26_000001` (solicitudes de eliminación de cuenta).
- [ ] `.env` de la plataforma: `PICKUP_ADDRESS` y `PICKUP_HOURS` con la tienda real, `DELIVERY_FEE` vacío, `AGENCY_SHIPPING` / `SHIPPING_AGENCIES`, `ORDER_PAYMENT_MINUTES=10`, `MANUAL_PAYMENTS=false` y `MERCADOPAGO_PUBLIC_KEY` (ver `platform/.env.example`).
- [ ] Revisar cuántas cuentas SUPERADMIN hay en MySQL y dejar una sola con `php artisan users:superadmin <correo> --reemplazar`.

### Otros
- [ ] **Quitar las credenciales reales de Yape de EC2** después de la prueba de S/ 1: `backups/clave-yape.sh quitar` (y devolver el sol desde Mercado Pago).
- [ ] **Aviso de abuso en Telegram**: la plataforma ya envía el evento `payment.alert` a n8n cuando una cuenta llega a 5 rechazos de Yape en una hora; falta agregar esa rama ("Según el evento" → mensaje) en el flujo de n8n (revisar también si la prueba de n8n Cloud sigue activa).
- [ ] **Límites por IP en login y registro**: la plataforma recibe las peticiones desde el servidor de la tienda, así que esos límites (10 por minuto) cuentan para todos los visitantes juntos. Reenviar la IP real del visitante desde `web/` y confiar en ella en `platform/`.
- [ ] Local: hay dos superadministradores (`admin@example.com` y `qa-superadmin@syscon.test`); falta elegir cuál queda. `admin@example.com` no inicia sesión (se decidió no cambiar `ADMIN_PASSWORD`).
- [ ] Después de la demo: limpiar pedidos y pagos de prueba de MySQL y restaurar el stock.
- [ ] Ingreso con Google en la demo: en Google Cloud Console, agregar el dominio de la tienda de la demo a los **orígenes de JavaScript autorizados** del cliente OAuth (si no, el botón de Google falla solo en la demo).
- [ ] La emisión automática de comprobantes y el vencimiento de compras sin pagar necesitan el **scheduler**: `php artisan schedule:work` en local (en la demo corre por cron).

## 3. Depende de SYSCON o de terceros

### Datos de la empresa
- [ ] Datos de contacto reales (WhatsApp `+51 987 654 321` y teléfono `(01) 748-2900` parecen de ejemplo): `web/resources/js/components/layout/Header.tsx` → `company`. Dirección real de la tienda para el pie (hoy "Juliaca, Puno, Perú").
- [ ] Dirección y horario reales de **retiro en tienda**: en local son inventados ("Jr. Moquegua 245, oficina 3 - Juliaca, Puno"; lunes a sábado de 9:00 a. m. a 6:00 p. m.).
- [ ] Confirmar las agencias de envío que usa SYSCON (hoy Shalom, Olva Courier, Marvisur y Cruz del Sur Cargo).
- [ ] Logo SYSCON en alta resolución (SVG o PNG grande).
- [ ] Ficon: logo (hoy texto "FICON") y video (`FICON_VIDEO` en `web/resources/js/components/home/FiconBanner.tsx`).
- [ ] Precios de demostración de cámaras, licencias/antivirus y planes Ficon (scripts para cargarlos en otra base: `scripts-demo/` fuera del repositorio).
- [ ] Confirmar con Dimas que la página de Ofertas debe seguir redirigiendo al catálogo (solo disponibles, de menor a mayor precio).
- [ ] Precios de referencia: webs reales de los mayoristas (¿muestran el precio mayorista o el público?).
- [ ] Proveedores: la sección y su sincronización automática están **en pausa** (ocultas en el panel). Si se retoman, probar con un CSV real por HTTPS (host en `SUPPLIER_ALLOWED_HOSTS`, SKU nuevos con `imageUrl`).

### Para operar de verdad
- [ ] **SUNAT**: certificado digital (entidad acreditada por INDECOPI), afiliación como emisor "desde los sistemas del contribuyente" en SUNAT Operaciones en Línea, registro del certificado y usuario SOL secundario; confirmar si aún piden homologación. Luego `SUNAT_ENDPOINT=https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService` y `SUNAT_CONSULT_ENDPOINT=https://e-factura.sunat.gob.pe/ol-it-wsconscpegem/billConsultService`.
- [ ] Plazo de envío de **boletas** (`SUNAT_BOLETA_SEND_MAX_DAYS`): confirmarlo con el contador.
- [ ] **Mercado Pago**: credenciales `APP_USR-…` de la cuenta real y su webhook (hoy, cuenta vendedora de prueba).
- [ ] **Yape directo**: código listo pero **oculto** (sin `MERCADOPAGO_PUBLIC_KEY`). El 01/12 se comprobó que Mercado Pago acepta la Public Key y genera el token de Yape con los celulares de prueba, pero **no deja cobrarlo** con las credenciales de las cuentas de prueba del panel nuevo (401 "Unauthorized use of live credentials", también con el correo del comprador de prueba). Prueba final con las **credenciales reales** de SYSCON: poner su Public Key, pagar S/ 1 con un Yape real y devolverlo desde el panel de Mercado Pago. Mientras tanto, el cliente paga con Yape dentro de Checkout Pro.
- [ ] **reCAPTCHA** en el inicio de sesión: falta `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET_KEY`.
- [ ] Fuera de alcance mientras SYSCON no los necesite: ventas al crédito con cuotas, productos exonerados/inafectos o gratuitos, descuentos, detracciones, percepciones y moneda extranjera.

### Legal
- [ ] **Abogado**: Libro de Reclamaciones (campos, textos, conservación, dirección y RUC en la hoja, si los días no laborables del sector público cuentan para el plazo) y páginas `/terminos-y-condiciones` y `/privacidad` (borradores "en revisión legal").

## 4. Notas para pruebas

- Mercado Pago Perú (entorno de prueba): la Mastercard `5031 7557 3453 0604` (titular `APRO`) se aprueba; la Visa de prueba `4009 1753 3280 6176` siempre sale `cc_rejected_other_reason`. Con la cuenta vendedora de prueba no se pueden crear pagos por API: el pago lo hace una persona en Checkout Pro con el comprador de prueba.
- Una compra sin pagar no aparta stock y vence a los 10 minutos. Yape directo y tarjetas se confirman al instante; si Yape rechaza el código, la página de la compra deja reintentar con uno nuevo.
- La venta directa necesita una caja abierta del vendedor; solo el botón **Cobrar** registra la venta.
- Los proveedores de prueba de la base local tienen `feed_url` `.example` (no existen): no ejecutar "Sincronizar" con ellos.
- La PC de desarrollo tiene poca RAM libre: el sistema llega a detener los servidores locales. Cerrar Docker Desktop y otros programas pesados mientras se trabaja.

## 5. Hecho (resumen)

- **Facturación**: SEE – Del contribuyente; emisión automática al pagar; plazo de factura 1 día (RS 193-2020); bloqueo de líneas con precio 0; notas de crédito y débito; anulación por RA (serie F) y RC (serie B) con tasa del IGV en el resumen (error 2992 corregido) y lectura de SOAP faults con HTTP 200.
- **Seguridad**: rutas `/internal/` restringidas por red además del token; `PAYMENT_SANDBOX=false` en la demo; logs compartidos entre `www-data` y SSH.
- **Pedidos e inventario**: reservas antiguas sin vencimiento liberadas; la sincronización de proveedores conserva el precio de venta y la imagen.
- **Libro de Reclamaciones**: número `R-AAAA-000001`, plazo de 15 días hábiles sin feriados nacionales (`EXTRA_HOLIDAYS` para días decretados).
- **Pruebas**: la suite de la plataforma pasa en SQLite y en MySQL 8 (incluidas las de concurrencia).
- **Repositorio**: unificado y privado (`KleverGi/syscon`); la demo se despliega desde él desde el 24/11.
- **Inicio de la tienda (24/11)**: carrusel promocional de borde a borde con fotos reales y precios reales con IGV, cinco diapositivas por categoría, avance continuo y respeto a "reducir movimiento".
- **Cuenta del cliente (25/11)**: Mi perfil editable, compras, historial de productos vistos, preguntas (las responde el personal) y opiniones de 1 a 5 estrellas solo de quien compró; carrito por cuenta; ingreso con Google y registro simplificado.
- **Compras y pagos (25/11)**: sin pago no hay reserva (vence en 10 min desde el 30/11; antes 60); Yape con comprobante verificado por el personal (Plin y transferencia quitados el 01/12); si Mercado Pago cobra sin stock, la compra se cancela y el pago queda para devolución.
- **Checkout (25–26/11)**: por pasos (entrega, pago, facturación y quién retira con DNI) con resumen fijo a la derecha; datos de facturación y de quien retira guardados como predeterminados; envío por agencia.
- **Panel por roles y módulos (26/11)**: un solo superadmin (`users:superadmin --reemplazar`); cada módulo trae lo que necesita (venta directa ⇒ caja y comprobantes); editor de producto con vista previa; detalles en su propia vista; solicitudes de eliminación de cuenta; proveedores en pausa.
- **Página de producto y carrito (26/11)**: estilo marketplace, "Agregar" desde las tarjetas, carrito con resumen al costado, guía de búsqueda por categoría y marca.
- **Vendedor de tienda física (27/11)**: rol nuevo con venta directa, caja y comprobantes; listas separadas de personal y clientes; edición del personal (datos, rol, módulos, estado) con el riesgo de cada módulo.
- **Venta directa (27/11)**: tres pasos en una pantalla (productos, cliente y comprobante —boleta, factura o sin comprobante— y pago); solo "Cobrar" cobra; ticket de venta.
- **Retiros para uso interno (26–27/11)**: productos del catálogo y útiles internos (categoría "Útiles internos", SKU `UTI-NNN`, no se publican); revisión antes de confirmar; lo retirado no se vende ni se factura.
- **Pagos solo con Mercado Pago (01/12)**: Yape directo por Checkout API (token en el navegador con MercadoPago.js, cobro inmediato en `/v1/payments`, webhook compartido con Checkout Pro); Checkout Pro sin medios que se pagan después (PagoEfectivo `atm`, PayCash `ticket`); pago manual con captura apagado.
- **Protección contra abuso (02/12)**: máximo 10 compras por minuto por cliente; Yape solo hasta S/ 2000 (en gris por encima); 3 rechazos de Yape por compra y 5 por cuenta en una hora, con registro del motivo y aviso `payment.alert` a n8n; los límites de la plataforma cuentan por cliente (el JWT se valida antes).
