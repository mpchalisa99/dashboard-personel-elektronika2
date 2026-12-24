export interface Personnel {
  NRP: string;
  NAMA: string;
  PANGKAT: string;
  SUB_KORPS: string;
  SUB_KORP?: string;
  PROFESI?: string;
  JABATAN: string;
  KOTAMA?: string;
  KOTAS?: string;
  SATUAN?: string;
  STATUS_DINAS: string;
  TMP_LAHIR?: string;
  TEMPAT_LAHIR?: string;
  TGL_LAHIR: string;
  TMT_PANGKAT: string;
  TMT_PERWIRA?: string;
  TMT_LETDA?: string;
  TMT_JABATAN?: string;
  TGL_SKEP?: string;
  SUMBER_PA: string;
  TAHUN_LULUS: number;
  sumber_masuk: string;
  tahun_lulus: number;
  DIKBANG: string;
  PENDIDIKAN: string;
  TGL_PENSIUN?: string;
  BUP_AGE?: number;
  KETERANGAN_BUP?: string;
  UKP_ELIGIBLE_DATE?: string;
  MDP_DIBUTUHKAN?: number;
}

// Data awal bersih (0 seed data). Data dimuat murni dari unggahan pengguna, Brankas GDrive (.lekenc), atau sinkronisasi Firestore.
export const mockPersonnelData: Personnel[] = [];
