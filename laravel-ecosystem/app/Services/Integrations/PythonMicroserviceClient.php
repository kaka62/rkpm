<?php

declare(strict_types=1);

namespace App\Services\Integrations;

use Illuminate\Support\Facades\Http;

final class PythonMicroserviceClient
{
    public function parseIfcModel(string $tenantId, string $storagePath): array
    {
        return Http::baseUrl(config('services.python_bim.url'))
            ->timeout(45)
            ->withHeaders(['X-Tenant-ID' => $tenantId])
            ->post('/v1/bim/ifc-takeoff', [
                'storage_path' => $storagePath,
                'extract_elements' => ['IfcWall', 'IfcColumn', 'IfcSlab', 'IfcBeam'],
            ])
            ->throw()
            ->json();
    }

    public function runDocumentOcr(string $tenantId, string $storagePath): array
    {
        return Http::baseUrl(config('services.python_bim.url'))
            ->timeout(60)
            ->withHeaders(['X-Tenant-ID' => $tenantId])
            ->post('/v1/ocr/extract', ['storage_path' => $storagePath])
            ->throw()
            ->json();
    }

    public function inspectSiteSafetyVision(string $tenantId, string $imagePath): array
    {
        return Http::baseUrl(config('services.python_bim.url'))
            ->timeout(30)
            ->withHeaders(['X-Tenant-ID' => $tenantId])
            ->post('/v1/vision/ppe-check', ['image_path' => $imagePath])
            ->throw()
            ->json();
    }
}
