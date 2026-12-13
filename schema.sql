-- ============================================================
-- SISTEM INFORMASI REKOMENDASI JENIS PAKAN IKAN LELE
-- Database: Supabase PostgreSQL
-- Jalankan sekali pada project Supabase yang masih baru.
-- ============================================================

-- 1. PROFIL ADMIN
-- Password dan autentikasi dikelola Supabase Auth, bukan tabel ini.
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'pending'
        CHECK (role IN ('admin', 'pending')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. DATA IKAN / SAMPEL
CREATE TABLE IF NOT EXISTS public.data_ikan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode_sampel VARCHAR(30) NOT NULL UNIQUE,
    strain VARCHAR(100),
    kode_kolam VARCHAR(30),
    catatan TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. KATEGORI PAKAN
CREATE TABLE IF NOT EXISTS public.kategori_pakan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode VARCHAR(20) NOT NULL UNIQUE,
    nama VARCHAR(50) NOT NULL UNIQUE,
    deskripsi TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. DATA PRODUK PAKAN
CREATE TABLE IF NOT EXISTS public.data_pakan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kategori_pakan_id UUID NOT NULL
        REFERENCES public.kategori_pakan(id) ON DELETE RESTRICT,
    kode_pakan VARCHAR(30) NOT NULL UNIQUE,
    nama_pakan VARCHAR(150) NOT NULL,
    merek VARCHAR(100),
    bentuk VARCHAR(30)
        CHECK (bentuk IS NULL OR bentuk IN ('apung', 'tenggelam', 'semi-apung', 'lainnya')),
    ukuran_pelet_mm NUMERIC(6,2)
        CHECK (ukuran_pelet_mm IS NULL OR ukuran_pelet_mm > 0),
    protein_persen NUMERIC(5,2)
        CHECK (protein_persen IS NULL OR (protein_persen >= 0 AND protein_persen <= 100)),
    sumber_referensi TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. KRITERIA YANG DIPAKAI MESIN INFERENSI
CREATE TABLE IF NOT EXISTS public.kriteria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode_kriteria VARCHAR(20) NOT NULL UNIQUE,
    nama_kriteria VARCHAR(100) NOT NULL,
    tipe_data VARCHAR(20) NOT NULL
        CHECK (tipe_data IN ('numeric', 'text', 'boolean')),
    satuan VARCHAR(30),
    deskripsi TEXT,
    is_required BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. BASIS ATURAN
-- Aturan baru tidak aktif sampai diperiksa dan divalidasi.
CREATE TABLE IF NOT EXISTS public.aturan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kode_aturan VARCHAR(20) NOT NULL UNIQUE,
    nama_aturan VARCHAR(150) NOT NULL,
    deskripsi TEXT,
    kategori_pakan_id UUID NOT NULL
        REFERENCES public.kategori_pakan(id) ON DELETE RESTRICT,
    prioritas INTEGER NOT NULL DEFAULT 1 CHECK (prioritas > 0),
    sumber_referensi TEXT,
    status_validasi VARCHAR(30) NOT NULL DEFAULT 'belum_divalidasi'
        CHECK (status_validasi IN ('belum_divalidasi', 'tervalidasi')),
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. DETAIL KONDISI SETIAP ATURAN
-- Operator numerik: =, !=, >, >=, <, <=, BETWEEN
-- Operator teks: TEXT_EQ, TEXT_NEQ
CREATE TABLE IF NOT EXISTS public.detail_aturan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aturan_id UUID NOT NULL
        REFERENCES public.aturan(id) ON DELETE CASCADE,
    kriteria_id UUID NOT NULL
        REFERENCES public.kriteria(id) ON DELETE RESTRICT,
    operator VARCHAR(20) NOT NULL
        CHECK (operator IN ('=', '!=', '>', '>=', '<', '<=', 'BETWEEN', 'TEXT_EQ', 'TEXT_NEQ')),
    nilai_numerik NUMERIC(12,3),
    nilai_min NUMERIC(12,3),
    nilai_max NUMERIC(12,3),
    nilai_teks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT detail_aturan_satu_kriteria_per_aturan UNIQUE (aturan_id, kriteria_id),
    CONSTRAINT detail_aturan_rentang_valid CHECK (
        (operator = 'BETWEEN'
            AND nilai_min IS NOT NULL
            AND nilai_max IS NOT NULL
            AND nilai_min <= nilai_max
            AND nilai_numerik IS NULL
            AND nilai_teks IS NULL)
        OR
        (operator IN ('=', '!=', '>', '>=', '<', '<=')
            AND nilai_numerik IS NOT NULL
            AND nilai_min IS NULL
            AND nilai_max IS NULL
            AND nilai_teks IS NULL)
        OR
        (operator IN ('TEXT_EQ', 'TEXT_NEQ')
            AND nilai_teks IS NOT NULL
            AND nilai_numerik IS NULL
            AND nilai_min IS NULL
            AND nilai_max IS NULL)
    )
);

