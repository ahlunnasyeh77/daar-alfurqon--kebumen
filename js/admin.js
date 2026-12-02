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

const loginContainer = document.getElementById("login-container");
const dashboardContainer = document.getElementById("dashboard-container");

function escapeHTML(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

let unsubSantri = null;
let unsubBerita = null;
let unsubPsb = null;

onAuthStateChanged(auth, (user) => {
  if (user) {
    loginContainer.classList.add("hidden");
    dashboardContainer.classList.remove("hidden");
    muatDataDashboard();
  } else {
    if (unsubSantri) unsubSantri();
    if (unsubBerita) unsubBerita();
    if (unsubPsb) unsubPsb();
    loginContainer.classList.remove("hidden");
    dashboardContainer.classList.add("hidden");
  }
});

document.getElementById("form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const pass = document.getElementById("login-password").value;
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    alert("Login gagal: periksa kembali email dan password admin.");
  }
});

document.getElementById("btn-logout").addEventListener("click", () => signOut(auth));

document.getElementById("form-santri").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nis = document.getElementById("santri-nis").value.trim().toUpperCase();
  await setDoc(doc(db, "santri", nis), {
    nama: document.getElementById("santri-nama").value.trim(),
    juz: Number(document.getElementById("santri-juz").value),
    surah: document.getElementById("santri-surah").value.trim(),
    predikat: document.getElementById("santri-predikat").value,
    diperbarui: serverTimestamp()
  });
  alert(`Data santri ${nis} tersimpan.`);
  e.target.reset();
});

document.getElementById("form-setoran-harian").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nis = document.getElementById("setoran-nis").value.trim().toUpperCase();
  const santriSnap = await getDoc(doc(db, "santri", nis));

  if (!santriSnap.exists()) {
    alert(`NIS ${nis} belum ada. Simpan data santri terlebih dahulu.`);
    return;
  }

  await addDoc(collection(db, "santri", nis, "riwayat_setoran"), {
    jenis: document.getElementById("setoran-jenis").value,
    materi: document.getElementById("setoran-materi").value.trim(),
    nilai: document.getElementById("setoran-nilai").value,
    catatan: document.getElementById("setoran-catatan").value.trim() || "-",
    tanggal: serverTimestamp()
  });

  alert(`Setoran harian ${santriSnap.data().nama} (${nis}) berhasil dicatat.`);
  e.target.reset();
});

document.getElementById("form-berita").addEventListener("submit", async (e) => {
  e.preventDefault();
  await addDoc(collection(db, "berita"), {
    judul: document.getElementById("berita-judul").value.trim(),
    isi: document.getElementById("berita-isi").value.trim(),
    waktu: serverTimestamp()
  });
  alert("Berita berhasil dipublikasikan.");
  e.target.reset();
});

async function hapusData(koleksi, id) {
  if (confirm("Yakin ingin menghapus data ini?")) {
    await deleteDoc(doc(db, koleksi, id));
  }
}

function muatDataDashboard() {
  if (unsubSantri) unsubSantri();
  if (unsubBerita) unsubBerita();
  if (unsubPsb) unsubPsb();

  unsubSantri = onSnapshot(collection(db, "santri"), (snap) => {
    const tbody = document.getElementById("tabel-santri");
    tbody.innerHTML = "";
    snap.forEach((docSnap) => {
      const s = docSnap.data();
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHTML(docSnap.id)}</strong></td>
        <td>${escapeHTML(s.nama)}</td>
        <td>${Number(s.juz || 0)} Juz</td>
        <td>${escapeHTML(s.surah)}</td>
        <td>${escapeHTML(s.predikat)}</td>
        <td><button type="button" class="btn btn-danger btn-hapus-santri">Hapus</button></td>
      `;
      tr.querySelector(".btn-hapus-santri").addEventListener("click", () => hapusData("santri", docSnap.id));
      tbody.appendChild(tr);
    });
  });

  unsubBerita = onSnapshot(query(collection(db, "berita"), orderBy("waktu", "desc")), (snap) => {
    const divBerita = document.getElementById("admin-list-berita");
    divBerita.innerHTML = "";
    snap.forEach((docSnap) => {
      const b = docSnap.data();
      const row = document.createElement("div");
      row.style.cssText = "display:flex; justify-content:space-between; align-items:center; padding:10px; border-bottom:1px solid #eee;";
      row.innerHTML = `
        <span><strong>${escapeHTML(b.judul)}</strong></span>
        <button type="button" class="btn btn-danger btn-hapus-berita">Hapus</button>
      `;
      row.querySelector(".btn-hapus-berita").addEventListener("click", () => hapusData("berita", docSnap.id));
      divBerita.appendChild(row);
    });
  });

  unsubPsb = onSnapshot(query(collection(db, "pendaftar"), orderBy("waktu", "desc")), (snap) => {
    const tbody = document.getElementById("tabel-psb");
    tbody.innerHTML = "";
    snap.forEach((docSnap) => {
      const p = docSnap.data();
      const waDigits = String(p.wa || "").replace(/\D/g, "").replace(/^0/, "62");
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${escapeHTML(p.nama)}</td>
        <td>${escapeHTML(p.asal)}</td>
        <td>${escapeHTML(p.program)}</td>
        <td><a href="https://wa.me/${encodeURIComponent(waDigits)}" target="_blank" rel="noopener">${escapeHTML(p.wa)}</a></td>
        <td><button type="button" class="btn btn-danger btn-hapus-psb">Hapus</button></td>
      `;
      tr.querySelector(".btn-hapus-psb").addEventListener("click", () => hapusData("pendaftar", docSnap.id));
      tbody.appendChild(tr);
    });
  });
}
