# Folder Sumber Basis Data Personel Korps Elektronika TNI AU

Simpan / perbarui file database personel di folder ini (`.xlsx`, `.xls`, `.csv`, atau `.json`).
Sistem akan secara otomatis:
1. Memindai folder ini setiap 10 menit (600 detik).
2. Selalu memilih dan memuat file yang paling baru (berdasarkan waktu modifikasi terbaru / mtime).
3. Jika terdapat file baru yang ditambahkan atau diubah, server dan antarmuka dashboard akan langsung memperbarui data personel secara otomatis.
