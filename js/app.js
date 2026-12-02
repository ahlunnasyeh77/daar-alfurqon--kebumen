// js/app.js
import { db } from "./firebase-config.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

function escapeHTML(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getSafeImageUrl(url = "") {
  const trimmed = String(url).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("data:image/")) {
    const match = trimmed.match(/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/);
    return match ? trimmed : "";
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch (_) {
    return "";
  }
  return "";
}

function ekstrakGambarBerita(berita = {}) {
  const list = [];
  if (Array.isArray(berita.gambarUrls)) {
    for (const item of berita.gambarUrls) {
      const safe = getSafeImageUrl(item);
      if (safe) list.push(safe);
    }
  }
  if (list.length === 0 && berita.gambarUrl) {
    const safeSingle = getSafeImageUrl(berita.gambarUrl);
    if (safeSingle) list.push(safeSingle);
  }
  return list;
}

function renderGaleriKartuBerita(imgs = [], judul = "") {
  if (!imgs.length) return "";
  if (imgs.length === 1) {
    return `<img src="${escapeHTML(imgs[0])}" alt="${escapeHTML(judul)}" class="berita-thumb" loading="lazy">`;
  }

  return `
    <div class="berita-multi-grid count-${Math.min(imgs.length, 4)}">
      ${imgs.slice(0, 4).map((src, idx) => `
        <div class="berita-multi-cell">
          <img src="${escapeHTML(src)}" alt="${escapeHTML(judul)} - foto ${idx + 1}" loading="lazy">
          ${idx === 3 && imgs.length > 4 ? `<span class="berita-foto-more">+${imgs.length - 4}</span>` : ""}
        </div>
      `).join("")}
      <span class="berita-foto-badge">${imgs.length} foto</span>
    </div>
  `;
}

function formatTanggal(timestamp) {
  if (!timestamp) return "Baru saja";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Baru saja";
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
}

// Menu HP
const menuToggle = document.getElementById("menu-toggle");
const navLinks = document.getElementById("nav-links");
menuToggle?.addEventListener("click", () => {
  const isOpen = navLinks.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});
navLinks?.querySelectorAll("a").forEach((a) => {
  a.addEventListener("click", () => {
    navLinks.classList.remove("open");
    menuToggle.setAttribute("aria-expanded", "false");
  });
});

// Cek Hafalan Santri + Riwayat Setoran
document.getElementById("btn-cek-hafalan")?.addEventListener("click", async () => {
  const nis = document.getElementById("input-nis").value.trim().toUpperCase();
  const hasilEl = document.getElementById("hasil-hafalan");

  if (!nis) {
    alert("Silakan masukkan NIS santri terlebih dahulu.");
    return;
  }

  hasilEl.classList.remove("hidden");
  hasilEl.innerHTML = "<p>Mencari data santri...</p>";

  try {
    const santriRef = doc(db, "santri", nis);
    const snap = await getDoc(santriRef);

    if (!snap.exists()) {
      hasilEl.innerHTML = `<p style="color:#dc2626;">Data santri dengan NIS <strong>${escapeHTML(nis)}</strong> tidak ditemukan.</p>`;
      return;
    }

    const data = snap.data();
    let riwayatHtml = "";
    try {
      const qRiwayat = query(
        collection(db, "santri", nis, "riwayat_setoran"),
        orderBy("tanggal", "desc"),
        limit(10)
      );
      const rSnap = await getDocs(qRiwayat);
      if (!rSnap.empty) {
        const rows = [];
        rSnap.forEach((rDoc) => {
          const r = rDoc.data();
          rows.push(`
            <tr>
              <td>${escapeHTML(formatTanggal(r.tanggal))}</td>
              <td><strong>${escapeHTML(r.jenis || "-")}</strong></td>
              <td>${escapeHTML(r.materi || "-")}</td>
              <td>${escapeHTML(r.nilai || "-")}</td>
              <td>${escapeHTML(r.catatan || "-")}</td>
            </tr>
          `);
        });
        riwayatHtml = `
          <div style="margin-top:18px;">
            <h4 style="color:var(--primary); margin-bottom:10px;">Rekap Setoran Harian Terbaru</h4>
            <div class="table-responsive">
              <table>
                <thead><tr><th>Tanggal</th><th>Jenis</th><th>Materi</th><th>Nilai</th><th>Catatan</th></tr></thead>
                <tbody>${rows.join("")}</tbody>
              </table>
            </div>
          </div>
        `;
      }
    } catch (_) {}

    hasilEl.innerHTML = `
      <h3>${escapeHTML(data.nama)} (${escapeHTML(nis)})</h3>
      <p><strong>Total Hafalan:</strong> ${Number(data.juz || 0)} Juz | <strong>Capaian Terakhir:</strong> ${escapeHTML(data.surah)}</p>
      <p style="margin-top:6px;"><strong>Predikat Keseluruhan:</strong> ${escapeHTML(data.predikat)}</p>
      ${riwayatHtml}
    `;
  } catch (err) {
    hasilEl.innerHTML = `<p style="color:#dc2626;">Terjadi kesalahan: ${escapeHTML(err.message)}</p>`;
  }
});

// Berita + Multi-Foto + Popup + Komentar Realtime
let beritaCache = [];
let aktifBeritaId = null;
let unsubKomentarAktif = null;

const modalEl = document.getElementById("berita-modal");
const modalJudul = document.getElementById("modal-berita-judul");
const modalWaktu = document.getElementById("modal-berita-waktu");
const modalGambar = document.getElementById("modal-berita-gambar");
const modalGaleri = document.getElementById("modal-berita-galeri");
const modalTeks = document.getElementById("modal-berita-teks");
const daftarKomentarEl = document.getElementById("daftar-komentar-berita");
const jumlahKomentarEl = document.getElementById("jumlah-komentar");

function renderDaftarKomentar(docs) {
  if (!daftarKomentarEl || !jumlahKomentarEl) return;
  jumlahKomentarEl.textContent = String(docs.length);

  if (docs.length === 0) {
    daftarKomentarEl.innerHTML = '<p class="komentar-kosong">Belum ada komentar. Jadilah yang pertama berkomentar.</p>';
    return;
  }

  daftarKomentarEl.innerHTML = docs.map((kDoc) => {
    const k = kDoc.data();
    return `
      <div class="komentar-item">
        <div class="komentar-meta">
          <strong>${escapeHTML(k.nama || "Anonim")}</strong>
          <span>${escapeHTML(formatTanggal(k.waktu))}</span>
        </div>
        <p>${escapeHTML(k.isi || "")}</p>
      </div>
    `;
  }).join("");
}

function subscribeKomentarBerita(beritaId) {
  if (unsubKomentarAktif) {
    unsubKomentarAktif();
    unsubKomentarAktif = null;
  }
  const qKomen = query(collection(db, "berita", beritaId, "komentar"), orderBy("waktu", "desc"));
  unsubKomentarAktif = onSnapshot(qKomen, (snap) => {
    renderDaftarKomentar(snap.docs);
  });
}

function bukaModalBerita(beritaId) {
  const berita = beritaCache.find((item) => item.id === beritaId);
  if (!berita || !modalEl) return;

  aktifBeritaId = berita.id;
  modalJudul.textContent = berita.judul || "Detail Berita";
  modalWaktu.textContent = `Dipublikasikan: ${formatTanggal(berita.waktu)}`;
  modalTeks.textContent = berita.isi || "";

  const imgs = ekstrakGambarBerita(berita);
  modalGambar?.removeAttribute("src");
  modalGambar?.classList.add("hidden");

  if (modalGaleri) {
    if (imgs.length > 0) {
      modalGaleri.innerHTML = imgs.map((src, idx) => `
        <img src="${escapeHTML(src)}" alt="${escapeHTML(berita.judul || "Berita")} - foto ${idx + 1}" class="modal-gambar-item">
      `).join("");
      modalGaleri.classList.remove("hidden");
    } else {
      modalGaleri.innerHTML = "";
      modalGaleri.classList.add("hidden");
    }
  } else if (modalGambar && imgs.length > 0) {
    modalGambar.src = imgs[0];
    modalGambar.alt = berita.judul || "Gambar berita";
    modalGambar.classList.remove("hidden");
  }

  modalEl.classList.remove("hidden");
  document.body.classList.add("modal-open");
  subscribeKomentarBerita(berita.id);
}

function tutupModalBerita() {
  aktifBeritaId = null;
  if (unsubKomentarAktif) {
    unsubKomentarAktif();
    unsubKomentarAktif = null;
  }
  modalEl?.classList.add("hidden");
  if (document.getElementById("undangan-modal")?.classList.contains("hidden")) {
    document.body.classList.remove("modal-open");
  }
}

document.getElementById("btn-tutup-modal")?.addEventListener("click", tutupModalBerita);
document.getElementById("btn-tutup-modal-bawah")?.addEventListener("click", tutupModalBerita);
modalEl?.addEventListener("click", (e) => {
  if (e.target === modalEl) tutupModalBerita();
});

document.getElementById("form-komentar-berita")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!aktifBeritaId) return;

  const namaInput = document.getElementById("komentar-nama");
  const isiInput = document.getElementById("komentar-isi");
  const btnKirim = document.getElementById("btn-kirim-komentar");
  const nama = namaInput.value.trim();
  const isi = isiInput.value.trim();
  if (!nama || !isi) return;

  btnKirim.disabled = true;
  btnKirim.textContent = "Mengirim...";
  try {
    await addDoc(collection(db, "berita", aktifBeritaId, "komentar"), {
      nama,
      isi,
      waktu: serverTimestamp()
    });
    isiInput.value = "";
  } catch (err) {
    alert("Gagal mengirim komentar: " + err.message);
  } finally {
    btnKirim.disabled = false;
    btnKirim.textContent = "Kirim Komentar";
  }
});

