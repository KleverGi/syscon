# Despliegue de la demo

La demo corre en un servidor propio (Ubuntu) **sin Docker**: Caddy (HTTPS automático) → PHP-FPM → MySQL. El código se despliega desde este repositorio privado. Los datos reales del servidor (IP, accesos, rutas de respaldo) están en una guía privada **fuera de git**.

## Estructura en el servidor

| Ruta | Contenido |
| --- | --- |
| `/var/www/syscon` | Clon de este repositorio (rama `main`) |
| `/var/www/syscon/platform` | API; Caddy sirve `platform/public` en el dominio `api.…` |
| `/var/www/syscon/web` | Tienda y backoffice; Caddy sirve `web/public` en el dominio principal |
| `/etc/cron.d/syscon` | `php artisan schedule:run` cada minuto en `platform/` (emisión de comprobantes, vencimiento de pedidos, correos, n8n, conciliación SUNAT) |
| `~/backups/desplegar.sh` | Script de despliegue (abajo) |

Los `.env`, el certificado de SUNAT (`platform/certificates/`) y `storage/` no están en git: viven solo en el servidor.

## Acceso al repositorio privado

El servidor lee el repositorio con una **deploy key** de solo lectura:

1. En el servidor: `ssh-keygen -t ed25519 -N "" -f ~/.ssh/syscon_deploy` y, en `~/.ssh/config`:
   ```
   Host github-syscon
     HostName github.com
     User git
     IdentityFile ~/.ssh/syscon_deploy
     IdentitiesOnly yes
   ```
2. En GitHub → repositorio → *Settings → Deploy keys → Add deploy key*: pegar `~/.ssh/syscon_deploy.pub`, **sin** "Allow write access".
3. Clonar: `git clone git@github-syscon:KleverGi/syscon.git /var/www/syscon` y `git config core.filemode false` (los permisos de `storage/` no deben verse como cambios).

## Desplegar una versión nueva

1. En la PC: commit y `git push` a `main`.
2. En el servidor: `~/backups/desplegar.sh`, que hace:
   ```bash
   cd /var/www/syscon && git pull --ff-only
   cd platform && composer install --no-dev --optimize-autoloader --no-interaction
   php artisan migrate --force && php artisan config:cache
   cd ../web && composer install --no-dev --optimize-autoloader --no-interaction
   npm ci --no-audit --no-fund && npm run build && php artisan config:cache
   sudo systemctl reload php8.5-fpm
   ```
3. Comprobar: `git log --oneline -1` debe coincidir con el último commit subido, y el nombre de `web/public/build/assets/app-*.js` cambia cuando cambió el front. La API responde `https://api.…/up` y `https://api.…/api/payments/methods`.

Antes de migraciones o cambios grandes, respaldar MySQL:

```bash
MYSQL_PWD='…' mysqldump -u <usuario> --single-transaction --no-tablespaces commerce | gzip > ~/backups/commerce-$(date +%F-%H%M).sql.gz
```

## Permisos

`storage/` y `bootstrap/cache/` con grupo `www-data` y escritura de grupo (`chmod -R g+w`, directorios de `storage/` con setgid). El usuario de despliegue pertenece al grupo `www-data`, así los comandos `artisan` por SSH pueden escribir en `storage/logs/laravel.log`.

## Configuración que no está en git

- `platform/.env`: base MySQL, `APP_URL`/`WEB_URL`, JWT, `SERVICE_TOKEN`, SUNAT (`SUNAT_*`, con `SUNAT_CERTIFICATE_PATH` absoluto a `platform/certificates/`), Mercado Pago (`MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`), n8n, `PAYMENT_SANDBOX=false`, `SUNAT_AUTO_ISSUE=true`. Tras cambiarlo: `php artisan config:cache` y `sudo systemctl reload php8.5-fpm`.
- `web/.env`: URL de la plataforma, `GOOGLE_CLIENT_ID`, sesión.

La guía genérica de un servidor propio desde cero está en [`platform/docs/deployment/EC2.md`](../platform/docs/deployment/EC2.md).
