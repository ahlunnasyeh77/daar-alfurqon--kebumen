// js/admin.js
import { db, auth } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  addDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const MAX_FOTO_BERITA = 4;
const MAX_TOTAL_CHARS_BASE64 = 780000; // aman di bawah batas 1 MB dokumen Firestore

function escapeHTML(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function sanitizeImageSrc(src = "") {
  const trimmed = String(src).trim();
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
      const safe = sanitizeImageSrc(item);
      if (safe) list.push(safe);
    }
  }
  if (list.length === 0 && berita.gambarUrl) {
    const safeSingle = sanitizeImageSrc(berita.gambarUrl);
    if (safeSingle) list.push(safeSingle);
  }
  return list;
}

// Kompres file gambar di browser menjadi JPEG Base64
function kompresSatuGambarKeBase64(file, maxWidth = 640, quality = 0.65) {
  return new Promise((resolve, reject) => {
    const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      reject(new Error(`"${file.name}" bukan format JPG, PNG, atau WebP.`));
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        let targetWidth = img.width;
        let targetHeight = img.height;

        if (targetWidth > maxWidth) {
          targetHeight = Math.round((targetHeight * maxWidth) / targetWidth);
          targetWidth = maxWidth;
        }

        const canvas = document.createElement("canvas");
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        let currentQuality = quality;
        let dataUrl = canvas.toDataURL("image/jpeg", currentQuality);
        while (dataUrl.length > 260000 && currentQuality > 0.3) {
          currentQuality -= 0.1;
          dataUrl = canvas.toDataURL("image/jpeg", currentQuality);
        }

        if (dataUrl.length > 360000) {
          reject(new Error(`Ukuran "${file.name}" masih terlalu besar. Pilih foto beresolusi lebih kecil.`));
          return;
        }

        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error(`Gagal membaca "${file.name}".`));
      img.src = event.target.result;
    };
    reader.onerror = () => reject(new Error(`Gagal memuat "${file.name}" dari perangkat.`));
    reader.readAsDataURL(file);
  });
}

// Login & Logout Admin
const loginSection = document.getElementById("login-section");
const dashboardSection = document.getElementById("dashboard-section");

document.getElementById("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  const errEl = document.getElementById("login-error");
  errEl.textContent = "";

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    errEl.textContent = "Login gagal: " + err.message;
  }
});

document.getElementById("btn-logout").addEventListener("click", async () => {
  await signOut(auth);
});

onAuthStateChanged(auth, (user) => {
  if (user) {
    loginSection.classList.add("hidden");
    dashboardSection.classList.remove("hidden");
    muatDataAdmin();
  } else {
    loginSection.classList.remove("hidden");
    dashboardSection.classList.add("hidden");
  }
});

// Pratinjau & Kompres Multi-Foto Berita
let daftarGambarBeritaBase64 = [];
const inputFileBerita = document.getElementById("berita-gambar-file");
const statusKompresEl = document.getElementById("status-kompres-gambar");
const previewListEl = document.getElementById("preview-gambar-berita-list");

function renderPreviewAdmin() {
  if (!previewListEl) return;
  previewListEl.innerHTML = "";

  daftarGambarBeritaBase64.forEach((src, idx) => {
    const wrap = document.createElement("div");
    wrap.className = "admin-preview-item";
    wrap.innerHTML = `
      <img src="${src}" alt="Pratinjau foto ${idx + 1}" class="admin-thumb-kecil">
      <button type="button" class="btn-danger btn-sm-hapus" data-hapus-preview="${idx}">&times;</button>
    `;
    wrap.querySelector("[data-hapus-preview]").addEventListener("click", () => {
      daftarGambarBeritaBase64.splice(idx, 1);
      renderPreviewAdmin();
      perbaruiStatusKompres();
    });
    previewListEl.appendChild(wrap);
  });
}

function perbaruiStatusKompres() {
  if (!statusKompresEl) return;
  if (daftarGambarBeritaBase64.length === 0) {
    statusKompresEl.textContent = "";
    return;
  }
  const totalChars = daftarGambarBeritaBase64.reduce((acc, s) => acc + s.length, 0);
  const totalKB = Math.round((totalChars * 3) / 4 / 1024);
  statusKompresEl.textContent = `${daftarGambarBeritaBase64.length} foto siap (total ~${totalKB} KB, otomatis terkompres).`;
}

