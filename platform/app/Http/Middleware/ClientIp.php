<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/**
 * La tienda (web/) llama a esta API desde su propio servidor, así que todas las peticiones llegaban
 * con la misma IP y los límites por IP (login, registro: 10 por minuto) se compartían entre todos los
 * visitantes. La web envía la IP real del visitante firmada con el secreto que ambas comparten
 * (JWT_SECRET) y una marca de tiempo; solo con una firma válida y reciente esa IP pasa a ser la de la
 * petición. Sin cabeceras o con firma inválida no cambia nada: nadie puede elegir su IP llamando
 * directo a la API. La IP de red original queda en el atributo PEER: las rutas internas (middleware
 * `internal`) se controlan por red con esa, nunca con la IP firmada.
 */
class ClientIp
{
    public const IP = 'X-Syscon-Client-Ip';

    public const TIME = 'X-Syscon-Client-Time';

    public const SIGNATURE = 'X-Syscon-Client-Signature';

    /** Atributo de la petición con la IP de red que realmente se conectó. */
    public const PEER = 'syscon.peer_ip';

    /** Margen entre los relojes de la web y la plataforma. */
    private const MAX_AGE_SECONDS = 300;

    public function handle(Request $request, Closure $next)
    {
        $request->attributes->set(self::PEER, $request->ip());
        $ip = (string) $request->header(self::IP, '');
        if ($ip !== '' && self::valid($ip, (string) $request->header(self::TIME, ''), (string) $request->header(self::SIGNATURE, ''))) {
            $request->server->set('REMOTE_ADDR', $ip);
        }

        return $next($request);
    }

    public static function sign(string $ip, string $time, string $secret): string
    {
        return hash_hmac('sha256', $ip.'|'.$time, $secret);
    }

    private static function valid(string $ip, string $time, string $signature): bool
    {
        $secret = (string) config('commerce.jwt_secret');
        if (strlen($secret) < 32 || filter_var($ip, FILTER_VALIDATE_IP) === false || ! ctype_digit($time)) {
            return false;
        }
        if (abs(time() - (int) $time) > self::MAX_AGE_SECONDS) {
            return false;
        }

        return hash_equals(self::sign($ip, $time, $secret), $signature);
    }
}
