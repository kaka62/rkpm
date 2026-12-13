-- ============================================================================
-- BuildMind AI Construction Ecosystem — MySQL 8.0+ / MariaDB Import Dump
-- Dapat langsung diimpor melalui phpMyAdmin, MySQL Workbench, Laragon, atau CLI:
--   mysql -u root -p buildmind < buildmind_mysql_seed.sql
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE DATABASE IF NOT EXISTS `buildmind`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `buildmind`;

-- 1. Tabel Pengguna Dasar (Laravel Auth / Filament)
CREATE TABLE IF NOT EXISTS `users` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `password` VARCHAR(255) NOT NULL,
    `role` VARCHAR(64) NOT NULL DEFAULT 'Executive',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `users_email_unique` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tabel Tenant Perusahaan (Multi-Tenant SaaS)
CREATE TABLE IF NOT EXISTS `tenants` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `slug` VARCHAR(255) NOT NULL,
    `subscription_tier` VARCHAR(64) NOT NULL DEFAULT 'growth',
    `monthly_ai_quota` INT NOT NULL DEFAULT 500,
    `ai_config` JSON NOT NULL,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `tenants_slug_unique` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Tabel Proyek Konstruksi
CREATE TABLE IF NOT EXISTS `projects` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `code` VARCHAR(64) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `client_name` VARCHAR(255) NOT NULL,
    `location` VARCHAR(255) NOT NULL DEFAULT 'Indonesia',
    `status` VARCHAR(64) NOT NULL DEFAULT 'tendering',
    `contract_value` DECIMAL(18, 2) NOT NULL DEFAULT 0.00,
    `overhead_margin_pct` DECIMAL(5, 2) NOT NULL DEFAULT 12.50,
    `contingency_pct` DECIMAL(5, 2) NOT NULL DEFAULT 5.00,
    `physical_progress_pct` DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    `currency` CHAR(3) NOT NULL DEFAULT 'IDR',
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `projects_tenant_code_unique` (`tenant_id`, `code`),
    CONSTRAINT `projects_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Tabel RAB / BOQ Deterministik
CREATE TABLE IF NOT EXISTS `boq_items` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `wbs_code` VARCHAR(64) NOT NULL,
    `category` VARCHAR(64) NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `unit` VARCHAR(24) NOT NULL,
    `length` DECIMAL(12, 4) NOT NULL DEFAULT 1.0000,
    `width` DECIMAL(12, 4) NOT NULL DEFAULT 1.0000,
    `height` DECIMAL(12, 4) NOT NULL DEFAULT 1.0000,
    `multiplier` DECIMAL(12, 4) NOT NULL DEFAULT 1.0000,
    `computed_quantity` DECIMAL(16, 4) NOT NULL,
    `material_unit_cost` DECIMAL(16, 2) NOT NULL DEFAULT 0.00,
    `labor_unit_cost` DECIMAL(16, 2) NOT NULL DEFAULT 0.00,
    `equipment_unit_cost` DECIMAL(16, 2) NOT NULL DEFAULT 0.00,
    `unit_price` DECIMAL(16, 2) NOT NULL,
    `subtotal` DECIMAL(18, 2) NOT NULL,
    `formula_trace` TEXT NOT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `boq_items_tenant_project_idx` (`tenant_id`, `project_id`),
    CONSTRAINT `boq_items_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `boq_items_project_fk` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Brankas Dokumen & Potongan Vektor RAG (MySQL JSON + FULLTEXT)
CREATE TABLE IF NOT EXISTS `documents` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) DEFAULT NULL,
    `title` VARCHAR(255) NOT NULL,
    `doc_type` VARCHAR(64) NOT NULL,
    `storage_disk` VARCHAR(64) NOT NULL DEFAULT 's3',
    `storage_path` VARCHAR(255) NOT NULL,
    `checksum_sha256` VARCHAR(64) NOT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    CONSTRAINT `documents_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `documents_project_fk` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `document_chunks` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `document_id` CHAR(36) NOT NULL,
    `chunk_index` INT NOT NULL,
    `content` LONGTEXT NOT NULL,
    `embedding` JSON DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `document_chunks_tenant_idx` (`tenant_id`),
    FULLTEXT KEY `document_chunks_content_ft` (`content`),
    CONSTRAINT `document_chunks_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `document_chunks_doc_fk` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Eksekusi Agen AI & Gerbang Persetujuan Manusia
