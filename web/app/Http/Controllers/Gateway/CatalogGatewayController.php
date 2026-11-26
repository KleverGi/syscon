<?php

namespace App\Http\Controllers\Gateway;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;

class CatalogGatewayController extends GatewayController
{
    public function catalog(string $kind): JsonResponse
    {
        $cached = Cache::get("catalog.$kind");
        if ($cached) return $this->reply($cached);
        $result = $this->api->request('GET', "/api/catalog/$kind");
        if ($result['status'] === 200) Cache::put("catalog.$kind", $result, 60);
        return $this->reply($result);
    }

    public function product(string $id): JsonResponse
    {
        return $this->reply($this->api->request('GET', "/api/catalog/products/$id"));
    }

    public function saveProduct(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        $data = $request->validate(['sku' => 'required|string|max:100', 'name' => 'required|string|max:255', 'price' => 'required|numeric|min:0', 'stock' => 'required|integer|min:0', 'imageUrl' => 'nullable|url|max:2048', 'category' => 'nullable|string|max:100', 'brand' => 'nullable|string|max:100', 'active' => 'required|boolean']);
        $data += $request->validate(['description' => 'nullable|string|max:5000', 'specifications' => 'nullable|string|max:5000']);
        $result = $this->api->authenticated('POST', '/api/catalog/products', $data);
        // Upserts can also create categories and brands.
        if ($result['status'] < 300) foreach (['products', 'categories', 'brands'] as $kind) Cache::forget("catalog.$kind");
        return $this->reply($result);
    }

    /**
     * Photo uploaded from the product form (JPG, PNG or WebP up to 3 MB). It travels to the
     * platform as base64, like payment proofs; the platform checks the content and returns its URL.
     */
    public function uploadImage(Request $request): JsonResponse
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        $data = $request->validate(['image' => 'required|file|mimes:jpg,jpeg,png,webp|max:3072'], [], ['image' => 'imagen']);
        return $this->reply($this->api->authenticated('POST', '/api/catalog/product-images', [
            'image' => ['data' => base64_encode((string) file_get_contents($data['image']->getRealPath()))],
        ]));
    }

    public function administrative(): JsonResponse
    {
        // Uso interno also reads it (stock included) without editing the catalog.
        if ($error = $this->requireAnyPermission(['catalog:write', 'inventory:manage'])) return $error;
        return $this->reply($this->api->authenticated('GET', '/api/catalog/admin/products'));
    }

    /**
     * Product photo stored on the platform, fetched by the server so the back office can put it
     * inside the Excel and PDF exports (the browser cannot read cross-origin pixels). Only image
     * files under the platform's public images/storage folders are allowed: no other host or path.
     */
    public function productImage(Request $request): Response
    {
        if ($error = $this->requirePermission('catalog:write')) return $error;
        $path = (string) $request->query('path', '');
        if (str_contains($path, '..') || ! preg_match('#^/(images|storage)/[A-Za-z0-9/_.-]+\.(png|jpe?g|webp|gif|svg)$#i', $path)) {
            return response()->json(['success' => false, 'message' => 'Ruta de imagen no permitida.'], 422);
        }
        try {
            $response = Http::baseUrl(rtrim(config('services.java.url'), '/'))->timeout(10)->get($path);
        } catch (ConnectionException) {
            return response()->json(['success' => false, 'message' => 'El servicio no está disponible.'], 503);
        }
        $type = strtolower(explode(';', (string) $response->header('Content-Type'))[0]);
        if (! $response->successful() || ! str_starts_with($type, 'image/') || strlen($response->body()) > 5_000_000) {
            return response()->json(['success' => false, 'message' => 'Imagen no disponible.'], 404);
        }
        return response($response->body(), 200, [
            'Content-Type' => $type,
            'Cache-Control' => 'private, max-age=300',
            'X-Content-Type-Options' => 'nosniff',
            // SVGs are served from the store's origin: never let them run scripts if opened directly.
            'Content-Security-Policy' => "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        ]);
    }
}
