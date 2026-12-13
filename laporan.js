import { supabase } from "../supabase-client.js";

const $ = (id) => document.getElementById(id);
let currentUser = null;
let reportRows = [];
let filteredRows = [];
let reportById = new Map();

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function normalizeOne(value) {
  if (Array.isArray(value)) return value[0] || null;
  return value || null;
}

function localDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("id-ID", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

function displayFact(row) {
  if (row.nilai_numerik !== null && row.nilai_numerik !== undefined) {
    return `${row.nilai_numerik}${row.kriteria?.satuan ? " " + row.kriteria.satuan : ""}`;
  }
  if (row.nilai_teks !== null && row.nilai_teks !== undefined) return row.nilai_teks;
  if (row.nilai_boolean !== null && row.nilai_boolean !== undefined) return row.nilai_boolean ? "Ya" : "Tidak";
  return "-";
}

function statusLabel(status) {
  const labels = {
    berhasil: "Berhasil",
    tidak_ditemukan: "Tidak ditemukan",
    konflik: "Konflik",
    diproses: "Diproses"
  };
  return labels[status] || status || "-";
}

function statusBadge(status) {
  return `<span class="status ${escapeHtml(status)}">${escapeHtml(statusLabel(status))}</span>`;
}

async function requireAdmin() {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = "login.html";
    return false;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || profile?.role !== "admin") {
    await supabase.auth.signOut();
    window.location.href = "login.html";
    return false;
  }

  currentUser = user;
  return true;
}

function makeDateRange() {
  const from = $("dateFrom").value;
  const to = $("dateTo").value;

  if (from && to && from > to) {
    throw new Error("Tanggal awal tidak boleh melebihi tanggal akhir.");
  }

  return {
    from: from ? new Date(`${from}T00:00:00`).toISOString() : null,
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : null
  };
}

async function fetchReportData() {
  $("tableMessage").textContent = "Mengambil data konsultasi...";
  $("pageMessage").textContent = "";

  let query = supabase
    .from("konsultasi")
    .select("id,admin_id,data_ikan_id,tanggal,status,catatan")
    .order("tanggal", { ascending: false })
    .limit(500);

  const range = makeDateRange();
  if (range.from) query = query.gte("tanggal", range.from);
  if (range.to) query = query.lte("tanggal", range.to);
  if ($("statusFilter").value) query = query.eq("status", $("statusFilter").value);

  const { data: consultations, error } = await query;
  if (error) throw new Error("Gagal mengambil konsultasi: " + error.message);

  if (!consultations?.length) {
    reportRows = [];
    reportById = new Map();
    applySearchAndRender();
    return;
  }

  const ids = consultations.map(row => row.id);
  const adminIds = [...new Set(consultations.map(row => row.admin_id).filter(Boolean))];
  const fishIds = [...new Set(consultations.map(row => row.data_ikan_id).filter(Boolean))];

  const [inputsResult, rulesResult, outcomesResult, profilesResult, fishResult] = await Promise.all([
    supabase.from("input_konsultasi")
      .select("id,konsultasi_id,kriteria_id,nilai_numerik,nilai_teks,nilai_boolean,kriteria(kode_kriteria,nama_kriteria,satuan)")
      .in("konsultasi_id", ids),
    supabase.from("konsultasi_aturan")
      .select("id,konsultasi_id,aturan_id,cocok,urutan,detail_pencocokan")
      .in("konsultasi_id", ids),
    supabase.from("hasil_rekomendasi")
      .select("id,konsultasi_id,aturan_utama_id,kategori_pakan_id,data_pakan_id,alasan,tanggal_hasil,kategori_pakan(nama),data_pakan(nama_pakan,merek)")
      .in("konsultasi_id", ids),
    adminIds.length
      ? supabase.from("profiles").select("id,full_name").in("id", adminIds)
      : Promise.resolve({ data: [], error: null }),
    fishIds.length
      ? supabase.from("data_ikan").select("id,kode_sampel,strain,kode_kolam").in("id", fishIds)
      : Promise.resolve({ data: [], error: null })
  ]);

  const errors = [
    inputsResult.error, rulesResult.error, outcomesResult.error,
    profilesResult.error, fishResult.error
  ].filter(Boolean);

  if (errors.length) {
    throw new Error("Gagal mengambil rincian laporan: " + errors[0].message);
  }

  const groupBy = (rows, key) => {
    const map = new Map();
    for (const row of rows || []) {
      if (!map.has(row[key])) map.set(row[key], []);
      map.get(row[key]).push(row);
    }
    return map;
  };

  const inputsByConsultation = groupBy(inputsResult.data, "konsultasi_id");
  const rulesByConsultation = groupBy(rulesResult.data, "konsultasi_id");
  const outcomesByConsultation = new Map((outcomesResult.data || []).map(row => [row.konsultasi_id, row]));
  const profilesById = new Map((profilesResult.data || []).map(row => [row.id, row]));
  const fishById = new Map((fishResult.data || []).map(row => [row.id, row]));

  reportRows = consultations.map(row => ({
    ...row,
    admin: profilesById.get(row.admin_id) || null,
    fish: fishById.get(row.data_ikan_id) || null,
    inputs: inputsByConsultation.get(row.id) || [],
    ruleChecks: rulesByConsultation.get(row.id) || [],
    outcome: outcomesByConsultation.get(row.id) || null
  }));

  reportById = new Map(reportRows.map(row => [row.id, row]));
  applySearchAndRender();
}