CREATE TABLE IF NOT EXISTS `ai_agent_runs` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) DEFAULT NULL,
    `agent_key` VARCHAR(64) NOT NULL,
    `status` VARCHAR(64) NOT NULL DEFAULT 'queued',
    `directive` TEXT NOT NULL,
    `tool_calls` JSON DEFAULT NULL,
    `structured_output` JSON DEFAULT NULL,
    `requires_approval` TINYINT(1) NOT NULL DEFAULT 1,
    `approved_by` BIGINT UNSIGNED DEFAULT NULL,
    `approved_at` TIMESTAMP NULL DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `ai_agent_runs_tenant_status_idx` (`tenant_id`, `status`),
    CONSTRAINT `ai_agent_runs_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `ai_agent_runs_project_fk` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL,
    CONSTRAINT `ai_agent_runs_user_fk` FOREIGN KEY (`approved_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Modul Dunia Virtual 3D: Lantai Proyek, Rapat Virtual & Obrolan Agen
CREATE TABLE IF NOT EXISTS `project_site_floors` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) NOT NULL,
    `level_number` INT NOT NULL,
    `label` VARCHAR(255) NOT NULL,
    `structural_type` VARCHAR(64) NOT NULL,
    `progress_pct` INT NOT NULL DEFAULT 0,
    `status` VARCHAR(32) NOT NULL DEFAULT 'planned',
    `delay_reason` TEXT DEFAULT NULL,
    `safety_risk_level` VARCHAR(32) NOT NULL DEFAULT 'normal',
    `safety_note` TEXT DEFAULT NULL,
    `material_readiness_pct` INT NOT NULL DEFAULT 100,
    `active_crew_count` INT NOT NULL DEFAULT 0,
    `milestone_name` VARCHAR(255) NOT NULL,
    `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `project_site_floors_tenant_proj_idx` (`tenant_id`, `project_id`),
    CONSTRAINT `project_site_floors_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `project_site_floors_project_fk` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `virtual_meetings` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) DEFAULT NULL,
    `active` TINYINT(1) NOT NULL DEFAULT 0,
    `topic` VARCHAR(255) NOT NULL,
    `participant_keys` JSON DEFAULT NULL,
    `presenter_key` VARCHAR(64) DEFAULT NULL,
    `briefing_summary` TEXT DEFAULT NULL,
    `started_at` TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (`id`),
    CONSTRAINT `virtual_meetings_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `virtual_meetings_project_fk` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `agent_chats` (
    `id` CHAR(36) NOT NULL,
    `tenant_id` CHAR(36) NOT NULL,
    `project_id` CHAR(36) DEFAULT NULL,
    `agent_key` VARCHAR(64) NOT NULL,
    `sender` VARCHAR(32) NOT NULL,
    `sender_name` VARCHAR(255) NOT NULL,
    `message_text` TEXT NOT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `agent_chats_tenant_agent_idx` (`tenant_id`, `agent_key`),
    CONSTRAINT `agent_chats_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `agent_chats_project_fk` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Log Audit Tata Kelola
