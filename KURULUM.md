# Volatility Memory Forensics GUI — Kurulum ve Kullanım Kılavuzu

## Genel Bakış

Bu uygulama, Volatility 2 ve Volatility 3 framework'lerini web tabanlı bir arayüzle kullanmanızı sağlayan bir bellek adli analiz (memory forensics) aracıdır. Oturum yönetimi, plugin çalıştırma, gerçek zamanlı çıktı görüntüleme ve timeline analizi içermektedir.

---

## Sistem Gereksinimleri

| Bileşen | Gereksinim |
|---|---|
| Node.js | v20+ |
| Python | 3.11+ |
| pnpm | v9+ |
| PostgreSQL | 14+ |
| RAM | En az 4GB (büyük bellek imajları için 8GB+ önerilir) |
| Disk | En az 10GB (bellek imajları için ek alan gerekebilir) |

---

## Kurulum Adımları

### 1. Bağımlılıkları Yükle

```bash
# Tüm workspace bağımlılıklarını yükle
pnpm install
```

### 2. Volatility 3 Kurulumu (Önerilen)

Volatility 3, Python 3 ile çalışır ve profil gerektirmez. Otomatik OS algılama yapar.

```bash
pip install volatility3
```

Kurulumu doğrula:
```bash
vol --help
```

Başarılı kurulumdan sonra `vol` komutu PATH'te şu konumda bulunur:
```
~/.local/bin/vol  (veya /home/runner/workspace/.pythonlibs/bin/vol)
```

#### Volatility 3 ile Sembol Tabloları

Volatility 3, sembol tablolarını otomatik olarak Microsoft'un symbol server'ından indirir. İnternet erişimi gerekmektedir. Offline ortamlarda:

```bash
# Symbol tablolarını manuel indirme için
vol --offline -f <dosya.dmp> windows.info
```

Önceden indirilen symbol tablolarını `/tmp/volatility3_symbols/` dizinine koyabilirsiniz.

---

### 3. Volatility 2 Kurulumu (Opsiyonel, Python 2 gerektirir)

> **Not:** Volatility 2, Python 2.7 gerektirmektedir. Modern sistemlerde Python 2 kurulumu zor olabilir. Mümkünse Volatility 3 kullanmanız önerilir.

```bash
# Python 2.7'yi kur (Nix/NixOS üzerinde)
nix-env -iA nixpkgs.python27

# Volatility 2 kaynak kodunu indir
git clone https://github.com/volatilityfoundation/volatility.git /home/runner/volatility2

# vol.py wrapper oluştur (PATH'e eklenecek)
cat > ~/.local/bin/vol.py << 'EOF'
#!/bin/bash
exec python2 /home/runner/volatility2/vol.py "$@"
EOF
chmod +x ~/.local/bin/vol.py
```

Kurulumu doğrula:
```bash
vol.py --help
```

#### Volatility 2 Ek Bağımlılıkları (opsiyonel ama önerilir)

```bash
# pycryptodome — hashdump, registry pluginleri için
pip2 install pycryptodome

# distorm3 — disassembly pluginleri için
pip2 install distorm3

# PIL — screenshot pluginleri için
pip2 install Pillow
```

---

### 4. Veritabanı Kurulumu

```bash
# Veritabanı şemasını oluştur (ilk kurulumda)
pnpm --filter @workspace/db run push
```

Çevre değişkenleri (otomatik olarak ayarlanır):
- `DATABASE_URL` — PostgreSQL bağlantı adresi
- `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`

---

### 5. Uygulamayı Başlat

#### API Sunucusu
```bash
PORT=8080 pnpm --filter @workspace/api-server run dev
```

#### Frontend
```bash
PORT=25547 BASE_PATH=/ pnpm --filter @workspace/volatility-gui run dev
```

Tarayıcınızda `http://localhost:25547` adresini açın.

---

## Çevre Değişkenleri

| Değişken | Açıklama | Varsayılan |
|---|---|---|
| `PORT` | API sunucusunun dinleyeceği port | Zorunlu |
| `DATABASE_URL` | PostgreSQL bağlantı URL'si | Zorunlu |
| `UPLOAD_DIR` | Yüklenen bellek imajlarının saklanacağı dizin | `/tmp/volatility_uploads` |