function applySearchAndRender() {
  const term = $("searchInput").value.trim().toLocaleLowerCase("id-ID");

  filteredRows = reportRows.filter(row => {
    if (!term) return true;
    const result = normalizeOne(row.outcome);
    const category = result?.kategori_pakan?.nama || "";
    const sample = row.fish?.kode_sampel || "";
    const haystack = [
      sample, row.catatan, row.status, category,
      row.admin?.full_name, row.id
    ].join(" ").toLocaleLowerCase("id-ID");
    return haystack.includes(term);
  });

  renderSummary(filteredRows);
  renderTable(filteredRows);
}

function renderSummary(rows) {
  $("totalCount").textContent = rows.length;
  $("successCount").textContent = rows.filter(row => row.status === "berhasil").length;
  $("notFoundCount").textContent = rows.filter(row => row.status === "tidak_ditemukan").length;
  $("conflictCount").textContent = rows.filter(row => row.status === "konflik").length;
}

function renderTable(rows) {
  $("tableMessage").textContent = rows.length
    ? `${rows.length} konsultasi ditampilkan.`
    : "Tidak ada konsultasi yang sesuai dengan filter.";

  if (!rows.length) {
    $("reportTableBody").innerHTML = '<tr><td colspan="6" class="empty">Belum ada data laporan untuk filter ini.</td></tr>';
    return;
  }

  $("reportTableBody").innerHTML = rows.map(row => {
    const result = normalizeOne(row.outcome);
    const category = result?.kategori_pakan?.nama || "-";
    return `<tr>
      <td>${escapeHtml(formatDate(row.tanggal))}</td>
      <td>${escapeHtml(row.fish?.kode_sampel || "-")}</td>
      <td>${statusBadge(row.status)}</td>
      <td>${escapeHtml(category)}</td>
      <td>${escapeHtml(row.admin?.full_name || "Admin")}</td>
      <td class="no-print"><button type="button" class="small" data-view-id="${escapeHtml(row.id)}">Lihat Detail</button></td>
    </tr>`;
  }).join("");
}

