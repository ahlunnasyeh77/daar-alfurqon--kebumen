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

// 1. Login & Logout Admin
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

// 2. Tambah Berita + Link Gambar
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

// 3. Input & Update Data Santri + Setoran Harian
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

    alert(`Data ${nama} (${nis}) dan setoran berhasil disimpan secara realtime!`);
    e.target.reset();
  } catch (err) {
    alert("Gagal menyimpan: " + err.message);
  }
});

// 4. Muat Data Realtime (Santri, Pendaftar PSB, Berita & Komentar)
let unsubSantri = null;
let unsubPendaftar = null;
let unsubBeritaAdmin = null;
const unsubKomentarAdmin = new Map();

function muatDataAdmin() {
  if (unsubSantri) unsubSantri();
  if (unsubPendaftar) unsubPendaftar();
  if (unsubBeritaAdmin) unsubBeritaAdmin();
  unsubKomentarAdmin.forEach((fn) => fn());
  unsubKomentarAdmin.clear();

  // Tabel Santri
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

  // Tabel Pendaftar PSB
  const qPendaftar = query(collection(db, "pendaftar"), orderBy("waktu", "desc"));
  unsubPendaftar = onSnapshot(qPendaftar, (snapshot) => {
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

  // Daftar Berita & Komentar di Admin
  const qBerita = query(collection(db, "berita"), orderBy("waktu", "desc"));
  unsubBeritaAdmin = onSnapshot(qBerita, (snapshot) => {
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