const qBerita = query(collection(db, "berita"), orderBy("waktu", "desc"));
onSnapshot(qBerita, (snapshot) => {
  const container = document.getElementById("list-berita");
  if (!container) return;
  beritaCache = [];

  if (snapshot.empty) {
    container.innerHTML = '<div class="card"><p>Belum ada pengumuman terbaru.</p></div>';
    return;
  }

  let html = "";
  snapshot.forEach((docSnap) => {
    const b = { id: docSnap.id, ...docSnap.data() };
    beritaCache.push(b);
    const imgs = ekstrakGambarBerita(b);
    html += `
      <article class="card card-berita" data-berita-id="${escapeHTML(b.id)}" tabindex="0" role="button">
        ${renderGaleriKartuBerita(imgs, b.judul || "Berita")}
        <span class="card-tag">${escapeHTML(formatTanggal(b.waktu))}</span>
        <h3>${escapeHTML(b.judul || "")}</h3>
        <p class="berita-ringkasan">${escapeHTML(b.isi || "")}</p>
        <span class="berita-baca">Lihat semua foto &amp; komentar &rarr;</span>
      </article>
    `;
  });

  container.innerHTML = html;
  container.querySelectorAll(".card-berita").forEach((card) => {
    const open = () => bukaModalBerita(card.dataset.beritaId);
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });
});

