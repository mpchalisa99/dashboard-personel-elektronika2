export interface UserProfile {
  id: string;
  no: number;
  username: string;
  aliases: string[];
  nrp: string;
  jabatan: string;
  pangkat: string;
  nama: string;
  pangkatNama: string;
  spesialisasi: "Radar" | "Avionik" | "Komunikasi";
  role: string;
}

/**
 * Akun tunggal utama sistem SIP Korps Elektronika TNI AU
 * Username: kadiskomlekau
 * Password: NRP (517461)
 */
export const SINGLE_PRIMARY_USER: UserProfile = {
  id: "kadiskomlekau",
  no: 1,
  username: "kadiskomlekau",
  aliases: ["kadiskomlekau"],
  nrp: "517461",
  jabatan: "Kadiskomlekau",
  pangkat: "Marsma TNI",
  nama: "I G.K. Alit Erbawa, S.T., M.M.",
  pangkatNama: "Marsma TNI I G.K. Alit Erbawa, S.T., M.M.",
  spesialisasi: "Avionik",
  role: "Kepala Dinas Komunikasi & Elektronika AU",
};

export const MILITARY_USERS: UserProfile[] = [SINGLE_PRIMARY_USER];

export function authenticateUser(usernameInput: string, passwordInput: string): UserProfile | null {
  const cleanUser = usernameInput.trim().toLowerCase();
  const cleanPass = passwordInput.trim();

  if (
    cleanUser === SINGLE_PRIMARY_USER.username &&
    cleanPass === SINGLE_PRIMARY_USER.nrp
  ) {
    return SINGLE_PRIMARY_USER;
  }

  return null;
}
