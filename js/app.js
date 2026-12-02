// js/app.js
import { db } from "./firebase-config.js";
import {
  collection,
  addDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

function escapeHTML(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// 1. Berita & Pengumuman Realtime
const listBeritaEl = document.getElementById("list-berita");
const qBerita = query(collection(db, "berita"), orderBy("waktu", "desc"));

onSnapshot(qBerita, (snapshot) => {
  listBeritaEl.innerHTML = "";
  if (snapshot.empty) {
    listBeritaEl.innerHTML = "<p>Belum ada pengumuman terbaru.</p>";
    return;
  }
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <h3>${escapeHTML(data.judul)}</h3>
      <p>${escapeHTML(data.isi)}</p>
    `;
    listBeritaEl.appendChild(card);
  });
});

// 2. Cek Hafalan & Riwayat Setoran Harian Realtime
let unsubscribeHafalan = null;
let unsubscribeRiwayat = null;

document.getElementById("btn-cek-hafalan").addEventListener("click", () => {
  const nis = document.getElementById("input-nis").value.trim().toUpperCase();
  const hasilEl = document.getElementById("hasil-hafalan");

  if (!nis) {
    alert("Masukkan NIS santri terlebih dahulu.");
    return;
  }

  if (unsubscribeHafalan) unsubscribeHafalan();
  if (unsubscribeRiwayat) unsubscribeRiwayat();

  hasilEl.classList.remove("hidden");
  hasilEl.innerHTML = "<p>Mencari data santri...</p>";

  unsubscribeHafalan = onSnapshot(doc(db, "santri", nis), (docSnap) => {
    if (unsubscribeRiwayat) {
      unsubscribeRiwayat();
      unsubscribeRiwayat = null;
    }

    if (!docSnap.exists()) {
      hasilEl.innerHTML = `<p style="color:#dc2626;">Data santri dengan NIS <strong>${escapeHTML(nis)}</strong> tidak ditemukan.</p>`;
      return;
    }

    const s = docSnap.data();
    hasilEl.innerHTML = `
      <h3>${escapeHTML(s.nama)} (${escapeHTML(nis)})</h3>
      <p><strong>Total Hafalan:</strong> ${Number(s.juz || 0)} Juz | <strong>Capaian Terakhir:</strong> ${escapeHTML(s.surah)}</p>
      <p style="margin-bottom: 15px;"><strong>Predikat Keseluruhan:</strong> ${escapeHTML(s.predikat)}</p>
      <h4 style="color: var(--primary); margin-bottom: 10px;">Rekap Setoran Harian Terbaru</h4>
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Jenis</th>
              <th>Materi</th>
              <th>Nilai</th>
              <th>Catatan</th>
            </tr>
          </thead>
          <tbody id="tabel-riwayat-publik">
            <tr><td colspan="5">Memuat riwayat setoran...</td></tr>
          </tbody>
        </table>
      </div>
    `;

    const qRiwayat = query(
      collection(db, "santri", nis, "riwayat_setoran"),
      orderBy("tanggal", "desc"),
      limit(10)
    );

    unsubscribeRiwayat = onSnapshot(qRiwayat, (riwayatSnap) => {
      const tbody = document.getElementById("tabel-riwayat-publik");
      if (!tbody) return;

      if (riwayatSnap.empty) {
        tbody.innerHTML = `<tr><td colspan="5">Belum ada catatan setoran harian.</td></tr>`;
        return;
      }

      tbody.innerHTML = "";
      riwayatSnap.forEach((rDoc) => {
        const r = rDoc.data();
        const tgl = r.tanggal?.toDate
          ? r.tanggal.toDate().toLocaleDateString("id-ID", {
              day: "2-digit",
              month: "short",
              year: "numeric"
            })
          : "Baru saja";
        const warna = String(r.jenis || "").includes("Ziyadah") ? "#0f5132" : "#b45309";
        const tr = document.createElement("tr");
        tr.innerHTML = `
          <td>${escapeHTML(tgl)}</td>
          <td><span style="color:${warna}; font-weight:600;">${escapeHTML(r.jenis)}</span></td>
          <td>${escapeHTML(r.materi)}</td>
          <td>${escapeHTML(r.nilai)}</td>
          <td>${escapeHTML(r.catatan)}</td>
        `;
        tbody.appendChild(tr);
      });
    });
  });
});

// 3. Pendaftaran Santri Baru (PSB)
document.getElementById("form-psb").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button");
  btn.disabled = true;
  btn.textContent = "Mengirim data...";

  try {
    await addDoc(collection(db, "pendaftar"), {
      nama: document.getElementById("psb-nama").value.trim(),
      asal: document.getElementById("psb-asal").value.trim(),
      program: document.getElementById("psb-program").value,
      wa: document.getElementById("psb-wa").value.trim(),
      waktu: serverTimestamp()
    });
    alert("Alhamdulillah, pendaftaran berhasil dikirim! Pengurus akan menghubungi via WhatsApp.");
    e.target.reset();
  } catch (err) {
    alert("Terjadi kesalahan: " + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Kirim Formulir Pendaftaran";
  }
});