// Undangan Resmi yang Sudah Diterbitkan Admin
let undanganCache = [];
let aktifUndangan = null;
const undanganModalEl = document.getElementById("undangan-modal");

function tutupModalUndangan() {
  aktifUndangan = null;
  undanganModalEl?.classList.add("hidden");
  if (modalEl?.classList.contains("hidden")) {
    document.body.classList.remove("modal-open");
  }
}

document.getElementById("btn-tutup-undangan")?.addEventListener("click", tutupModalUndangan);
document.getElementById("btn-tutup-undangan-bawah")?.addEventListener("click", tutupModalUndangan);
undanganModalEl?.addEventListener("click", (e) => {
  if (e.target === undanganModalEl) tutupModalUndangan();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!modalEl?.classList.contains("hidden")) tutupModalBerita();
    if (!undanganModalEl?.classList.contains("hidden")) tutupModalUndangan();
  }
});

document.getElementById("btn-salin-undangan-modal")?.addEventListener("click", async () => {
  if (!aktifUndangan) return;
  const teks = [
    "Assalamu'alaikum Warahmatullahi Wabarakatuh",
    "",
    `*${aktifUndangan.judul || ""}*`,
    `Kepada Yth.: *${aktifUndangan.kepada || ""}*`,
    "",
    `Hari/Tanggal: ${aktifUndangan.tanggal || ""}`,
    `Waktu: ${aktifUndangan.waktuAcara || ""}`,
    `Tempat: ${aktifUndangan.tempat || ""}`,
    aktifUndangan.catatan ? `\nCatatan: ${aktifUndangan.catatan}` : "",
    "",
    "Wassalamu'alaikum Warahmatullahi Wabarakatuh",
    `*${aktifUndangan.pengirim || "Pengurus PPTQ Daar Al-Furqon Kebumen"}*`
  ].filter(Boolean).join("\n");

  await navigator.clipboard.writeText(teks);
  document.getElementById("status-undangan-modal").textContent = "Teks undangan berhasil disalin!";
});