inputFileBerita?.addEventListener("change", async () => {
  const files = Array.from(inputFileBerita.files || []);
  daftarGambarBeritaBase64 = [];
  renderPreviewAdmin();
  statusKompresEl.textContent = "";

  if (files.length === 0) return;

  if (files.length > MAX_FOTO_BERITA) {
    inputFileBerita.value = "";
    statusKompresEl.textContent = `Maksimal ${MAX_FOTO_BERITA} foto dalam satu berita.`;
    return;
  }

  statusKompresEl.textContent = `Mengompres ${files.length} foto...`;
  try {
    const hasil = [];
    for (const file of files) {
      const b64 = await kompresSatuGambarKeBase64(file);
      hasil.push(b64);
    }

    const totalChars = hasil.reduce((acc, s) => acc + s.length, 0);
    if (totalChars > MAX_TOTAL_CHARS_BASE64) {
      inputFileBerita.value = "";
      statusKompresEl.textContent = "Total ukuran gabungan foto melebihi batas aman database. Kurangi jumlah foto atau pilih foto lebih kecil.";
      return;
    }

    daftarGambarBeritaBase64 = hasil;
    renderPreviewAdmin();
    perbaruiStatusKompres();
  } catch (err) {
    inputFileBerita.value = "";
    daftarGambarBeritaBase64 = [];
    renderPreviewAdmin();
    statusKompresEl.textContent = err.message;
  }
});

// Tambah Berita + Multi-Foto Base64
document.getElementById("form-berita").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-submit-berita");
  const judul = document.getElementById("berita-judul").value.trim();
  const isi = document.getElementById("berita-isi").value.trim();

  if (inputFileBerita.files?.length && daftarGambarBeritaBase64.length === 0) {
    alert("Foto belum selesai dikompres atau gagal diproses. Silakan pilih ulang foto.");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Mempublikasikan...";

  try {
    await addDoc(collection(db, "berita"), {
      judul,
      isi,
      gambarUrls: daftarGambarBeritaBase64,
      gambarUrl: daftarGambarBeritaBase64[0] || "",
      waktu: serverTimestamp()
    });
    alert("Berita berhasil dipublikasikan!");
    e.target.reset();
    daftarGambarBeritaBase64 = [];
    renderPreviewAdmin();
    statusKompresEl.textContent = "";
  } catch (err) {
    alert("Gagal mempublikasikan berita: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Publikasikan Berita";
  }
});

// Buat & Terbitkan Undangan Jadi
document.getElementById("form-undangan-admin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-submit-undangan");
  btn.disabled = true;
  btn.textContent = "Menerbitkan...";

  try {
    await addDoc(collection(db, "undangan"), {
      jenis: document.getElementById("undangan-jenis").value,
      judul: document.getElementById("undangan-judul").value.trim(),
      kepada: document.getElementById("undangan-kepada").value.trim(),
      tanggal: document.getElementById("undangan-tanggal").value.trim(),
      waktuAcara: document.getElementById("undangan-waktu").value.trim(),
      tempat: document.getElementById("undangan-tempat").value.trim(),
      pengirim: document.getElementById("undangan-pengirim").value.trim(),
      catatan: document.getElementById("undangan-catatan").value.trim(),
      waktu: serverTimestamp()
    });
    alert("Undangan berhasil diterbitkan ke halaman utama!");
    e.target.reset();
    document.getElementById("undangan-pengirim").value = "Pengurus PPTQ Daar Al-Furqon Kebumen";
  } catch (err) {
    alert("Gagal menerbitkan undangan: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Terbitkan Undangan ke Halaman Utama";
  }
});

