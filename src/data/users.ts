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

export const MILITARY_USERS: UserProfile[] = [
  {
    id: "kadiskomlekau",
    no: 1,
    username: "kadiskomlekau",
    aliases: ["kadiskomlekau", "kadis", "517461"],
    nrp: "517461",
    jabatan: "Kadiskomlekau",
    pangkat: "Marsma TNI",
    nama: "I G.K. Alit Erbawa, S.T., M.M.",
    pangkatNama: "Marsma TNI I G.K. Alit Erbawa, S.T., M.M.",
    spesialisasi: "Avionik",
    role: "Kepala Dinas Komunikasi & Elektronika AU",
  },
  {
    id: "sesdiskomlekau",
    no: 2,
    username: "sesdiskomlekau",
    aliases: ["sesdiskomlekau", "sesdis", "517460"],
    nrp: "517460",
    jabatan: "Sesdiskomlekau",
    pangkat: "Kolonel Lek",
    nama: "Untung Kushermiandono",
    pangkatNama: "Kolonel Lek Untung Kushermiandono",
    spesialisasi: "Radar",
    role: "Sekretaris Dinas Komunikasi & Elektronika AU",
  },
  {
    id: "kasubdisbinproflek",
    no: 3,
    username: "kasubdisbinproflek",
    aliases: ["kasubdisbinproflek", "binproflek", "523402"],
    nrp: "523402",
    jabatan: "Kasubdisbinproflek",
    pangkat: "Kolonel Lek",
    nama: "Irin Kurnia Aji, S.T.",
    pangkatNama: "Kolonel Lek Irin Kurnia Aji, S.T.",
    spesialisasi: "Radar",
    role: "Kepala Subdinas Pembinaan Profesi Elektronika",
  },
  {
    id: "kasipasubdisbinproflek",
    no: 4,
    username: "kasipasubdisbinproflek",
    aliases: ["kasipasubdisbinproflek", "kasipa", "531211"],
    nrp: "531211",
    jabatan: "Kasipa Subdisbinproflek",
    pangkat: "Letkol Lek",
    nama: "Bambang Budi P.",
    pangkatNama: "Letkol Lek Bambang Budi P.",
    spesialisasi: "Avionik",
    role: "Kepala Seksi Perwira Subdisbinproflek",
  },
  {
    id: "kasibatasubdisbinproflek",
    no: 5,
    username: "kasibatasubdisbinproflek",
    aliases: ["kasibatasubdisbinproflek", "kasibata", "533637"],
    nrp: "533637",
    jabatan: "Kasibata Subdisbinproflek",
    pangkat: "Letkol Lek",
    nama: "Rudi Ernanto, S.T., M.I.Pol.",
    pangkatNama: "Letkol Lek Rudi Ernanto, S.T., M.I.Pol.",
    spesialisasi: "Komunikasi",
    role: "Kepala Seksi Bintara & Tamtama Subdisbinproflek",
  },
  {
    id: "kasubdisrudal",
    no: 6,
    username: "kasubdisrudal",
    aliases: ["kasubdisrudal", "rudal", "526316"],
    nrp: "526316",
    jabatan: "Kasubdisrudal",
    pangkat: "Kolonel Lek",
    nama: "Yudhi Eko Santoso",
    pangkatNama: "Kolonel Lek Yudhi Eko Santoso",
    spesialisasi: "Radar",
    role: "Kepala Subdinas Peluru Kendali (Rudal)",
  },
];

export function authenticateUser(usernameInput: string, passwordInput: string): UserProfile | null {
  const cleanUser = usernameInput.trim().toLowerCase().replace(/[\s_\-.]/g, "");
  const cleanPass = passwordInput.trim();

  for (const user of MILITARY_USERS) {
    const isUserMatch =
      user.username.toLowerCase().replace(/[\s_\-.]/g, "") === cleanUser ||
      user.nrp === cleanPass && user.nrp === cleanUser ||
      user.aliases.some(alias => alias.toLowerCase().replace(/[\s_\-.]/g, "") === cleanUser);

    // Password MUST match their NRP
    const isPassMatch = user.nrp === cleanPass;

    if (isUserMatch && isPassMatch) {
      return user;
    }
  }

  return null;
}