---

## Kullanım Kılavuzu

### Oturum Oluşturma

1. Ana sayfada **"New Session"** butonuna tıklayın.
2. Oturuma bir isim verin.
3. Bellek imajını sürükleyip bırakın veya **"Upload Memory Image"** butonuna tıklayın.
   - Desteklenen formatlar: `.dmp`, `.raw`, `.mem`, `.vmem`, `.img`, `.bin`
   - Büyük dosyalar (>100MB) otomatik olarak chunk'lara bölünerek yüklenir.

### Profil Algılama (Volatility 2)

Volatility 2 pluginleri için bir OS profili gereklidir. Profil algılamak için:

1. Session Workspace'de üst kısımdaki **"Detect Profile"** butonuna tıklayın.
2. Sistem, `vol.py imageinfo` veya Volatility 3'ün `windows.info` pluginini çalıştırarak OS'u tespit eder.
3. Algılanan profil (örn. `Win7SP1x64`) üst başlıkta gösterilir.

> **Volatility 3 kullanıcıları** için profil algılamaya gerek yoktur. `windows.*`, `linux.*`, `mac.*` formatındaki pluginler otomatik olarak OS'u algılar.

### Plugin Çalıştırma

1. Sol panelden bir plugin seçin (örn. `windows.pslist`, `pslist`, `netscan`).
2. İsteğe bağlı argümanlar ekleyin (örn. `--pid 1234`).
3. **"Run"** butonuna tıklayın.
4. Sonuçlar terminal benzeri bir panelde gösterilir.

#### Komut Editörü

**"Edit"** butonuna tıklayarak tam komutu görebilir ve düzenleyebilirsiniz:

```
vol -f "memory.dmp" windows.pslist --pid 1234
```

Bu editörde komutu değiştirerek çalıştırabilirsiniz. Argümanlar plugin adından sonraki kısımdan alınır.

#### Parametre Referansı

Sağ paneldeki **"Info"** butonuna tıklayarak seçili plugin için:
- Kullanım bilgisi
- Desteklenen parametreler (tıklanarak otomatik eklenir)
- Desteklenen işletim sistemleri

bilgilerine ulaşabilirsiniz.

### Çıktı Dışa Aktarma

Her başarılı plugin çalıştırmasından sonra şu formatlarda dışa aktarabilirsiniz:

| Format | Kullanım |
|---|---|
| **CSV** | Excel, pandas, veri analizi |
| **JSON** | Programatik işleme, REST API'leri |
| **Timesketch JSONL** | Timesketch, Plaso/log2timeline ile timeline analizi |

### Timeline Analizi

1. Üst sağdaki **"Timeline"** butonuna tıklayın.
2. Tüm plugin çalıştırmalarından çıkarılan zaman damgalı olaylar kronolojik olarak listelenir.
3. Olay tipine göre filtreleyin: `process`, `network`, `file`, `registry`, `malware`, `suspicious`.
4. Dışa aktarma formatları:
   - **CSV** — tablo formatı
   - **JSON** — ham olaylar
   - **Timesketch JSONL** — Timesketch'e doğrudan import

#### Timesketch'e Import

```bash
# Timesketch CLI ile import
timesketch-cli import --timeline-name "Memory Analysis" \
  --file session_1_timesketch.jsonl \
  --sketch-id <sketch_id>
```

---

## Desteklenen Plugin Kategorileri

### Volatility 3 (Önerilen)

| Kategori | Örnek Pluginler |
|---|---|
| Processes | `windows.pslist`, `windows.pstree`, `windows.cmdline` |
| Network | `windows.netscan`, `windows.netstat` |
| Memory | `windows.malfind`, `windows.memmap` |
| Registry | `windows.registry.hivelist`, `windows.registry.printkey` |
| Files | `windows.filescan`, `windows.dumpfiles` |
| Malware | `windows.malfind`, `windows.ssdt`, `windows.modules` |
| System | `windows.info`, `windows.hashdump`, `windows.svcscan` |
| Linux | `linux.pslist`, `linux.pstree`, `linux.netfilter` |

### Volatility 2

