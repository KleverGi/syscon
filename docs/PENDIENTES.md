# SYSCON — Lo que falta

_Actualizado: 24/11/2026_

## Estado actual

| Parte | Estado |
| --- | --- |
| Código | Repositorio privado `KleverGi/syscon`, rama `main`: `platform/` (API Laravel) y `web/` (tienda y backoffice). Los repositorios anteriores de devzone-software quedaron congelados el 23/11 (platform `8555c9e`, web `0dba5f0`). |
| Entorno local | `platform/` en `:8000` y `web/` en `:8001`; base SQLite en `platform/database/database.sqlite`. |
| Demo en EC2 | Caddy + PHP-FPM + MySQL. Desde el 24/11 se despliega desde este repositorio (ver [DESPLIEGUE.md](DESPLIEGUE.md)). IP, accesos y rutas reales: guía privada fuera de git. |
| Pagos | Mercado Pago Checkout Pro con cuenta vendedora de **prueba**; pasarela simulada apagada en la demo. |
| Facturación | SUNAT **beta** (modalidad SEE – Del contribuyente): boleta, factura, notas y anulaciones; emisión automática al confirmarse el pago. |

---

## 1. Esperando a SUNAT

- [ ] Anulaciones enviadas con ticket el 23/11 cuya consulta (`getStatus`) no responde por una caída del servicio beta ("Failed to establish a backside connection"): `RC-20261123-1` (boleta B001-4, entorno local). El cron las vuelve a consultar solo.

## 2. Depende de nosotros

- [ ] Después de la demo: limpiar pedidos y pagos de prueba de MySQL y restaurar el stock.
- [ ] Ingreso con Google en la demo: en Google Cloud Console, agregar el dominio de la tienda de la demo a los **orígenes de JavaScript autorizados** del cliente OAuth (si no, el botón de Google falla solo en la demo).
- [ ] La emisión automática de comprobantes necesita el **scheduler**: `php artisan schedule:work` en local (en la demo corre por cron).
- [ ] `admin@example.com` no inicia sesión en local (se decidió no cambiar `ADMIN_PASSWORD`).

## 3. Depende de SYSCON o de terceros

### Datos de la empresa
- [ ] Datos de contacto reales (WhatsApp `+51 987 654 321` y teléfono `(01) 748-2900` parecen de ejemplo): `web/resources/js/components/layout/Header.tsx` → `company`. Dirección real de la tienda para el pie (hoy "Juliaca, Puno, Perú").
- [ ] Logo SYSCON en alta resolución (SVG o PNG grande).
- [ ] Ficon: logo (hoy texto "FICON") y video (`FICON_VIDEO` en `web/resources/js/components/home/FiconBanner.tsx`).
- [ ] Precios de demostración de cámaras, licencias/antivirus y planes Ficon (scripts para cargarlos en otra base: `scripts-demo/` fuera del repositorio).
- [ ] Confirmar con Dimas que la página de Ofertas debe seguir redirigiendo al catálogo (solo disponibles, de menor a mayor precio).
- [ ] Precios de referencia: webs reales de los mayoristas (¿muestran el precio mayorista o el público?).
- [ ] Sincronización de proveedores: probar con un CSV real por HTTPS (host en `SUPPLIER_ALLOWED_HOSTS`, SKU nuevos con `imageUrl`). El precio del CSV llega como costo a Precios de referencia; no cambia el precio de venta.

### Para operar de verdad
- [ ] **SUNAT**: certificado digital (entidad acreditada por INDECOPI), afiliación como emisor "desde los sistemas del contribuyente" en SUNAT Operaciones en Línea, registro del certificado y usuario SOL secundario; confirmar si aún piden homologación. Luego `SUNAT_ENDPOINT=https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService` y `SUNAT_CONSULT_ENDPOINT=https://e-factura.sunat.gob.pe/ol-it-wsconscpegem/billConsultService`.
- [ ] Plazo de envío de **boletas** (`SUNAT_BOLETA_SEND_MAX_DAYS`): confirmarlo con el contador.
- [ ] **Mercado Pago**: credenciales `APP_USR-…` de la cuenta real y su webhook (hoy, cuenta vendedora de prueba).
- [ ] **reCAPTCHA** en el inicio de sesión: falta `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET_KEY`.
- [ ] Fuera de alcance mientras SYSCON no los necesite: ventas al crédito con cuotas, productos exonerados/inafectos o gratuitos, descuentos, detracciones, percepciones y moneda extranjera.

### Legal
- [ ] **Abogado**: Libro de Reclamaciones (campos, textos, conservación, dirección y RUC en la hoja, si los días no laborables del sector público cuentan para el plazo) y páginas `/terminos-y-condiciones` y `/privacidad` (borradores "en revisión legal").

## 4. Notas para pruebas

- Mercado Pago Perú (entorno de prueba): la Mastercard `5031 7557 3453 0604` (titular `APRO`) se aprueba; la Visa de prueba `4009 1753 3280 6176` siempre sale `cc_rejected_other_reason`. Con la cuenta vendedora de prueba no se pueden crear pagos por API: el pago lo hace una persona en Checkout Pro con el comprador de prueba.
- Los proveedores de prueba de la base local tienen `feed_url` `.example` (no existen): no ejecutar "Sincronizar" con ellos.
- La PC de desarrollo tiene poca RAM libre: el sistema llega a detener los servidores locales. Cerrar Docker Desktop y otros programas pesados mientras se trabaja.

## 5. Hecho (resumen)

- **Facturación**: SEE – Del contribuyente; emisión automática al pagar; plazo de factura 1 día (RS 193-2020); bloqueo de líneas con precio 0; notas de crédito y débito; anulación por RA (serie F) y RC (serie B) con tasa del IGV en el resumen (error 2992 corregido) y lectura de SOAP faults con HTTP 200.
- **Seguridad**: rutas `/internal/` restringidas por red además del token; `PAYMENT_SANDBOX=false` en la demo; logs compartidos entre `www-data` y SSH.
- **Pedidos e inventario**: reservas antiguas sin vencimiento liberadas; la sincronización de proveedores conserva el precio de venta y la imagen.
- **Libro de Reclamaciones**: número `R-AAAA-000001`, plazo de 15 días hábiles sin feriados nacionales (`EXTRA_HOLIDAYS` para días decretados).
- **Pruebas**: la suite de la plataforma pasa en SQLite y en MySQL 8 (incluidas las de concurrencia).
- **Repositorio**: unificado y privado (`KleverGi/syscon`); la demo se despliega desde él desde el 24/11.