document.getElementById("btn-cetak-undangan-modal")?.addEventListener("click", () => {
  document.body.classList.add("printing-undangan");
  window.print();
  setTimeout(() => document.body.classList.remove("printing-undangan"), 400);
});

const qUndangan = query(collection(db, "undangan"), orderBy("waktu", "desc"));
onSnapshot(qUndangan, (snapshot) => {
  const container = document.getElementById("list-undangan");
  if (!container) return;
  undanganCache = [];

  if (snapshot.empty) {
    container.innerHTML = '<div class="card"><p>Belum ada undangan acara yang diterbitkan.</p></div>';
    return;
  }

  let html = "";
  snapshot.forEach((docSnap) => {
    const u = { id: docSnap.id, ...docSnap.data() };
    undanganCache.push(u);
    html += `
      <article class="card card-berita" data-undangan-id="${escapeHTML(u.id)}" tabindex="0" role="button">
        <span class="card-tag">${escapeHTML(u.jenis || "Undangan")}</span>
        <h3>${escapeHTML(u.judul || "")}</h3>
        <p class="berita-ringkasan">
          <strong>Kepada:</strong> ${escapeHTML(u.kepada || "-")}<br>
          <strong>Waktu:</strong> ${escapeHTML(u.tanggal || "")} &bull; ${escapeHTML(u.waktuAcara || "")}<br>
          <strong>Tempat:</strong> ${escapeHTML(u.tempat || "")}
        </p>
        <span class="berita-baca">Buka kartu undangan &rarr;</span>
      </article>
    `;
  });

  container.innerHTML = html;
  container.querySelectorAll("[data-undangan-id]").forEach((card) => {
    const open = () => {
      const item = undanganCache.find((x) => x.id === card.dataset.undanganId);
      if (!item || !undanganModalEl) return;
      aktifUndangan = item;
      document.getElementById("modal-undangan-jenis").textContent = item.jenis || "Undangan Resmi";
      document.getElementById("modal-undangan-judul").textContent = item.judul || "";
      document.getElementById("modal-undangan-kepada").textContent = item.kepada || "-";
      document.getElementById("modal-undangan-tanggal").textContent = item.tanggal || "-";
      document.getElementById("modal-undangan-waktu").textContent = item.waktuAcara || "-";
      document.getElementById("modal-undangan-tempat").textContent = item.tempat || "-";
      document.getElementById("modal-undangan-catatan").textContent = item.catatan || "";
      document.getElementById("modal-undangan-pengirim").textContent = item.pengirim || "Pengurus PPTQ Daar Al-Furqon Kebumen";
      document.getElementById("status-undangan-modal").textContent = "";
      undanganModalEl.classList.remove("hidden");
      document.body.classList.add("modal-open");
    };
    card.addEventListener("click", open);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });
});

// Pendaftaran Santri Baru (PSB)
document.getElementById("form-psb")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await addDoc(collection(db, "pendaftar"), {
      nama: document.getElementById("psb-nama").value.trim(),
      asal: document.getElementById("psb-asal").value.trim(),
      program: document.getElementById("psb-program").value,
      wa: document.getElementById("psb-wa").value.trim(),
      waktu: serverTimestamp()
    });
    alert("Alhamdulillah, pendaftaran Anda berhasil dikirim!");
    e.target.reset();
  } catch (err) {
    alert("Gagal mengirim pendaftaran: " + err.message);
  }
});
