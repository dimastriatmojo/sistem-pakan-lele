import { supabase } from "../supabase-client.js";

const $ = (id) => document.getElementById(id);
const form = $("criteriaForm");
const tableBody = $("criteriaTableBody");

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
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (error || profile?.role !== "admin") {
    await supabase.auth.signOut();
    window.location.href = "login.html";
    return false;
  }
  return true;
}

function resetForm() {
  form.reset();
  $("recordId").value = "";
  $("tipe").value = "numeric";
  $("wajib").value = "true";
  $("aktif").value = "true";
  $("formTitle").textContent = "Tambah Kriteria";
  $("saveButton").textContent = "Simpan Kriteria";
  $("cancelButton").hidden = true;
  $("formMessage").textContent = "";
}

async function loadCriteria() {
  $("tableMessage").textContent = "Memuat data...";
  const { data, error } = await supabase
    .from("kriteria")
    .select("id,kode_kriteria,nama_kriteria,tipe_data,satuan,is_required,is_active")
    .order("kode_kriteria");

  if (error) {
    $("tableMessage").textContent = "Gagal memuat kriteria: " + error.message;
    return;
  }

  $("tableMessage").textContent = data.length
    ? `${data.length} kriteria ditemukan.`
    : "Belum ada kriteria.";

  tableBody.innerHTML = data.map((row) => `
    <tr>
      <td>${escapeHtml(row.kode_kriteria)}</td>
      <td>${escapeHtml(row.nama_kriteria)}</td>
      <td>${escapeHtml(row.tipe_data)}</td>
      <td>${escapeHtml(row.satuan || "-")}</td>
      <td>${row.is_required ? "Wajib" : "Opsional"}</td>
      <td>${row.is_active ? "Aktif" : "Tidak aktif"}</td>
      <td><div class="actions">
        <button class="small" data-action="edit" data-id="${escapeHtml(row.id)}">Edit</button>
        <button class="small danger" data-action="delete" data-id="${escapeHtml(row.id)}">Hapus</button>
      </div></td>
    </tr>
  `).join("");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  $("saveButton").disabled = true;
  $("formMessage").textContent = "Menyimpan kriteria...";

  const id = $("recordId").value;
  const payload = {
    kode_kriteria: $("kode").value.trim(),
    nama_kriteria: $("nama").value.trim(),
    tipe_data: $("tipe").value,
    satuan: $("satuan").value.trim() || null,
    deskripsi: $("deskripsi").value.trim() || null,
    is_required: $("wajib").value === "true",
    is_active: $("aktif").value === "true"
  };

  const result = id
    ? await supabase.from("kriteria").update(payload).eq("id", id)
    : await supabase.from("kriteria").insert(payload);

  $("saveButton").disabled = false;

  if (result.error) {
    $("formMessage").textContent = "Gagal menyimpan: " + result.error.message;
    return;
  }

  resetForm();
  $("formMessage").textContent = "Kriteria berhasil disimpan.";
  await loadCriteria();
});

tableBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const { action, id } = button.dataset;

  if (action === "edit") {
    const { data, error } = await supabase.from("kriteria").select("*").eq("id", id).single();
    if (error) {
      $("formMessage").textContent = "Gagal mengambil kriteria: " + error.message;
      return;
    }

    $("recordId").value = data.id;
    $("kode").value = data.kode_kriteria || "";
    $("nama").value = data.nama_kriteria || "";
    $("tipe").value = data.tipe_data;
    $("satuan").value = data.satuan || "";
    $("deskripsi").value = data.deskripsi || "";
    $("wajib").value = String(data.is_required);
    $("aktif").value = String(data.is_active);
    $("formTitle").textContent = "Edit Kriteria";
    $("saveButton").textContent = "Simpan Perubahan";
    $("cancelButton").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (action === "delete") {
    if (!confirm("Hapus kriteria ini? Penghapusan dapat ditolak jika kriteria sudah dipakai dalam aturan atau riwayat konsultasi.")) return;
    const { error } = await supabase.from("kriteria").delete().eq("id", id);
    if (error) {
      $("tableMessage").textContent = "Gagal menghapus: " + error.message;
      return;
    }
    await loadCriteria();
  }
});

$("cancelButton").addEventListener("click", resetForm);

if (await requireAdmin()) {
  await loadCriteria();
}