function renderDetail(row) {
  const result = normalizeOne(row.outcome);
  const category = result?.kategori_pakan?.nama || "-";
  const product = result?.data_pakan
    ? `${result.data_pakan.nama_pakan}${result.data_pakan.merek ? " (" + result.data_pakan.merek + ")" : ""}`
    : "Tidak ditentukan";
  const fishLabel = row.fish
    ? `${row.fish.kode_sampel}${row.fish.strain ? " | " + row.fish.strain : ""}${row.fish.kode_kolam ? " | " + row.fish.kode_kolam : ""}`
    : "Tidak dihubungkan dengan sampel tersimpan";

  const factsHtml = row.inputs.length
    ? `<ul class="detail-list">${row.inputs.map(item => `<li><strong>${escapeHtml(item.kriteria?.nama_kriteria || "Kriteria")}:</strong> ${escapeHtml(displayFact(item))}</li>`).join("")}</ul>`
    : "<p>Tidak ada fakta input yang tersimpan.</p>";

  const checksHtml = row.ruleChecks.length
    ? `<div class="table-wrap"><table><thead><tr><th>Kode aturan</th><th>Nama aturan</th><th>Hasil</th><th>Rincian kondisi</th></tr></thead><tbody>${
        row.ruleChecks.map(check => {
          const detail = check.detail_pencocokan || {};
          const conditions = Array.isArray(detail.kondisi) ? detail.kondisi : [];
          const conditionsHtml = conditions.length
            ? `<ul class="detail-list">${conditions.map(condition => `<li>${escapeHtml(condition.nama_kriteria || condition.kode_kriteria || "Kondisi")}: ${escapeHtml(condition.actual ?? "-")} ${condition.operator || ""} ${escapeHtml(typeof condition.expected === "object" ? JSON.stringify(condition.expected) : condition.expected ?? "-")} (${condition.matched ? "cocok" : "tidak cocok"})</li>`).join("")}</ul>`
            : "<span class=\"muted-small\">Rincian kondisi tidak tersedia.</span>";
          return `<tr>
            <td>${escapeHtml(detail.kode_aturan || check.aturan_id)}</td>
            <td>${escapeHtml(detail.nama_aturan || "-")}</td>
            <td>${check.cocok ? '<span class="status berhasil">Cocok</span>' : '<span class="status tidak_ditemukan">Tidak cocok</span>'}</td>
            <td>${conditionsHtml}</td>
          </tr>`;
        }).join("")
      }</tbody></table></div>`
    : "<p>Tidak ada catatan pencocokan aturan.</p>";

  $("detailSubtitle").textContent = `ID konsultasi: ${row.id}`;
  $("detailContent").innerHTML = `
    <div class="detail-grid">
      <div class="detail-box">
        <h3>Informasi Konsultasi</h3>
        <p><strong>Tanggal:</strong> ${escapeHtml(formatDate(row.tanggal))}</p>
        <p><strong>Status:</strong> ${statusBadge(row.status)}</p>
        <p><strong>Admin:</strong> ${escapeHtml(row.admin?.full_name || "Admin")}</p>
        <p><strong>Data ikan:</strong> ${escapeHtml(fishLabel)}</p>
        <p><strong>Catatan:</strong> ${escapeHtml(row.catatan || "-")}</p>
      </div>
      <div class="detail-box">
        <h3>Hasil Rekomendasi</h3>
        <p><strong>Kategori:</strong> ${escapeHtml(category)}</p>
        <p><strong>Produk pakan:</strong> ${escapeHtml(product)}</p>
        <p><strong>Alasan:</strong> ${escapeHtml(result?.alasan || "Tidak ada hasil rekomendasi final.")}</p>
        <p><strong>Tanggal hasil:</strong> ${escapeHtml(formatDate(result?.tanggal_hasil))}</p>
      </div>
      <div class="detail-box">
        <h3>Fakta / Input Kondisi Ikan</h3>
        ${factsHtml}
      </div>
      <div class="detail-box">
        <h3>Ringkasan Pencocokan</h3>
        <p>Jumlah aturan yang diperiksa: <strong>${row.ruleChecks.length}</strong></p>
        <p>Jumlah aturan yang cocok: <strong>${row.ruleChecks.filter(item => item.cocok).length}</strong></p>
        <p class="muted-small">Rincian kondisi mengikuti catatan pencocokan yang disimpan saat konsultasi diproses.</p>
      </div>
    </div>
    <div style="margin-top:18px">
      <h3>Jejak Pencocokan Aturan</h3>
      ${checksHtml}
    </div>`;
  $("detailPanel").classList.remove("hidden");
  $("detailPanel").scrollIntoView({ behavior: "smooth", block: "start" });
}


function exportCsv() {
  const headers = [
    "Tanggal",
    "ID Konsultasi",
    "Kode Sampel",
    "Status",
    "Kategori Rekomendasi",
    "Admin",
    "Catatan"
  ];

  const rows = filteredRows.map(row => {
    const result = Array.isArray(row.outcome)
      ? row.outcome[0]
      : row.outcome;

    return [
      formatDate(row.tanggal),
      row.id,
      row.fish?.kode_sampel || "",
      statusLabel(row.status),
      result?.kategori_pakan?.nama || "",
      row.admin?.full_name || "Admin",
      row.catatan || ""
    ];
  });

  const delimiter = ";";

  const quote = value =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;

  const csv =
    "\uFEFFsep=;\r\n" +
    [headers, ...rows]
      .map(row => row.map(quote).join(delimiter))
      .join("\r\n");

  const blob = new Blob(
    [csv],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `laporan-pakan-lele-${new Date()
    .toISOString()
    .slice(0, 10)}.csv`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}


$("filterForm").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await fetchReportData();
    $("detailPanel").classList.add("hidden");
  } catch (error) {
    $("tableMessage").textContent = error.message;
  }
});

$("clearFilterButton").addEventListener("click", async () => {
  $("dateFrom").value = "";
  $("dateTo").value = "";
  $("statusFilter").value = "";
  $("searchInput").value = "";
  $("detailPanel").classList.add("hidden");
  try {
    await fetchReportData();
  } catch (error) {
    $("tableMessage").textContent = error.message;
  }
});

$("searchInput").addEventListener("input", applySearchAndRender);

$("reportTableBody").addEventListener("click", event => {
  const button = event.target.closest("button[data-view-id]");
  if (!button) return;
  const row = reportById.get(button.dataset.viewId);
  if (row) renderDetail(row);
});

$("closeDetailButton").addEventListener("click", () => $("detailPanel").classList.add("hidden"));
$("printButton").addEventListener("click", () => window.print());
$("printDetailButton").addEventListener("click", () => window.print());
$("exportCsvButton").addEventListener("click", exportCsv);

if (await requireAdmin()) {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  $("dateFrom").value = localDateInput(firstDay);
  $("dateTo").value = localDateInput(now);

  try {
    await fetchReportData();
  } catch (error) {
    $("tableMessage").textContent = error.message;
    console.error("Report module error:", error);
  }
}
