import { supabase } from "../supabase-client.js";
import { evaluateRule, resolveRuleResults } from "./forward-chaining.js";

const $ = (id) => document.getElementById(id);
let currentUser = null;
let activeCriteria = [];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function requireAdmin() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = "login.html";
    return false;
  }

  const { data: profile, error } = await supabase
    .from("profiles").select("role").eq("id", user.id).single();

  if (error || profile?.role !== "admin") {
    await supabase.auth.signOut();
    window.location.href = "login.html";
    return false;
  }

  currentUser = user;
  return true;
}

async function loadFishSamples() {
  const { data, error } = await supabase
    .from("data_ikan")
    .select("id,kode_sampel,strain,kode_kolam")
    .order("created_at", { ascending: false });

  if (error) {
    $("fishSample").innerHTML = '<option value="">Gagal memuat data ikan</option>';
    $("formMessage").textContent = "Data ikan tidak dapat dimuat: " + error.message;
    return;
  }

  $("fishSample").innerHTML =
    '<option value="">Tidak menghubungkan ke sampel tersimpan</option>' +
    data.map(row => {
      const detail = [row.strain, row.kode_kolam].filter(Boolean).join(" | ");
      return `<option value="${escapeHtml(row.id)}">${escapeHtml(row.kode_sampel)}${detail ? " - " + escapeHtml(detail) : ""}</option>`;
    }).join("");
}

async function loadCriteria() {
  const { data, error } = await supabase
    .from("kriteria")
    .select("id,kode_kriteria,nama_kriteria,tipe_data,satuan,deskripsi,is_required")
    .eq("is_active", true)
    .in("tipe_data", ["numeric", "text"])
    .order("kode_kriteria");

  if (error) {
    $("criteriaFields").textContent = "Gagal memuat kriteria: " + error.message;
    return false;
  }

  activeCriteria = data;
  if (!data.length) {
    $("criteriaFields").innerHTML = '<p class="notice">Belum ada kriteria aktif. Aktifkan kriteria terlebih dahulu pada menu Kriteria.</p>';
    return false;
  }

  $("criteriaFields").innerHTML = `<div class="grid">${
    data.map(item => {
      const required = item.is_required ? "required" : "";
      const mark = item.is_required ? " *" : " (opsional)";
      const type = item.tipe_data === "numeric" ? "number" : "text";
      const step = item.tipe_data === "numeric" ? 'step="any"' : "";
      const placeholder = item.tipe_data === "numeric" ? "Masukkan angka" : "Masukkan teks";
      return `<div class="field">
        <label for="fact-${escapeHtml(item.id)}">${escapeHtml(item.nama_kriteria)}${mark}${item.satuan ? " (" + escapeHtml(item.satuan) + ")" : ""}</label>
        <input id="fact-${escapeHtml(item.id)}" data-criterion-id="${escapeHtml(item.id)}" data-type="${escapeHtml(item.tipe_data)}" type="${type}" ${step} ${required} placeholder="${placeholder}">
        ${item.deskripsi ? `<p class="hint">${escapeHtml(item.deskripsi)}</p>` : ""}
      </div>`;
    }).join("")
  }</div>`;
  return true;
}

function collectFacts() {
  const facts = new Map();
  const rows = [];

  for (const criterion of activeCriteria) {
    const input = document.getElementById(`fact-${criterion.id}`);
    const raw = input?.value?.trim() ?? "";

    if (!raw) {
      if (criterion.is_required) {
        throw new Error(`Kriteria "${criterion.nama_kriteria}" wajib diisi.`);
      }
      continue;
    }

    if (criterion.tipe_data === "numeric") {
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        throw new Error(`Nilai "${criterion.nama_kriteria}" harus berupa angka yang valid.`);
      }
      facts.set(criterion.id, { type: "numeric", value });
      rows.push({
        kriteria_id: criterion.id,
        nilai_numerik: value,
        nilai_teks: null,
        nilai_boolean: null
      });
    } else {
      facts.set(criterion.id, { type: "text", value: raw });
      rows.push({
        kriteria_id: criterion.id,
        nilai_numerik: null,
        nilai_teks: raw,
        nilai_boolean: null
      });
    }
  }

  return { facts, rows };
}

