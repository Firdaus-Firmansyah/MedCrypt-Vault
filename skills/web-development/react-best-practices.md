# Web Development Skill (`react-best-practices` & `composition-patterns`)
> Adaptasi dari kategori **Web Development** ([agenticskills.io](https://agenticskills.io/category/web-development)) untuk stack **React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui + `@xyflow/react`**.

## 1. Komposisi Komponen & Struktur
- **Satu komponen = satu tanggung jawab:** pisahkan komponen primitif (`src/components/ui/`) dari komponen domain medis (`src/components/medical/`), hooks (`src/hooks/`), dan utilitas (`src/lib/`).
- **Compound / Slot Composition:** manfaatkan komposisi Radix UI / shadcn/ui (`CardHeader` + `CardContent`, `TabsTrigger` + `TabsContent`) dibandingkan meneruskan terlalu banyak props boolean.
- **Strict TypeScript:** gunakan tipe eksplisit untuk seluruh response API (`EncodeResponse`, `ExtractResponse`, `ForensicReport`); hindari `any`.

## 2. Performa Rendering React
- **Hindari Waterfall Request:** jalankan pemanggilan independen secara paralel dengan `Promise.all`; lakukan *abort* request lama memakai `AbortController` saat komponen unmount.
- **State Lokal & Derived State:** jangan simpan nilai yang bisa dihitung langsung (seperti persentase penghematan ruang atau label status PSNR) di `useState` duplikat.
- **Memoization Terarah:** gunakan `useMemo` untuk transformasi dataset chart `Recharts` (histogram 256 bin, kurva Chi-Square) dan array `nodes`/`edges` pada React Flow (`@xyflow/react`).
- **Lazy / Code Splitting:** pertimbangkan `React.lazy` + `Suspense` untuk tab **Forensic & Quality Lab** (`Recharts` + viewer berat) agar *initial bundle* tetap ringan.

## 3. Penanganan File Biner & Preview Citra
- Gunakan `URL.createObjectURL(file)` untuk pratinjau instan citra X-Ray cover/stego dan selalu panggil `URL.revokeObjectURL(url)` di cleanup `useEffect` untuk mencegah kebocoran memori.
- Untuk unduhan citra stego PNG hasil backend (`responseType: 'blob'`), buat anchor download sementara lalu bersihkan kembali objek URL-nya.

## 4. Diagram Interaktif (`@xyflow/react`)
- Setiap diagram alur pipeline (LZ77 → Huffman → AES-256-GCM → 2D-DWT → IDWT) di antarmuka web **wajib menggunakan `@xyflow/react`** (bukan paket legacy `reactflow`), sertakan `import '@xyflow/react/dist/style.css'`, bungkus dengan tinggi eksplisit (`h-[420px] w-full`), dan aktifkan `fitView`.