// Input & Update Santri + Setoran Harian
document.getElementById("form-hafalan").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nis = document.getElementById("santri-nis").value.trim().toUpperCase();
  const nama = document.getElementById("santri-nama").value.trim();
  const juz = Number(document.getElementById("santri-juz").value);
  const surah = document.getElementById("santri-surah").value.trim();
  const predikat = document.getElementById("santri-predikat").value;

  const jenisSetoran = document.getElementById("setoran-jenis").value;
  const materiSetoran = document.getElementById("setoran-materi").value.trim();
  const nilaiSetoran = document.getElementById("setoran-nilai").value.trim();
  const catatanSetoran = document.getElementById("setoran-catatan").value.trim();

  try {
    const santriRef = doc(db, "santri", nis);
    const snap = await getDoc(santriRef);
    const dataUtama = { nama, juz, surah, predikat, updateTerakhir: serverTimestamp() };

    if (!snap.exists()) {
      await setDoc(santriRef, dataUtama);
    } else {
      await setDoc(santriRef, dataUtama, { merge: true });
    }

    if (materiSetoran) {
      await addDoc(collection(db, "santri", nis, "riwayat_setoran"), {
        jenis: jenisSetoran,
        materi: materiSetoran,
        nilai: nilaiSetoran || "-",
        catatan: catatanSetoran || "-",
        tanggal: serverTimestamp()
      });
    }

    alert(`Data ${nama} (${nis}) dan setoran berhasil disimpan!`);
    e.target.reset();
  } catch (err) {
    alert("Gagal menyimpan: " + err.message);
  }
});

// Muat Data Realtime
let unsubSantri = null;
let unsubPendaftar = null;
let unsubBeritaAdmin = null;
let unsubUndanganAdmin = null;
const unsubKomentarAdmin = new Map();