CREATE TABLE IF NOT EXISTS `audit_logs` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `tenant_id` CHAR(36) NOT NULL,
    `actor_id` BIGINT UNSIGNED DEFAULT NULL,
    `action` VARCHAR(128) NOT NULL,
    `subject_type` VARCHAR(128) NOT NULL,
    `subject_id` VARCHAR(128) NOT NULL,
    `metadata` JSON DEFAULT NULL,
    `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `audit_logs_tenant_created_idx` (`tenant_id`, `created_at`),
    CONSTRAINT `audit_logs_tenant_fk` FOREIGN KEY (`tenant_id`) REFERENCES `tenants` (`id`) ON DELETE CASCADE,
    CONSTRAINT `audit_logs_actor_fk` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- DATA AWAL (SEED) PROYEK KONSTRUKSI INDONESIA
-- ============================================================================

INSERT IGNORE INTO `tenants` (`id`, `name`, `slug`, `subscription_tier`, `monthly_ai_quota`, `ai_config`)
VALUES
    ('11111111-1111-4111-8111-111111111111', 'PT Adhi Karya Nusantara Tbk', 'adhi-nusantara', 'Enterprise', 2500, '{"provider":"openai","requireHumanApproval":true,"ragTopK":4}'),
    ('22222222-2222-4222-8222-222222222222', 'PT Wijaya Konstruksi Mandiri', 'wijaya-mandiri', 'Growth', 800, '{"provider":"openai","requireHumanApproval":true,"ragTopK":3}');

INSERT IGNORE INTO `projects` (`id`, `tenant_id`, `code`, `name`, `client_name`, `location`, `status`, `overhead_margin_pct`, `contingency_pct`, `physical_progress_pct`, `currency`)
VALUES
    ('aaaa1111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'AKN-JKT-01', 'Pembangunan Jalan Layang & Stasiun LRT Koridor Timur Jakarta', 'Otorita Transportasi Jabodetabek', 'Cawang - Bekasi Timur, DKI Jakarta', 'active', 12.50, 5.00, 44.80, 'IDR'),
    ('aaaa2222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'AKN-SBY-04', 'Dermaga Peti Kemas Laut Dalam & Pondasi Crane Tanjung Perak', 'PT Pelabuhan Nusantara Terminal', 'Dermaga 9 Tanjung Perak, Surabaya', 'tendering', 14.00, 6.50, 0.00, 'IDR'),
    ('bbbb1111-1111-4111-8111-222222222222', '22222222-2222-4222-8222-222222222222', 'WKM-IKN-02', 'Gedung Pusat Inovasi Nusantara (14 Lantai Hybrid Kayu-Beton)', 'Otorita Ibu Kota Nusantara (OIKN)', 'KIPP Sub-WP 1A, Kalimantan Timur', 'active', 11.00, 4.50, 62.30, 'IDR');

INSERT IGNORE INTO `boq_items` (`id`, `tenant_id`, `project_id`, `wbs_code`, `category`, `description`, `unit`, `length`, `width`, `height`, `multiplier`, `computed_quantity`, `material_unit_cost`, `labor_unit_cost`, `equipment_unit_cost`, `unit_price`, `subtotal`, `formula_trace`)
VALUES
    ('cccc1111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'aaaa1111-1111-4111-8111-111111111111', '01.02', 'Earthwork', 'Galian Struktur Pile Cap & Dewatering Zona Cawang', 'm3', 42.0000, 12.0000, 3.2000, 4.0000, 6451.2000, 240000.00, 185000.00, 310000.00, 826875.00, 5334336000.00, '42 x 12 x 3.2 x 4 = 6451.2 m3 * Rp 826.875'),
    ('cccc2222-2222-4222-8222-111111111111', '11111111-1111-4111-8111-111111111111', 'aaaa1111-1111-4111-8111-111111111111', '02.01', 'Structural', 'Pengecoran Kolom Pier Beton Bertulang (K-350 / fc 30 MPa)', 'm3', 2.4000, 2.4000, 9.5000, 16.0000, 875.5200, 1850000.00, 680000.00, 420000.00, 3318750.00, 2905632000.00, '2.4 x 2.4 x 9.5 x 16 = 875.52 m3 * Rp 3.318.750');

INSERT IGNORE INTO `project_site_floors` (`id`, `tenant_id`, `project_id`, `level_number`, `label`, `structural_type`, `progress_pct`, `status`, `delay_reason`, `safety_risk_level`, `safety_note`, `material_readiness_pct`, `active_crew_count`, `milestone_name`)
VALUES
    ('dddd1111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'aaaa1111-1111-4111-8111-111111111111', 0, 'Zona 1 - Galian & Pile Cap Cawang', 'foundation', 100, 'completed', NULL, 'normal', NULL, 100, 14, 'Dewatering & Pile Cap Selesai 100%'),
    ('dddd2222-2222-4222-8222-111111111111', '11111111-1111-4111-8111-111111111111', 'aaaa1111-1111-4111-8111-111111111111', 1, 'Zona 2 - Kolom Pier P01-P16 (K-350)', 'podium', 86, 'in_progress', NULL, 'caution', 'Pengecoran malam Pier P12 wajib body harness', 92, 28, 'Uji Kuat Tekan Silinder ITP Pier'),
    ('dddd3333-3333-4333-8333-111111111111', '11111111-1111-4111-8111-111111111111', 'aaaa1111-1111-4111-8111-111111111111', 3, 'Zona 4 - Lintasan Box Girder Layang', 'viaduct', 28, 'delayed', 'Keterlambatan pengiriman tendon post-tension & baja BJTD-40', 'critical', 'Zona angkat segmen Box Girder 65 ton', 44, 19, 'Ereksi & Stressing Box Girder P08-P12');

SET FOREIGN_KEY_CHECKS = 1;
