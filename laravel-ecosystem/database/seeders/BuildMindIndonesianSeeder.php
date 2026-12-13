<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BuildMindIndonesianSeeder extends Seeder
{
    public function run(): void
    {
        $tenantAdhi = '11111111-1111-4111-8111-111111111111';
        $tenantWijaya = '22222222-2222-4222-8222-222222222222';

        DB::table('tenants')->upsert([
            [
                'id' => $tenantAdhi,
                'name' => 'PT Adhi Karya Nusantara Tbk',
                'slug' => 'adhi-nusantara',
                'subscription_tier' => 'Enterprise',
                'monthly_ai_quota' => 2500,
                'ai_config' => json_encode(['provider' => 'openai', 'requireHumanApproval' => true, 'ragTopK' => 4]),
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => $tenantWijaya,
                'name' => 'PT Wijaya Konstruksi Mandiri',
                'slug' => 'wijaya-mandiri',
                'subscription_tier' => 'Growth',
                'monthly_ai_quota' => 800,
                'ai_config' => json_encode(['provider' => 'openai', 'requireHumanApproval' => true, 'ragTopK' => 3]),
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ], ['slug']);

        DB::table('projects')->upsert([
            [
                'id' => Str::uuid()->toString(),
                'tenant_id' => $tenantAdhi,
                'code' => 'AKN-JKT-01',
                'name' => 'Pembangunan Jalan Layang & Stasiun LRT Koridor Timur Jakarta',
                'client_name' => 'Otorita Transportasi Jabodetabek',
                'status' => 'active',
                'contract_value' => 8239968000,
                'overhead_margin_pct' => 12.50,
                'currency' => 'IDR',
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ], ['tenant_id', 'code']);
    }
}