function muatDataAdmin() {
  if (unsubSantri) unsubSantri();
  if (unsubPendaftar) unsubPendaftar();
  if (unsubBeritaAdmin) unsubBeritaAdmin();
  if (unsubUndanganAdmin) unsubUndanganAdmin();
  unsubKomentarAdmin.forEach((fn) => fn());
  unsubKomentarAdmin.clear();

  unsubSantri = onSnapshot(collection(db, "santri"), (snapshot) => {
    const tbody = document.getElementById("tabel-santri");
    tbody.innerHTML = "";
    snapshot.forEach((docSnap) => {
      const s = docSnap.data();
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHTML(docSnap.id)}</strong></td>
        <td>${escapeHTML(s.nama)}</td>
        <td>${Number(s.juz || 0)} Juz</td>
        <td>${escapeHTML(s.surah)}</td>
        <td>${escapeHTML(s.predikat)}</td>
        <td><button type="button" class="btn-danger" data-hapus-santri="${escapeHTML(docSnap.id)}">Hapus</button></td>
      `;
      tr.querySelector("[data-hapus-santri]").addEventListener("click", async () => {
        if (confirm(`Hapus data santri ${docSnap.id}?`)) {
          await deleteDoc(doc(db, "santri", docSnap.id));
        }
      });
      tbody.appendChild(tr);
    });
  });

  unsubPendaftar = onSnapshot(query(collection(db, "pendaftar"), orderBy("waktu", "desc")), (snapshot) => {
    const tbody = document.getElementById("tabel-pendaftar");
    tbody.innerHTML = "";
    snapshot.forEach((docSnap) => {
      const p = docSnap.data();
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHTML(p.nama)}</td>
        <td>${escapeHTML(p.asal)}</td>
        <td>${escapeHTML(p.program)}</td>
        <td>${escapeHTML(p.wa)}</td>
        <td><button type="button" class="btn-danger" data-hapus-pendaftar="${escapeHTML(docSnap.id)}">Hapus</button></td>
      `;
      tr.querySelector("[data-hapus-pendaftar]").addEventListener("click", async () => {
        if (confirm("Hapus data pendaftar ini?")) {
          await deleteDoc(doc(db, "pendaftar", docSnap.id));
        }
      });
      tbody.appendChild(tr);
    });
  });

  unsubUndanganAdmin = onSnapshot(query(collection(db, "undangan"), orderBy("waktu", "desc")), (snapshot) => {
    const listEl = document.getElementById("admin-list-undangan");
    if (!listEl) return;
    listEl.innerHTML = "";

    if (snapshot.empty) {
      listEl.innerHTML = "<p>Belum ada undangan yang diterbitkan.</p>";
      return;
    }

    snapshot.forEach((docSnap) => {
      const u = docSnap.data();
      const item = document.createElement("div");
      item.className = "admin-berita-item";
      item.innerHTML = `
        <div class="admin-berita-head">
          <div>
            <strong>${escapeHTML(u.judul)}</strong> <small>(${escapeHTML(u.jenis)})</small>
            <p>Kepada: <strong>${escapeHTML(u.kepada)}</strong> &bull; ${escapeHTML(u.tanggal)} (${escapeHTML(u.waktuAcara)}) &bull; ${escapeHTML(u.tempat)}</p>
          </div>
          <button type="button" class="btn-danger" data-hapus-undangan="${escapeHTML(docSnap.id)}">Hapus</button>
        </div>
      `;
      item.querySelector("[data-hapus-undangan]").addEventListener("click", async () => {
        if (confirm(`Hapus undangan "${u.judul}"?`)) {
          await deleteDoc(doc(db, "undangan", docSnap.id));
        }
      });
      listEl.appendChild(item);
    });
  });

  unsubBeritaAdmin = onSnapshot(query(collection(db, "berita"), orderBy("waktu", "desc")), (snapshot) => {
    const listEl = document.getElementById("admin-list-berita");
    listEl.innerHTML = "";
    unsubKomentarAdmin.forEach((fn) => fn());
    unsubKomentarAdmin.clear();

    if (snapshot.empty) {
      listEl.innerHTML = "<p>Belum ada berita yang dipublikasikan.</p>";
      return;
    }

    snapshot.forEach((docSnap) => {
      const beritaId = docSnap.id;
      const b = docSnap.data();
      const imgs = ekstrakGambarBerita(b);

      const thumbsHtml = imgs.length
        ? `<div class="admin-preview-grid">${imgs.map((src, i) => `<img src="${escapeHTML(src)}" alt="${escapeHTML(b.judul)} - foto ${i + 1}" class="admin-thumb-kecil">`).join("")}</div>`
        : "";

      const item = document.createElement("div");
      item.className = "admin-berita-item";
      item.innerHTML = `
        <div class="admin-berita-head">
          <div>
            <strong>${escapeHTML(b.judul)}</strong>
            <p>${escapeHTML(b.isi)}</p>
            ${thumbsHtml}
          </div>
          <button type="button" class="btn-danger" data-hapus-berita="${escapeHTML(beritaId)}">Hapus Berita</button>
        </div>
        <div class="admin-komentar-box">
          <strong>Komentar pada Berita &amp; Gambar:</strong>
          <ul class="admin-komentar-list" id="admin-komentar-${escapeHTML(beritaId)}">
            <li>Memuat komentar...</li>
          </ul>
        </div>
      `;

      item.querySelector("[data-hapus-berita]").addEventListener("click", async () => {
        if (confirm(`Hapus berita "${b.judul}"?`)) {
          await deleteDoc(doc(db, "berita", beritaId));
        }
      });

      listEl.appendChild(item);

      const qKomen = query(collection(db, "berita", beritaId, "komentar"), orderBy("waktu", "desc"));
      const unsubK = onSnapshot(qKomen, (komenSnap) => {
        const ul = document.getElementById(`admin-komentar-${beritaId}`);
        if (!ul) return;
        ul.innerHTML = "";
        if (komenSnap.empty) {
          ul.innerHTML = "<li>Belum ada komentar.</li>";
          return;
        }
        komenSnap.forEach((kDoc) => {
          const k = kDoc.data();
          const li = document.createElement("li");
          li.className = "admin-komentar-row";
          li.innerHTML = `
            <span><strong>${escapeHTML(k.nama)}:</strong> ${escapeHTML(k.isi)}</span>
            <button type="button" class="btn-danger btn-sm-hapus" data-hapus-komen="${escapeHTML(kDoc.id)}">Hapus</button>
          `;
          li.querySelector("[data-hapus-komen]").addEventListener("click", async () => {
            if (confirm("Hapus komentar ini?")) {
              await deleteDoc(doc(db, "berita", beritaId, "komentar", kDoc.id));
            }
          });
          ul.appendChild(li);
        });
      });

      unsubKomentarAdmin.set(beritaId, unsubK);
    });
  });
}