-- 8. RIWAYAT KONSULTASI / ANALISIS
CREATE TABLE IF NOT EXISTS public.konsultasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    data_ikan_id UUID REFERENCES public.data_ikan(id) ON DELETE SET NULL,
    tanggal TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(30) NOT NULL DEFAULT 'diproses'
        CHECK (status IN ('diproses', 'berhasil', 'tidak_ditemukan', 'konflik')),
    catatan TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. FAKTA / NILAI KRITERIA YANG DIMASUKKAN PADA KONSULTASI
CREATE TABLE IF NOT EXISTS public.input_konsultasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    konsultasi_id UUID NOT NULL
        REFERENCES public.konsultasi(id) ON DELETE CASCADE,
    kriteria_id UUID NOT NULL
        REFERENCES public.kriteria(id) ON DELETE RESTRICT,
    nilai_numerik NUMERIC(12,3),
    nilai_teks TEXT,
    nilai_boolean BOOLEAN,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT input_konsultasi_satu_nilai CHECK (
        (nilai_numerik IS NOT NULL AND nilai_teks IS NULL AND nilai_boolean IS NULL)
        OR
        (nilai_numerik IS NULL AND nilai_teks IS NOT NULL AND nilai_boolean IS NULL)
        OR
        (nilai_numerik IS NULL AND nilai_teks IS NULL AND nilai_boolean IS NOT NULL)
    ),
    CONSTRAINT input_konsultasi_unik UNIQUE (konsultasi_id, kriteria_id)
);

-- 10. CATATAN ATURAN YANG DIPERIKSA / COCOK
CREATE TABLE IF NOT EXISTS public.konsultasi_aturan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    konsultasi_id UUID NOT NULL
        REFERENCES public.konsultasi(id) ON DELETE CASCADE,
    aturan_id UUID NOT NULL
        REFERENCES public.aturan(id) ON DELETE RESTRICT,
    cocok BOOLEAN NOT NULL,
    urutan INTEGER,
    detail_pencocokan JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT konsultasi_aturan_unik UNIQUE (konsultasi_id, aturan_id)
);

-- 11. HASIL REKOMENDASI
-- Satu konsultasi menghasilkan satu kategori rekomendasi final.
-- Jika aturan cocok menghasilkan kategori berbeda, tandai konsultasi sebagai konflik.
CREATE TABLE IF NOT EXISTS public.hasil_rekomendasi (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    konsultasi_id UUID NOT NULL UNIQUE
        REFERENCES public.konsultasi(id) ON DELETE CASCADE,
    aturan_utama_id UUID REFERENCES public.aturan(id) ON DELETE SET NULL,
    kategori_pakan_id UUID NOT NULL
        REFERENCES public.kategori_pakan(id) ON DELETE RESTRICT,
    data_pakan_id UUID REFERENCES public.data_pakan(id) ON DELETE SET NULL,
    alasan TEXT NOT NULL,
    tanggal_hasil TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. INDEX UNTUK RELASI DAN PENCARIAN
CREATE INDEX IF NOT EXISTS idx_data_ikan_created_by ON public.data_ikan(created_by);
CREATE INDEX IF NOT EXISTS idx_data_pakan_kategori ON public.data_pakan(kategori_pakan_id);
CREATE INDEX IF NOT EXISTS idx_aturan_kategori ON public.aturan(kategori_pakan_id);
CREATE INDEX IF NOT EXISTS idx_aturan_aktif_validasi ON public.aturan(is_active, status_validasi);
CREATE INDEX IF NOT EXISTS idx_detail_aturan_aturan ON public.detail_aturan(aturan_id);
CREATE INDEX IF NOT EXISTS idx_detail_aturan_kriteria ON public.detail_aturan(kriteria_id);
CREATE INDEX IF NOT EXISTS idx_konsultasi_admin_tanggal ON public.konsultasi(admin_id, tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_input_konsultasi_konsultasi ON public.input_konsultasi(konsultasi_id);
CREATE INDEX IF NOT EXISTS idx_konsultasi_aturan_konsultasi ON public.konsultasi_aturan(konsultasi_id);
CREATE INDEX IF NOT EXISTS idx_hasil_rekomendasi_kategori ON public.hasil_rekomendasi(kategori_pakan_id);

-- 13. TRIGGER UPDATED_AT
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_data_ikan_updated_at ON public.data_ikan;
CREATE TRIGGER trg_data_ikan_updated_at
BEFORE UPDATE ON public.data_ikan
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_data_pakan_updated_at ON public.data_pakan;
CREATE TRIGGER trg_data_pakan_updated_at
BEFORE UPDATE ON public.data_pakan
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_kriteria_updated_at ON public.kriteria;
CREATE TRIGGER trg_kriteria_updated_at
BEFORE UPDATE ON public.kriteria
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_aturan_updated_at ON public.aturan;
CREATE TRIGGER trg_aturan_updated_at
BEFORE UPDATE ON public.aturan
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 14. BUAT PROFIL PENDING OTOMATIS SAAT USER AUTH DIBUAT
-- User baru TIDAK otomatis menjadi admin.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, role)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
        'pending'
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 15. FUNGSI PEMERIKSA HAK ADMIN
-- SECURITY DEFINER menghindari rekursi policy pada tabel profiles.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
          AND role = 'admin'
    );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 16. AKTIFKAN RLS PADA SEMUA TABEL
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_ikan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kategori_pakan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_pakan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kriteria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aturan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detail_aturan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.konsultasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.input_konsultasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.konsultasi_aturan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hasil_rekomendasi ENABLE ROW LEVEL SECURITY;

