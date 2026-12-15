<?php

namespace App\Modules\Orders;

use App\Support\Api;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class OrderController
{
    public function __construct(private OrderService $orders) {}

    public function store(Request $r)
    {
        // The superadmin sees the store as customers do but doesn't buy from it.
        abort_if($r->user()->role === 'SUPERADMIN', 403, 'Una cuenta de superadministrador no compra en la tienda');
        $input = $r->all();
        $input['billing'] = is_array($input['billing'] ?? null) ? BillingData::normalize($input['billing']) : ($input['billing'] ?? null);
        $input['delivery'] = is_array($input['delivery'] ?? null) ? DeliveryData::normalize($input['delivery']) : ($input['delivery'] ?? null);
        $validator = Validator::make($input, ['items' => 'required|array|min:1|max:100', 'items.*.productId' => 'required|uuid|distinct', 'items.*.quantity' => 'required|integer|min:1|max:1000000', 'billing' => 'required|array', 'delivery' => 'required|array', 'idempotencyKey' => 'nullable|uuid']
            + BillingData::rules('billing.') + DeliveryData::rules('delivery.'));
        $validator->after(function ($v) use ($input) {
            is_array($input['billing']) && BillingData::check($v, $input['billing'], 'billing.');
            is_array($input['delivery']) && DeliveryData::check($v, $input['delivery'], 'delivery.');
        });
        $data = $validator->validate();
        $key = isset($data['idempotencyKey']) ? strtolower($data['idempotencyKey']) : null;
        $delivery = array_intersect_key($input['delivery'], array_flip(['method', 'contactName', 'contactPhone', 'address', 'district', 'reference', 'agency', 'department', 'city', 'recipientDocument']))
            + ['address' => null, 'district' => null, 'reference' => null, 'agency' => null, 'department' => null, 'city' => null, 'recipientDocument' => null];
        $order = $this->orders->create($r->user()->id, $data['items'], $data['billing'], $delivery, $key);
        $replayed = (bool) ($order['replayed'] ?? false);
        BillingData::remember($r->user(), $data['billing']);
        DeliveryData::rememberContact($r->user(), $delivery);
        unset($order['replayed']);

        return Api::ok($replayed ? 'Pedido ya registrado' : 'Pedido creado', $order);
    }

    /** Modalidades de entrega y su costo, tal como se cobrarán al crear el pedido. */
    public function deliveryOptions()
    {
        return Api::ok('Opciones de entrega', DeliveryData::options());
    }

    /**
     * "Mis pedidos": solo compras. Un intento sin pagar no es un pedido; aparece si el pago se
     * confirmó o si hubo un cobro que se debe devolver (el cliente tiene que verlo).
     */
    public function index(Request $r)
    {
        return Api::ok('Pedidos', DB::table('orders')->where('customer_id', $r->user()->id)
            ->where(fn ($q) => $q->whereIn('status', ['PAYMENT_REVIEW', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED'])
                ->orWhereExists(fn ($p) => $p->from('payments')->whereColumn('payments.order_id', 'orders.id')->whereIn('payments.status', ['APPROVED', 'REFUND_REQUIRED'])))
            ->orderByDesc('created_at')->pluck('id')->map(fn ($id) => $this->orders->get($id)));
    }

    public function show(Request $r, string $id)
    {
        $o = $this->orders->get($id);
        // El dueño, quien gestiona pedidos o quien emite su comprobante (lo lee para facturarlo).
        abort_unless($o['customerId'] === $r->user()->id || array_intersect(['orders:manage', 'invoices:submit'], $r->user()->permissions()) !== [], 403, 'Acceso denegado');
        if ($o['customerId'] !== $r->user()->id && $o['pickup']) {
            $o['pickup']['code'] = null; // el código lo muestra el cliente en la tienda
        }

        return Api::ok('Pedido', $o);
    }

    public function status(Request $r, string $id, string $status)
    {
        abort_if($status === 'PAID', 403, 'Confirmar pago mediante el módulo de pagos');
        abort_if($status === 'EXPIRED', 403, 'El vencimiento lo aplica el sistema');
        $method = DB::table('orders')->where('id', $id)->value('delivery_method');
        abort_if($status === 'DELIVERED' && $method === DeliveryData::PICKUP, 409, 'El retiro en tienda se confirma con el código del cliente');
        // Un envío por agencia se despacha con el número de guía o la clave que da la agencia: con él
        // el cliente sigue su envío y lo recoge en destino.
        $tracking = null;
        if ($status === 'SHIPPED' && $method === DeliveryData::AGENCY) {
            $tracking = preg_replace('/\s+/u', ' ', trim((string) $r->validate(['tracking' => 'required|string|min:3|max:60'],
                ['tracking.required' => 'Escribe el número de guía o la clave de envío que te dio la agencia.'])['tracking']));
        }

        return Api::ok('Estado actualizado', $this->orders->transition($id, $status, $r->user()->id, $tracking));
    }

    public function internalShow(string $id)
    {
        return Api::ok('Pedido', $this->orders->get($id));
    }

    public function paid(string $id)
    {
        return Api::ok('Pago confirmado', $this->orders->transition($id, 'PAID'));
    }
}
