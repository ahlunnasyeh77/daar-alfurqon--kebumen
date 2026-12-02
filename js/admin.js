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

function escapeHTML(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function sanitizeImageUrl(url = "") {
  const trimmed = String(url).trim();
  if (!trimmed) return "";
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

// Tambah Berita + Link Gambar
document.getElementById("form-berita").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = document.getElementById("btn-submit-berita");
  const judul = document.getElementById("berita-judul").value.trim();
  const rawUrl = document.getElementById("berita-gambar-url").value.trim();
  const isi = document.getElementById("berita-isi").value.trim();
  const gambarUrl = sanitizeImageUrl(rawUrl);

  if (rawUrl && !gambarUrl) {
    alert("Link gambar tidak valid. Gunakan URL yang diawali https:// atau http://");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Mempublikasikan...";

  try {
    await addDoc(collection(db, "berita"), {
      judul,
      isi,
      gambarUrl,
      waktu: serverTimestamp()
    });
    alert("Berita berhasil dipublikasikan!");
    e.target.reset();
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
      const safeImg = sanitizeImageUrl(b.gambarUrl);

      const item = document.createElement("div");
      item.className = "admin-berita-item";
      item.innerHTML = `
        <div class="admin-berita-head">
          <div>
            <strong>${escapeHTML(b.judul)}</strong>
            <p>${escapeHTML(b.isi)}</p>
            ${safeImg ? `<img src="${escapeHTML(safeImg)}" alt="${escapeHTML(b.judul)}" class="admin-thumb-kecil">` : ""}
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
