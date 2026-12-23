export interface StrataBreakdown {
  pa: number;
  ba: number;
  ta: number;
}

export interface SatuanBaruRequirement {
  no: number;
  nama: string;
  kategori: string;
  jmlUnit: number;
  rencDspLek: StrataBreakdown;
  totalKebutuhan: StrataBreakdown;
  spesialisasi: {
    radar: StrataBreakdown;
    avionik: StrataBreakdown;
    komunikasi: StrataBreakdown;
  };
}

export const SATUAN_BARU_DATA: SatuanBaruRequirement[] = [
  {
    no: 1,
    nama: "RADAR GM-403",
    kategori: "Radar",
    jmlUnit: 9,
    rencDspLek: { pa: 15, ba: 14, ta: 12 },
    totalKebutuhan: { pa: 135, ba: 126, ta: 108 },
    spesialisasi: {
      radar: { pa: 135, ba: 126, ta: 108 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 2,
    nama: "RADAR REUNION",
    kategori: "Radar",
    jmlUnit: 4,
    rencDspLek: { pa: 15, ba: 14, ta: 12 },
    totalKebutuhan: { pa: 60, ba: 56, ta: 48 },
    spesialisasi: {
      radar: { pa: 60, ba: 56, ta: 48 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 3,
    nama: "RADAR MEDIUM",
    kategori: "Radar",
    jmlUnit: 3,
    rencDspLek: { pa: 3, ba: 14, ta: 6 },
    totalKebutuhan: { pa: 9, ba: 42, ta: 18 },
    spesialisasi: {
      radar: { pa: 9, ba: 42, ta: 18 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 4,
    nama: "PTTA (CH-4)",
    kategori: "PTTA & UAV",
    jmlUnit: 2,
    rencDspLek: { pa: 10, ba: 6, ta: 2 },
    totalKebutuhan: { pa: 20, ba: 12, ta: 4 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 15, ba: 9, ta: 2 },
      komunikasi: { pa: 5, ba: 3, ta: 2 }
    }
  },
  {
    no: 5,
    nama: "PTTA (AKINCI)",
    kategori: "PTTA & UAV",
    jmlUnit: 2,
    rencDspLek: { pa: 10, ba: 6, ta: 2 },
    totalKebutuhan: { pa: 20, ba: 12, ta: 4 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 15, ba: 9, ta: 2 },
      komunikasi: { pa: 5, ba: 3, ta: 2 }
    }
  },
  {
    no: 6,
    nama: "SKADUD TEMPUR",
    kategori: "Skadron Udara",
    jmlUnit: 3,
    rencDspLek: { pa: 6, ba: 18, ta: 10 },
    totalKebutuhan: { pa: 18, ba: 54, ta: 30 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 18, ba: 54, ta: 30 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 7,
    nama: "SKADUD ANGKUT",
    kategori: "Skadron Udara",
    jmlUnit: 3,
    rencDspLek: { pa: 8, ba: 14, ta: 7 },
    totalKebutuhan: { pa: 24, ba: 42, ta: 21 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 24, ba: 42, ta: 21 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 8,
    nama: "SKADUD HELI",
    kategori: "Skadron Udara",
    jmlUnit: 2,
    rencDspLek: { pa: 6, ba: 15, ta: 3 },
    totalKebutuhan: { pa: 12, ba: 30, ta: 6 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 12, ba: 30, ta: 6 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 9,
    nama: "SATRUDAL JS (ADS-400)",
    kategori: "Satrudal",
    jmlUnit: 5,
    rencDspLek: { pa: 34, ba: 49, ta: 37 },
    totalKebutuhan: { pa: 170, ba: 245, ta: 185 },
    spesialisasi: {
      radar: { pa: 120, ba: 100, ta: 150 },
      avionik: { pa: 10, ba: 20, ta: 10 },
      komunikasi: { pa: 40, ba: 125, ta: 25 }
    }
  },
  {
    no: 10,
    nama: "SATRUDAL JJ",
    kategori: "Satrudal",
    jmlUnit: 8,
    rencDspLek: { pa: 23, ba: 27, ta: 24 },
    totalKebutuhan: { pa: 184, ba: 216, ta: 192 },
    spesialisasi: {
      radar: { pa: 152, ba: 160, ta: 160 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 32, ba: 56, ta: 32 }
    }
  },
  {
    no: 11,
    nama: "KOHANUDNAS",
    kategori: "Kotama & Mako",
    jmlUnit: 1,
    rencDspLek: { pa: 23, ba: 9, ta: 7 },
    totalKebutuhan: { pa: 23, ba: 9, ta: 7 },
    spesialisasi: {
      radar: { pa: 9, ba: 3, ta: 3 },
      avionik: { pa: 7, ba: 3, ta: 2 },
      komunikasi: { pa: 7, ba: 3, ta: 2 }
    }
  },
  {
    no: 12,
    nama: "KOOPSAU",
    kategori: "Kotama & Mako",
    jmlUnit: 1,
    rencDspLek: { pa: 24, ba: 28, ta: 23 },
    totalKebutuhan: { pa: 24, ba: 28, ta: 23 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 6, ba: 4, ta: 5 },
      komunikasi: { pa: 18, ba: 24, ta: 18 }
    }
  },
  {
    no: 13,
    nama: "GROUP 1, 2, 3 & 4",
    kategori: "Satuan Tempur / Operasi",
    jmlUnit: 4,
    rencDspLek: { pa: 9, ba: 4, ta: 2 },
    totalKebutuhan: { pa: 36, ba: 16, ta: 8 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 20, ba: 4, ta: 4 },
      komunikasi: { pa: 16, ba: 12, ta: 4 }
    }
  },
  {
    no: 14,
    nama: "WINGUD 41 & 42",
    kategori: "Wing Udara",
    jmlUnit: 2,
    rencDspLek: { pa: 4, ba: 15, ta: 3 },
    totalKebutuhan: { pa: 8, ba: 30, ta: 6 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 8, ba: 30, ta: 6 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 15,
    nama: "LANUD TIPE A",
    kategori: "Pangkalan Udara",
    jmlUnit: 1,
    rencDspLek: { pa: 10, ba: 35, ta: 16 },
    totalKebutuhan: { pa: 10, ba: 35, ta: 16 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 3, ba: 4, ta: 6 },
      komunikasi: { pa: 7, ba: 31, ta: 10 }
    }
  },
  {
    no: 16,
    nama: "LANUD TIPE C",
    kategori: "Pangkalan Udara",
    jmlUnit: 3,
    rencDspLek: { pa: 4, ba: 6, ta: 4 },
    totalKebutuhan: { pa: 12, ba: 18, ta: 12 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 12, ba: 18, ta: 12 }
    }
  },
  {
    no: 17,
    nama: "SKATEK MNA",
    kategori: "Skadron Teknik",
    jmlUnit: 1,
    rencDspLek: { pa: 6, ba: 12, ta: 0 },
    totalKebutuhan: { pa: 6, ba: 12, ta: 0 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 6, ba: 12, ta: 0 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 18,
    nama: "SATHAR 44, 45, 46",
    kategori: "Satuan Pemeliharaan",
    jmlUnit: 3,
    rencDspLek: { pa: 14, ba: 32, ta: 8 },
    totalKebutuhan: { pa: 42, ba: 96, ta: 24 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 42, ba: 96, ta: 24 }
    }
  },
  {
    no: 19,
    nama: "SATUAN SOC",
    kategori: "Radar & Operasi",
    jmlUnit: 1,
    rencDspLek: { pa: 7, ba: 28, ta: 19 },
    totalKebutuhan: { pa: 7, ba: 28, ta: 19 },
    spesialisasi: {
      radar: { pa: 7, ba: 28, ta: 19 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 0, ba: 0, ta: 0 }
    }
  },
  {
    no: 20,
    nama: "DIVISI PARAKO",
    kategori: "Pasgat",
    jmlUnit: 1,
    rencDspLek: { pa: 3, ba: 4, ta: 1 },
    totalKebutuhan: { pa: 3, ba: 4, ta: 1 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 3, ba: 4, ta: 1 }
    }
  },
  {
    no: 21,
    nama: "BRIGADE PARAKO",
    kategori: "Pasgat",
    jmlUnit: 3,
    rencDspLek: { pa: 2, ba: 5, ta: 1 },
    totalKebutuhan: { pa: 6, ba: 15, ta: 3 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 6, ba: 15, ta: 3 }
    }
  },
  {
    no: 22,
    nama: "DIVISI ARHANUD",
    kategori: "Pasgat",
    jmlUnit: 1,
    rencDspLek: { pa: 3, ba: 4, ta: 1 },
    totalKebutuhan: { pa: 3, ba: 4, ta: 1 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 3, ba: 4, ta: 1 }
    }
  },
  {
    no: 23,
    nama: "RESIMEN ARHANUD",
    kategori: "Pasgat",
    jmlUnit: 3,
    rencDspLek: { pa: 2, ba: 6, ta: 1 },
    totalKebutuhan: { pa: 6, ba: 18, ta: 3 },
    spesialisasi: {
      radar: { pa: 0, ba: 0, ta: 0 },
      avionik: { pa: 0, ba: 0, ta: 0 },
      komunikasi: { pa: 6, ba: 18, ta: 3 }
    }
  }
];

export const SATUAN_BARU_GRAND_TOTAL = {
  jmlUnit: 60,
  rencDspLek: { pa: 241, ba: 365, ta: 201, total: 807 },
  totalKebutuhan: { pa: 838, ba: 1148, ta: 739, total: 2725 },
  radar: { pa: 492, ba: 515, ta: 506, total: 1513 },
  avionik: { pa: 144, ba: 221, ta: 94, total: 459 },
  komunikasi: { pa: 202, ba: 412, ta: 139, total: 753 }
};