-- Profil: user dapat membaca profilnya sendiri; admin dapat mengelola semua profil.
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin
ON public.profiles
FOR SELECT
TO authenticated
USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_admin_manage ON public.profiles;
CREATE POLICY profiles_admin_manage
ON public.profiles
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- Semua tabel operasional hanya dapat diakses admin yang sudah terautentikasi.
DO $$
DECLARE
    table_name TEXT;
    table_names TEXT[] := ARRAY[
        'data_ikan',
        'kategori_pakan',
        'data_pakan',
        'kriteria',
        'aturan',
        'detail_aturan',
        'konsultasi',
        'input_konsultasi',
        'konsultasi_aturan',
        'hasil_rekomendasi'
    ];
BEGIN
    FOREACH table_name IN ARRAY table_names LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',
                       'admin_all_' || table_name, table_name);

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
            'admin_all_' || table_name, table_name
        );
    END LOOP;
END;
$$;

-- 17. HAK AKSES API
GRANT USAGE ON SCHEMA public TO authenticated;

REVOKE ALL ON TABLE
    public.profiles,
    public.data_ikan,
    public.kategori_pakan,
    public.data_pakan,
    public.kriteria,
    public.aturan,
    public.detail_aturan,
    public.konsultasi,
    public.input_konsultasi,
    public.konsultasi_aturan,
    public.hasil_rekomendasi
FROM anon, PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.profiles,
    public.data_ikan,
    public.kategori_pakan,
    public.data_pakan,
    public.kriteria,
    public.aturan,
    public.detail_aturan,
    public.konsultasi,
    public.input_konsultasi,
    public.konsultasi_aturan,
    public.hasil_rekomendasi
TO authenticated;

-- 18. DATA AWAL KATEGORI PAKAN
-- Kategori ini hanya data awal; spesifikasi produk harus diisi dari sumber tepercaya.
INSERT INTO public.kategori_pakan (kode, nama, deskripsi)
VALUES
    ('ST', 'Starter', 'Kategori awal untuk pakan ikan pada fase awal pertumbuhan.'),
    ('GR', 'Grower', 'Kategori pakan untuk fase pertumbuhan atau pembesaran.'),
    ('FN', 'Finisher', 'Kategori pakan untuk fase akhir pembesaran.')
ON CONFLICT (kode) DO NOTHING;

-- 19. DATA AWAL KRITERIA
-- Panjang dan bobot sebagai parameter utama; fase sebagai parameter pendukung.
INSERT INTO public.kriteria
    (kode_kriteria, nama_kriteria, tipe_data, satuan, deskripsi, is_required)
VALUES
    ('K01', 'Panjang rata-rata ikan', 'numeric', 'cm',
     'Panjang rata-rata ikan lele dalam sentimeter.', TRUE),
    ('K02', 'Bobot rata-rata ikan', 'numeric', 'gram/ekor',
     'Bobot rata-rata satu ekor ikan lele.', TRUE),
    ('K03', 'Fase pemeliharaan', 'text', NULL,
     'Fase pemeliharaan yang diketahui oleh admin, sebagai parameter pendukung.', FALSE)
ON CONFLICT (kode_kriteria) DO NOTHING;

-- CATATAN:
-- Belum ada aturan (rule) yang dimasukkan karena batas ukuran ikan dan
-- pemilihan kategori pakan harus ditetapkan dari referensi teknis tervalidasi.
-- Buat aturan, isi detail_aturan, validasi sumbernya, lalu aktifkan aturan.
-- ============================================================