async function loadActiveRules() {
  const { data, error } = await supabase
    .from("aturan")
    .select(`
      id,kode_aturan,nama_aturan,prioritas,kategori_pakan_id,
      kategori_pakan(id,nama),
      detail_aturan(
        id,kriteria_id,operator,nilai_numerik,nilai_min,nilai_max,nilai_teks,
        kriteria(id,kode_kriteria,nama_kriteria,tipe_data)
      )
    `)
    .eq("is_active", true)
    .eq("status_validasi", "tervalidasi")
    .order("prioritas", { ascending: true });

  if (error) throw new Error("Gagal mengambil aturan: " + error.message);
  return data || [];
}

function showResult(resolution, evaluations, consultationId) {
  const panel = $("resultPanel");
  panel.classList.remove("hidden", "success", "warning", "error");

  const matchedList = resolution.matchedRules.map(rule =>
    `<li>${escapeHtml(rule.ruleCode)}: ${escapeHtml(rule.ruleName)} (prioritas ${rule.priority})</li>`
  ).join("");

  if (resolution.status === "berhasil") {
    panel.classList.add("success");
    panel.innerHTML = `
      <h3>Rekomendasi berhasil ditemukan</h3>
      <p><strong>Kategori pakan:</strong> ${escapeHtml(resolution.categoryName)}</p>
      <p><strong>Aturan utama:</strong> ${escapeHtml(resolution.primaryRule.ruleCode)} - ${escapeHtml(resolution.primaryRule.ruleName)}</p>
      <p><strong>Prioritas:</strong> ${resolution.primaryRule.priority}</p>
      <p>Jumlah aturan yang cocok: ${resolution.matchedRules.length}.</p>
      <p class="muted-small">ID konsultasi: ${escapeHtml(consultationId)}</p>
      ${matchedList ? `<details><summary>Lihat aturan lain yang cocok</summary><ul>${matchedList}</ul></details>` : ""}
      <p class="muted-small">Hasil ini mengikuti aturan yang aktif dan tervalidasi di database. Periksa kembali kesesuaian rekomendasi dengan sumber teknisnya.</p>`;
  } else if (resolution.status === "konflik") {
    panel.classList.add("warning");
    const categories = [...new Set(resolution.matchedRules.map(rule => rule.categoryName))];
    panel.innerHTML = `
      <h3>Terjadi konflik aturan</h3>
      <p>Beberapa aturan cocok, tetapi menghasilkan kategori pakan yang berbeda:</p>
      <ul>${categories.map(name => `<li>${escapeHtml(name)}</li>`).join("")}</ul>
      <p>Rekomendasi tidak ditetapkan. Admin perlu memeriksa prioritas dan kondisi aturan pada menu Data Aturan.</p>
      <p class="muted-small">ID konsultasi: ${escapeHtml(consultationId)}</p>`;
  } else {
    panel.classList.add("warning");
    panel.innerHTML = `
      <h3>Rekomendasi belum ditemukan</h3>
      <p>Tidak ada aturan aktif dan tervalidasi yang seluruh kondisinya cocok dengan fakta yang dimasukkan.</p>
      <p>Periksa kembali input, kriteria, dan aturan. Sistem tidak akan membuat rekomendasi di luar aturan yang tersedia.</p>
      <p class="muted-small">ID konsultasi: ${escapeHtml(consultationId)}</p>`;
  }
}

