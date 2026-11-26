<?php

namespace App\Modules\Catalog;

use App\Support\Api;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Product photos uploaded from the back office. They are kept in storage/ (always writable
 * on the server) and served at /images/products/uploads/{file}, next to the bundled photos.
 */
class ProductImageController
{
    private const TYPES = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

    private const MAX_BYTES = 3 * 1024 * 1024;

    private const FOLDER = 'product-images';

    public function store(Request $r)
    {
        $data = Validator::make($r->all(), ['image' => 'required|array', 'image.data' => 'required|string'], [], ['image' => 'imagen'])->validate();
        $bytes = base64_decode($data['image']['data'], true);
        abort_unless($bytes !== false && $bytes !== '', 422, 'La imagen no es válida.');
        abort_if(strlen($bytes) > self::MAX_BYTES, 422, 'La imagen no puede pesar más de 3 MB.');
        // The type is read from the content, not from the file name; SVG is not accepted
        // because it can carry scripts.
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes) ?: '';
        abort_unless(isset(self::TYPES[$mime]), 422, 'La imagen debe ser JPG, PNG o WebP.');
        abort_unless(@getimagesizefromstring($bytes) !== false, 422, 'La imagen no se puede leer.');

        $file = Str::uuid()->toString().'.'.self::TYPES[$mime];
        Storage::disk('local')->put(self::FOLDER.'/'.$file, $bytes);

        return Api::ok('Imagen subida', ['url' => rtrim((string) config('app.url'), '/').'/images/products/uploads/'.$file]);
    }

    public function show(string $file): Response
    {
        $path = self::FOLDER.'/'.$file;
        abort_unless(Storage::disk('local')->exists($path), 404);
        $extension = pathinfo($file, PATHINFO_EXTENSION);

        return response(Storage::disk('local')->get($path), 200, [
            'Content-Type' => array_search($extension, self::TYPES, true) ?: 'application/octet-stream',
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