| Kategori | Örnek Pluginler |
|---|---|
| Processes | `pslist`, `pstree`, `cmdline`, `dlllist` |
| Network | `netscan`, `connections`, `connscan` |
| Registry | `hivelist`, `printkey`, `userassist` |
| Files | `filescan`, `mftparser` |
| Malware | `malfind`, `apihooks`, `ssdt`, `modules` |
| System | `imageinfo`, `hashdump`, `svcscan` |

---

## Sorun Giderme

### "Profile not detected" Hatası

- Volatility 2 kullanıyorsanız: `vol.py` PATH'te bulunmalıdır.
- Çözüm: Volatility 3 pluginlerini kullanın (`windows.pslist` gibi `.` içeren pluginler).
- Python 2'nin doğru kurulduğundan emin olun: `python2 --version`

### Plugin Hata Veriyor

Hata çıktısı panelinde şunlar görünür:
- Çalıştırılan tam komut
- Çıkış kodu (Exit Code)
- Stdout ve Stderr çıktısı

Sık karşılaşılan hatalar:
- `Could not find dtb` — Hatalı profil, farklı bir profil deneyin.
- `No symbol table` — Volatility 3 için internet bağlantısı gerekir.
- `Permission denied` — Bellek imajı dosyasının okuma izinlerini kontrol edin.
- `Timeout` — Büyük bellek imajları için işlem süresi uzayabilir (120s timeout).

### Büyük Dosya Yükleme Sorunları

50MB'dan büyük dosyalar chunk'lara bölünerek yüklenir. Yükleme kesintisiz tamamlanmalıdır. Kesintilerde yüklemeyi yeniden başlatın.

### Veritabanı Bağlantı Hatası

```bash
# Veritabanı durumunu kontrol et
psql $DATABASE_URL -c "SELECT 1"

# Şemayı yeniden oluştur
pnpm --filter @workspace/db run push
```

---

## Geliştirme Ortamı

### API Kodunu Değiştirme

API şemasını değiştirdikten sonra:

```bash
# OpenAPI spec güncellendikten sonra React hooks'larını ve Zod şemalarını yeniden oluştur
pnpm --filter @workspace/api-spec run codegen
```

### Volatility Plugin Listesini Güncelleme

`artifacts/api-server/src/lib/plugins.ts` dosyasında plugin tanımlarını güncelleyin.

### Test Belleği İmajları (Demo)

Gerçek bir bellek imajınız olmasa da sistem simüle edilmiş çıktı üretir. Gerçek analiz için:
- [MemLabs](https://github.com/stuxnet999/MemLabs) — CTF bellek imajları
- [Volatility Labs](https://code.google.com/archive/p/volatility/wikis/SampleMemoryImages.wiki) — örnek imajlar
- VMware / VirtualBox — sanal makinenin belleğini `.vmem` olarak döküm alın

---

## Mimari

```
workspace/
├── artifacts/
│   ├── api-server/        # Express.js API (port 8080)
│   │   └── src/
│   │       ├── lib/
│   │       │   ├── volatility.ts  # Volatility 2/3 entegrasyonu
│   │       │   └── plugins.ts     # Plugin kataloğu
│   │       └── routes/
│   │           ├── sessions.ts    # Oturum ve yükleme yönetimi
│   │           └── plugins.ts     # Plugin çalıştırma ve timeline
│   └── volatility-gui/    # React + Vite frontend (port 25547)
│       └── src/
│           └── pages/
│               ├── Home.tsx               # Oturum listesi
│               ├── SessionWorkspace.tsx   # Ana analiz arayüzü
│               └── Timeline.tsx           # Timeline görünümü
├── lib/
│   ├── db/                # Drizzle ORM + PostgreSQL şeması
│   ├── api-spec/          # OpenAPI 3 şeması
│   ├── api-zod/           # Otomatik üretilmiş Zod şemaları
│   └── api-client-react/  # Otomatik üretilmiş React Query hook'ları
└── /home/runner/volatility2/  # Volatility 2 kaynak kodu
```

---

## Lisans ve Atıflar

- [Volatility Foundation](https://www.volatilityfoundation.org/) — Volatility 2 & 3
- [Timesketch](https://timesketch.org/) — Timeline analizi
- [Plaso/log2timeline](https://log2timeline.net/) — Süper timeline oluşturma