async function processRecommendation(event) {
  event.preventDefault();
  $("processButton").disabled = true;
  $("formMessage").textContent = "Memproses konsultasi...";
  $("resultPanel").classList.add("hidden");

  let consultationId = null;

  try {
    const { facts, rows: inputRows } = collectFacts();
    if (!inputRows.length) throw new Error("Masukkan setidaknya satu nilai kriteria.");

    const { data: consultation, error: consultationError } = await supabase
      .from("konsultasi")
      .insert({
        admin_id: currentUser.id,
        data_ikan_id: $("fishSample").value || null,
        status: "diproses",
        catatan: "Diproses menggunakan mesin Forward Chaining."
      })
      .select("id")
      .single();

    if (consultationError) throw new Error("Gagal membuat konsultasi: " + consultationError.message);
    consultationId = consultation.id;

    const factsToSave = inputRows.map(row => ({ ...row, konsultasi_id: consultationId }));
    const { error: inputError } = await supabase.from("input_konsultasi").insert(factsToSave);
    if (inputError) throw new Error("Gagal menyimpan fakta konsultasi: " + inputError.message);

    const rules = await loadActiveRules();
    const evaluations = rules.map(rule => evaluateRule(rule, facts));
    const resolution = resolveRuleResults(evaluations);

    if (evaluations.length) {
      const auditRows = evaluations.map(item => ({
        konsultasi_id: consultationId,
        aturan_id: item.ruleId,
        cocok: item.matched,
        urutan: item.priority,
        detail_pencocokan: {
          kode_aturan: item.ruleCode,
          nama_aturan: item.ruleName,
          kategori: item.categoryName,
          kondisi: item.evaluations
        }
      }));

      const { error: auditError } = await supabase.from("konsultasi_aturan").insert(auditRows);
      if (auditError) throw new Error("Gagal menyimpan catatan pencocokan aturan: " + auditError.message);
    }

    if (resolution.status === "berhasil") {
      const reasons = resolution.matchedRules
        .map(rule => `${rule.ruleCode} (${rule.ruleName})`)
        .join(", ");

      const { error: resultError } = await supabase.from("hasil_rekomendasi").insert({
        konsultasi_id: consultationId,
        aturan_utama_id: resolution.primaryRule.ruleId,
        kategori_pakan_id: resolution.categoryId,
        data_pakan_id: null,
        alasan: `Kategori ${resolution.categoryName} direkomendasikan karena aturan berikut cocok: ${reasons}.`
      });

      if (resultError) throw new Error("Gagal menyimpan hasil rekomendasi: " + resultError.message);
    }

    const statusNote = resolution.status === "berhasil"
      ? `Rekomendasi kategori ${resolution.categoryName} berhasil.`
      : resolution.status === "konflik"
        ? "Konflik: aturan yang cocok menghasilkan kategori berbeda."
        : "Tidak ditemukan aturan aktif dan tervalidasi yang cocok.";

    const { error: updateError } = await supabase
      .from("konsultasi")
      .update({ status: resolution.status, catatan: statusNote })
      .eq("id", consultationId);

    if (updateError) throw new Error("Hasil diproses, tetapi status konsultasi gagal diperbarui: " + updateError.message);

    $("formMessage").textContent = "Proses Forward Chaining selesai.";
    showResult(resolution, evaluations, consultationId);
    await loadHistory();
  } catch (error) {
    $("formMessage").textContent = error.message || "Terjadi kesalahan saat memproses rekomendasi.";
    if (consultationId) {
      await supabase.from("konsultasi").update({
        status: "diproses",
        catatan: "Proses belum selesai: " + (error.message || "Kesalahan tidak diketahui.")
      }).eq("id", consultationId);
    }
    console.error("Forward Chaining error:", error);
  } finally {
    $("processButton").disabled = false;
  }
}

async function loadHistory() {
  $("historyMessage").textContent = "Memuat riwayat...";
  const { data, error } = await supabase
    .from("konsultasi")
    .select("id,tanggal,status,catatan,hasil_rekomendasi(kategori_pakan(nama))")
    .order("tanggal", { ascending: false })
    .limit(10);

  if (error) {
    $("historyMessage").textContent = "Gagal memuat riwayat: " + error.message;
    return;
  }

  $("historyMessage").textContent = data.length ? `${data.length} konsultasi terakhir.` : "Belum ada riwayat rekomendasi.";
  $("historyBody").innerHTML = data.map(row => {
    const result = Array.isArray(row.hasil_rekomendasi) ? row.hasil_rekomendasi[0] : row.hasil_rekomendasi;
    const category = result?.kategori_pakan?.nama || "-";
    const date = new Date(row.tanggal).toLocaleString("id-ID");
    return `<tr>
      <td>${escapeHtml(date)}</td>
      <td>${escapeHtml(row.status)}</td>
      <td>${escapeHtml(category)}</td>
      <td>${escapeHtml(row.catatan || "-")}</td>
    </tr>`;
  }).join("");
}

$("recommendationForm").addEventListener("submit", processRecommendation);
$("resetButton").addEventListener("click", () => {
  $("formMessage").textContent = "";
  $("resultPanel").classList.add("hidden");
});

if (await requireAdmin()) {
  await Promise.all([loadFishSamples(), loadCriteria()]);
  await loadHistory();
}
