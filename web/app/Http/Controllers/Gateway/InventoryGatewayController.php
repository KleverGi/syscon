<?php

namespace App\Http\Controllers\Gateway;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/** Internal use of products (/api/admin/internal-uses), requires inventory:manage. */
class InventoryGatewayController extends GatewayController
{
    public function internalUses(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('inventory:manage')) return $error;
        if ($request->isMethod('GET')) {
            $data = $request->validate(['page' => 'nullable|integer|min:1']);
            return $this->reply($this->api->authenticated('GET', '/api/admin/internal-uses'.OrderGatewayController::query($data)));
        }
        // One product, or a list of products withdrawn together with one reason.
        $data = $request->has('items')
            ? $request->validate([
                'items' => 'required|array|min:1|max:100',
                'items.*.productId' => 'required|uuid',
                'items.*.quantity' => 'required|integer|min:1|max:100000',
                'items.*.unpublish' => 'sometimes|boolean',
                'reason' => 'required|string|min:3|max:255',
            ])
            : $request->validate([
                'productId' => 'required|uuid',
                'quantity' => 'required|integer|min:1|max:100000',
                'reason' => 'required|string|min:3|max:255',
            ]);
        return $this->stockChanged($this->api->authenticated('POST', '/api/admin/internal-uses', $data));
    }

    /** Útiles de uso interno (cintas, papel…): never published, only withdrawn. */
    public function internalSupplies(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('inventory:manage')) return $error;
        $data = $request->validate([
            'name' => 'required|string|min:2|max:120',
            'quantity' => 'required|integer|min:1|max:100000',
        ]);
        return $this->stockChanged($this->api->authenticated('POST', '/api/admin/internal-supplies', $data));
    }

    /** Both movements change the stock the store shows. */
    private function stockChanged(array $result): JsonResponse
    {
        if ($result['status'] < 300) Cache::forget('catalog.products');
        return $this->reply($result);
    }
}
