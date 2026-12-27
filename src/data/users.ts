import CryptoJS from "crypto-js";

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

const AUTH_DIGEST_NAMESPACE = "diskomlekau-auth-v1";

/**
 * Akun utama Kadiskomlekau sistem SIP Korps Elektronika TNI AU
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

/**
 * Akun Binproflek Diskomlekau
 */
export const BINPROFLEK_USER: UserProfile = {
  id: "binproflek",
  no: 2,
  username: "binproflek",
  aliases: ["binproflek"],
  nrp: "BINPROFLEK",
  jabatan: "Binproflek Diskomlekau",
  pangkat: "Staf Binproflek",
  nama: "Pembinaan Profesi Korps Elektronika",
  pangkatNama: "Binproflek Diskomlekau",
  spesialisasi: "Radar",
  role: "Pembinaan Profesi Korps Elektronika TNI AU",
};

export const MILITARY_USERS: UserProfile[] = [
  SINGLE_PRIMARY_USER,
  BINPROFLEK_USER,
];

const LOCAL_AUTH_HASHES: Record<string, string> = {
  kadiskomlekau: "cf3a4eb9ab4511bcd2ad1ed7fd5e12a9b087e7b6606187fae161336c1c74887b",
  binproflek: "b7dc0bf1c56f83dee45c8f58542e69145b590ce5a73686510df190d0f27ea725",
};

function constantTimeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function authenticateUser(usernameInput: string, passwordInput: string): UserProfile | null {
  const cleanUser = usernameInput.trim().toLowerCase();
  const cleanPass = passwordInput.trim();
  if (!cleanUser || !cleanPass) return null;

  const user = MILITARY_USERS.find(
    (u) =>
      u.username.toLowerCase() === cleanUser ||
      u.aliases.some((alias) => alias.toLowerCase() === cleanUser)
  );
  if (!user) return null;

  const expectedHash = LOCAL_AUTH_HASHES[user.username.toLowerCase()];
  if (!expectedHash) return null;

  const candidateHash = CryptoJS.SHA256(
    `${AUTH_DIGEST_NAMESPACE}:${user.username.toLowerCase()}:${cleanPass}`
  ).toString();

  if (constantTimeHexEquals(candidateHash, expectedHash)) {
    return user;
  }

  return null;
}
