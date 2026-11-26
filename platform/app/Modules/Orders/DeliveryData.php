<?php

namespace App\Modules\Orders;

use App\Models\User;
use Illuminate\Validation\Validator;

/**
 * Modalidad de entrega del pedido. El costo lo decide siempre el servidor según la configuración
 * (commerce.delivery); el cliente solo elige la modalidad y envía sus datos de contacto.
 */
class DeliveryData
{
    public const PICKUP = 'PICKUP';

    public const DELIVERY = 'DELIVERY';

    /** Envío a provincia por agencia de transporte; el cliente paga el flete al recoger. */
    public const AGENCY = 'AGENCY';

    /** Departamentos del Perú (y Callao) para el destino del envío. */
    public const DEPARTMENTS = ['Amazonas', 'Áncash', 'Apurímac', 'Arequipa', 'Ayacucho', 'Cajamarca', 'Callao', 'Cusco',
        'Huancavelica', 'Huánuco', 'Ica', 'Junín', 'La Libertad', 'Lambayeque', 'Lima', 'Loreto', 'Madre de Dios', 'Moquegua',
        'Pasco', 'Piura', 'Puno', 'San Martín', 'Tacna', 'Tumbes', 'Ucayali'];

    /** Agencias que se ofrecen; el cliente también puede escribir otra. */
    public static function agencies(): array
    {
        return array_values(array_filter(array_map('trim', explode(',', (string) config('commerce.delivery.agencies')))));
    }

    public static function agencyEnabled(): bool
    {
        return (bool) config('commerce.delivery.agency');
    }

    /** Tarifa de envío configurada como decimal "0.00", o null si el envío no está habilitado. */
    public static function fee(): ?string
    {
        $fee = trim((string) config('commerce.delivery.fee'));

        return preg_match('/^\d{1,8}(\.\d{1,2})?$/', $fee) ? bcadd($fee, '0', 2) : null;
    }

    /** Opciones visibles en el checkout; el costo mostrado es el mismo que se cobra. */
    public static function options(): array
    {
        $fee = self::fee();

        return [
            'pickup' => ['enabled' => true, 'cost' => '0.00', 'address' => self::text('pickup_address'), 'hours' => self::text('pickup_hours')],
            'delivery' => ['enabled' => $fee !== null, 'cost' => $fee, 'areas' => self::text('areas')],
            // El flete no se cobra en la web: se paga en la agencia de destino.
            'agency' => ['enabled' => self::agencyEnabled(), 'cost' => '0.00', 'paysAtDestination' => true,
                'agencies' => self::agencies(), 'departments' => self::DEPARTMENTS],
        ];
    }

    public static function cost(string $method): string
    {
        return $method === self::DELIVERY ? (self::fee() ?? '0.00') : '0.00';
    }

    public static function rules(string $prefix): array
    {
        return [
            $prefix.'method' => ['required', 'in:'.self::PICKUP.','.self::DELIVERY.','.self::AGENCY],
            $prefix.'contactName' => ['required', 'string', 'min:2', 'max:120'],
            $prefix.'contactPhone' => ['required', 'regex:/^9\d{8}$/'],
            $prefix.'address' => ['nullable', 'required_if:'.$prefix.'method,'.self::DELIVERY.','.self::AGENCY, 'string', 'min:3', 'max:255'],
            $prefix.'district' => ['nullable', 'required_if:'.$prefix.'method,'.self::DELIVERY, 'string', 'min:2', 'max:80'],
            $prefix.'reference' => ['nullable', 'string', 'max:255'],
            // Envío a provincia: agencia y destino. El DNI de quien retira o recoge se pide siempre:
            // la tienda y la agencia lo verifican al entregar.
            $prefix.'agency' => ['nullable', 'required_if:'.$prefix.'method,'.self::AGENCY, 'string', 'min:2', 'max:60'],
            $prefix.'department' => ['nullable', 'required_if:'.$prefix.'method,'.self::AGENCY, 'in:'.implode(',', self::DEPARTMENTS)],
            $prefix.'city' => ['nullable', 'required_if:'.$prefix.'method,'.self::AGENCY, 'string', 'min:2', 'max:80'],
            $prefix.'recipientDocument' => ['required', 'regex:/^[A-Za-z0-9]{8,12}$/'],
        ];
    }

    public static function check(Validator $validator, array $data, string $prefix): void
    {
        if (($data['method'] ?? null) === self::DELIVERY && self::fee() === null) {
            $validator->errors()->add($prefix.'method', 'El envío a domicilio no está disponible por ahora.');
        }
        if (($data['method'] ?? null) === self::AGENCY && ! self::agencyEnabled()) {
            $validator->errors()->add($prefix.'method', 'El envío a provincia no está disponible por ahora.');
        }
    }

    /** Guarda quién retira o recoge (nombre, celular y DNI) como predeterminado para su próxima compra. */
    public static function rememberContact(User $user, array $delivery): void
    {
        $user->forceFill(['pickup_contact' => ['contactName' => $delivery['contactName'], 'contactPhone' => $delivery['contactPhone'],
            'recipientDocument' => $delivery['recipientDocument'] ?? null]])->saveQuietly();
    }

    /** Quita espacios sobrantes y descarta los datos de dirección cuando se retira en tienda. */
    public static function normalize(array $data): array
    {
        foreach (['contactName', 'contactPhone', 'address', 'district', 'reference', 'agency', 'department', 'city', 'recipientDocument'] as $key) {
            if (isset($data[$key]) && is_string($data[$key])) {
                $data[$key] = preg_replace('/\s+/u', ' ', trim($data[$key]));
                if ($data[$key] === '') {
                    $data[$key] = null;
                }
            }
        }
        if (isset($data['contactPhone'])) {
            $data['contactPhone'] = str_replace(' ', '', $data['contactPhone']);
        }
        if (isset($data['recipientDocument'])) {
            $data['recipientDocument'] = strtoupper(str_replace(' ', '', $data['recipientDocument']));
        }
        $method = $data['method'] ?? null;
        if ($method === self::PICKUP) {
            $data['address'] = $data['district'] = $data['reference'] = null;
        }
        if ($method !== self::AGENCY) {
            $data['agency'] = $data['department'] = $data['city'] = null;
        } else {
            $data['district'] = null;
        }

        return $data;
    }

    private static function text(string $key): ?string
    {
        $value = trim((string) config('commerce.delivery.'.$key));

        return $value === '' ? null : $value;
    }
}
