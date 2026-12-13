import { supabase } from "./supabase-client.js";

const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function normalizeRelation(value) {
  return Array.isArray(value) ? (value[0] || null) : (value || null);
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

function getInitials(name) {
  const parts = String(name || "Admin").trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map(part => part[0].toUpperCase()).join("") || "A";
}

function setMetric(id, count, error) {
  const element = $(id);
  if (!element) return;
  element.textContent = error ? "!" : String(count ?? 0);
  element.title = error ? "Data gagal dimuat. Periksa koneksi dan hak akses Supabase." : "";
}

async function requireAdmin() {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    window.location.href = "login.html";
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", authData.user.id)
    .single();

  if (profileError || profile?.role !== "admin") {
    await supabase.auth.signOut();
    window.location.href = "login.html";
    return null;
  }

  const name = profile.full_name?.trim() || "Admin";
  $("adminName").textContent = name;
  $("welcomeTitle").textContent = `Selamat datang, ${name}`;
  $("adminInitials").textContent = getInitials(name);
  $("connectionStatus").textContent = "Sesi admin terverifikasi";
  return authData.user;
}

async function countRows(table, filters = []) {
  let query = supabase.from(table).select("*", { count: "exact", head: true });
  for (const filter of filters) query = filter(query);
  const { count, error } = await query;
  return { count: count ?? 0, error };
}

async function loadMetrics() {
  const requests = [
    ["countIkan", "data_ikan", []],
    ["countPakan", "data_pakan", [query => query.eq("is_active", true)]],
    ["countKriteria", "kriteria", [query => query.eq("is_active", true)]],
    ["countAturan", "aturan", [query => query.eq("is_active", true).eq("status_validasi", "tervalidasi")]],
    ["countKonsultasi", "konsultasi", []]
  ];

  const results = await Promise.all(requests.map(([, table, filters]) => countRows(table, filters)));
  results.forEach((result, index) => setMetric(requests[index][0], result.count, result.error));

  const ruleResult = results[3];
  if (ruleResult.error) {
    $("rulesNotice").hidden = false;
    $("ruleReadinessIcon").textContent = "!";
    $("ruleReadinessText").textContent = "Status aturan gagal diperiksa.";
  } else if (ruleResult.count === 0) {
    $("rulesNotice").hidden = false;
    $("ruleReadinessIcon").textContent = "!";
    $("ruleReadinessText").textContent = "Belum ada aturan aktif dan tervalidasi.";
  } else {
    $("rulesNotice").hidden = true;
    $("ruleReadinessIcon").textContent = "✓";
    $("ruleReadinessText").textContent = `${ruleResult.count} aturan siap digunakan.`;
  }
}

async function loadConsultationStatus() {
  const statuses = ["berhasil", "tidak_ditemukan", "konflik", "diproses"];
  const ids = ["statusBerhasil", "statusTidakDitemukan", "statusKonflik", "statusDiproses"];
  const bars = ["barBerhasil", "barTidakDitemukan", "barKonflik", "barDiproses"];

  const results = await Promise.all(statuses.map(status =>
    countRows("konsultasi", [query => query.eq("status", status)])
  ));

  const values = results.map(result => result.error ? null : result.count);
  const total = values.every(value => value !== null) ? values.reduce((sum, value) => sum + value, 0) : null;
  $("statusTotal").textContent = total === null ? "!" : String(total);

  values.forEach((value, index) => {
    $(ids[index]).textContent = value === null ? "!" : String(value);
    const percentage = total && value !== null ? (value / total) * 100 : 0;
    $(bars[index]).style.width = `${percentage}%`;
  });
}

function statusText(status) {
  const labels = {
    berhasil: "Berhasil",
    tidak_ditemukan: "Tidak ditemukan",
    konflik: "Konflik",
    diproses: "Diproses"
  };
  return labels[status] || status || "-";
}

async function loadRecentConsultations() {
  const body = $("recentConsultations");
  const { data, error } = await supabase
    .from("konsultasi")
    .select(`
      id, tanggal, status,
      data_ikan(kode_sampel),
      hasil_rekomendasi(kategori_pakan(nama))
    `)
    .order("tanggal", { ascending: false })
    .limit(6);

  if (error) {
    body.innerHTML = '<tr><td colspan="4" class="table-placeholder">Riwayat konsultasi gagal dimuat.</td></tr>';
    console.error("Gagal memuat konsultasi terbaru:", error);
    return;
  }

  if (!data?.length) {
    body.innerHTML = '<tr><td colspan="4" class="table-placeholder">Belum ada riwayat konsultasi. Mulai dari menu Rekomendasi.</td></tr>';
    return;
  }

  body.innerHTML = data.map(row => {
    const fish = normalizeRelation(row.data_ikan);
    const result = normalizeRelation(row.hasil_rekomendasi);
    const category = normalizeRelation(result?.kategori_pakan);
    const statusClass = ["berhasil", "tidak_ditemukan", "konflik", "diproses"].includes(row.status) ? row.status : "diproses";
    return `<tr>
      <td>${escapeHtml(formatDate(row.tanggal))}</td>
      <td><span class="sample-code">${escapeHtml(fish?.kode_sampel || "-")}</span></td>
      <td><span class="status-pill status-${statusClass}">${escapeHtml(statusText(row.status))}</span></td>
      <td>${escapeHtml(category?.nama || "-")}</td>
    </tr>`;
  }).join("");
}

function setupNavigation() {
  const sidebar = $("sidebar");
  const toggle = $("sidebarToggle");
  const backdrop = $("sidebarBackdrop");

  const close = () => {
    sidebar.classList.remove("open");
    backdrop.classList.remove("show");
    backdrop.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
  };

  toggle.addEventListener("click", () => {
    const isOpen = sidebar.classList.toggle("open");
    backdrop.hidden = !isOpen;
    backdrop.classList.toggle("show", isOpen);
    toggle.setAttribute("aria-expanded", String(isOpen));
  });

  backdrop.addEventListener("click", close);
  sidebar.querySelectorAll("a").forEach(link => link.addEventListener("click", close));
  window.addEventListener("resize", () => {
    if (window.innerWidth > 680) close();
  });
}

$("logoutButton").addEventListener("click", async () => {
  $("logoutButton").disabled = true;
  const { error } = await supabase.auth.signOut();
  if (error) {
    $("dashboardMessage").textContent = "Gagal keluar. Silakan coba kembali.";
    $("logoutButton").disabled = false;
    return;
  }
  window.location.href = "login.html";
});

async function initDashboard() {
  const user = await requireAdmin();
  if (!user) return;

  const now = new Date();
  $("todayLabel").textContent = now.toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
  $("currentYear").textContent = String(now.getFullYear());
  setupNavigation();

  const results = await Promise.allSettled([
    loadMetrics(),
    loadConsultationStatus(),
    loadRecentConsultations()
  ]);

  const failed = results.filter(result => result.status === "rejected");
  if (failed.length) {
    $("dashboardMessage").textContent = "Sebagian informasi belum berhasil dimuat. Periksa koneksi internet dan konfigurasi Supabase.";
    failed.forEach(result => console.error("Dashboard request error:", result.reason));
  }
}

initDashboard().catch(error => {
  console.error("Dashboard initialization error:", error);
  $("dashboardMessage").textContent = "Dashboard gagal dimuat. Periksa koneksi dan konfigurasi Supabase.";
});
