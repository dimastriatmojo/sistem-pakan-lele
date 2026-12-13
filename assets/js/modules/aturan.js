import { supabase } from "../supabase-client.js";

const $ = (id) => document.getElementById(id);
let currentRuleId = null;
let criteriaCache = [];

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
  return true;
}

async function loadCategories(selected = "") {
  const { data, error } = await supabase.from("kategori_pakan").select("id,nama").order("nama");
  if (error) {
    $("kategoriAturan").innerHTML = '<option value="">Gagal memuat kategori</option>';
    $("ruleMessage").textContent = error.message;
    return;
  }
  $("kategoriAturan").innerHTML = '<option value="">Pilih kategori</option>' +
    data.map(x => `<option value="${escapeHtml(x.id)}">${escapeHtml(x.nama)}</option>`).join("");
  if (selected) $("kategoriAturan").value = selected;
}

async function loadCriteriaOptions(selected = "") {
  const { data, error } = await supabase
    .from("kriteria")
    .select("id,kode_kriteria,nama_kriteria,tipe_data,satuan,is_active")
    .eq("is_active", true)
    .in("tipe_data", ["numeric", "text"])
    .order("kode_kriteria");

  if (error) {
    $("conditionCriteria").innerHTML = '<option value="">Gagal memuat kriteria</option>';
    $("conditionMessage").textContent = error.message;
    return;
  }

  criteriaCache = data;
  $("conditionCriteria").innerHTML = '<option value="">Pilih kriteria</option>' +
    data.map(x => `<option value="${escapeHtml(x.id)}">${escapeHtml(x.kode_kriteria)} - ${escapeHtml(x.nama_kriteria)}${x.satuan ? ` (${escapeHtml(x.satuan)})` : ""}</option>`).join("");
  if (selected) $("conditionCriteria").value = selected;
  updateOperatorOptions();
}

function updateOperatorOptions() {
  const criterion = criteriaCache.find(x => x.id === $("conditionCriteria").value);
  if (!criterion) {
    $("conditionOperator").innerHTML = '<option value="">Pilih kriteria dahulu</option>';
    setValueMode("none");
    return;
  }

  if (criterion.tipe_data === "numeric") {
    $("conditionOperator").innerHTML = `
      <option value="=">Sama dengan (=)</option>
      <option value="!=">Tidak sama dengan (!=)</option>
      <option value=">">Lebih dari (&gt;)</option>
      <option value=">=">Lebih dari atau sama dengan (&gt;=)</option>
      <option value="<">Kurang dari (&lt;)</option>
      <option value="<=">Kurang dari atau sama dengan (&lt;=)</option>
      <option value="BETWEEN">Di antara (BETWEEN)</option>`;
    setValueMode("numeric");
  } else {
    $("conditionOperator").innerHTML = `
      <option value="TEXT_EQ">Sama dengan teks</option>
      <option value="TEXT_NEQ">Tidak sama dengan teks</option>`;
    setValueMode("text");
  }
}

function setValueMode(mode) {
  $("numericValueWrap").classList.toggle("hidden", mode !== "numeric");
  $("rangeMinWrap").classList.add("hidden");
  $("rangeMaxWrap").classList.add("hidden");
  $("textValueWrap").classList.toggle("hidden", mode !== "text");
  $("numericValue").required = mode === "numeric";
  $("rangeMin").required = false;
  $("rangeMax").required = false;
  $("textValue").required = mode === "text";
}

function updateOperatorValueMode() {
  const criterion = criteriaCache.find(x => x.id === $("conditionCriteria").value);
  if (!criterion) return;
  if (criterion.tipe_data === "text") {
    setValueMode("text");
    return;
  }
  const between = $("conditionOperator").value === "BETWEEN";
  $("numericValueWrap").classList.toggle("hidden", between);
  $("numericValue").required = !between;
  $("rangeMinWrap").classList.toggle("hidden", !between);
  $("rangeMaxWrap").classList.toggle("hidden", !between);
  $("rangeMin").required = between;
  $("rangeMax").required = between;
  $("textValueWrap").classList.add("hidden");
  $("textValue").required = false;
}

function resetRuleForm() {
  $("ruleForm").reset();
  $("ruleId").value = "";
  $("prioritas").value = "1";
  $("validasi").value = "belum_divalidasi";
  $("ruleFormTitle").textContent = "Tambah Aturan";
  $("saveRuleButton").textContent = "Simpan Aturan";
  $("cancelRuleButton").hidden = true;
  $("ruleMessage").textContent = "";
}

function resetConditionForm() {
  $("conditionForm").reset();
  $("conditionId").value = "";
  $("saveConditionButton").textContent = "Tambah Kondisi";
  $("cancelConditionButton").hidden = true;
  $("conditionMessage").textContent = "";
  updateOperatorOptions();
}

function formatCondition(detail) {
  const criterion = detail.kriteria?.nama_kriteria || "Kriteria";
  let value = "";
  if (detail.operator === "BETWEEN") value = `${detail.nilai_min} sampai ${detail.nilai_max}`;
  else if (detail.operator === "TEXT_EQ" || detail.operator === "TEXT_NEQ") value = detail.nilai_teks;
  else value = detail.nilai_numerik;
  return `${criterion} ${detail.operator} ${value}`;
}

async function loadRules() {
  $("rulesTableMessage").textContent = "Memuat aturan...";
  const { data, error } = await supabase
    .from("aturan")
    .select("id,kode_aturan,nama_aturan,prioritas,sumber_referensi,status_validasi,is_active,kategori_pakan(nama),detail_aturan(id)")
    .order("prioritas", { ascending: true })
    .order("kode_aturan");

  if (error) {
    $("rulesTableMessage").textContent = "Gagal memuat aturan: " + error.message;
    return;
  }

  $("rulesTableMessage").textContent = data.length ? `${data.length} aturan ditemukan.` : "Belum ada aturan.";
  $("rulesTableBody").innerHTML = data.map(rule => {
    const conditionCount = rule.detail_aturan?.length || 0;
    return `<tr>
      <td>${escapeHtml(rule.kode_aturan)}</td>
      <td>${escapeHtml(rule.nama_aturan)}</td>
      <td>${escapeHtml(rule.kategori_pakan?.nama || "-")}</td>
      <td>${conditionCount} kondisi</td>
      <td>${rule.status_validasi === "tervalidasi" ? "Tervalidasi" : "Belum divalidasi"}</td>
      <td>${rule.is_active ? "Aktif" : "Nonaktif"}</td>
      <td><div class="actions">
        <button class="small" data-action="conditions" data-id="${escapeHtml(rule.id)}">Kondisi</button>
        <button class="small" data-action="edit" data-id="${escapeHtml(rule.id)}">Edit</button>
        <button class="small secondary" data-action="toggle" data-id="${escapeHtml(rule.id)}" data-active="${rule.is_active}" data-valid="${rule.status_validasi}" data-source="${rule.sumber_referensi ? "yes" : "no"}" data-count="${conditionCount}">${rule.is_active ? "Nonaktifkan" : "Aktifkan"}</button>
        <button class="small danger" data-action="delete" data-id="${escapeHtml(rule.id)}">Hapus</button>
      </div></td>
    </tr>`;
  }).join("");
}

async function loadConditions() {
  if (!currentRuleId) return;
  const { data, error } = await supabase
    .from("detail_aturan")
    .select("id,operator,nilai_numerik,nilai_min,nilai_max,nilai_teks,kriteria(nama_kriteria,kode_kriteria)")
    .eq("aturan_id", currentRuleId)
    .order("created_at");

  if (error) {
    $("conditionMessage").textContent = "Gagal memuat kondisi: " + error.message;
    return;
  }

  $("conditionsTableBody").innerHTML = data.map(detail => `
    <tr>
      <td>${escapeHtml(detail.kriteria?.kode_kriteria || "")} - ${escapeHtml(detail.kriteria?.nama_kriteria || "")}</td>
      <td>${escapeHtml(detail.operator)}</td>
      <td>${escapeHtml(detail.operator === "BETWEEN" ? `${detail.nilai_min} sampai ${detail.nilai_max}` : (detail.operator.startsWith("TEXT_") ? detail.nilai_teks : detail.nilai_numerik))}</td>
      <td><div class="actions">
        <button class="small" data-action="edit-condition" data-id="${escapeHtml(detail.id)}">Edit</button>
        <button class="small danger" data-action="delete-condition" data-id="${escapeHtml(detail.id)}">Hapus</button>
      </div></td>
    </tr>
  `).join("");
  if (!data.length) $("conditionsTableBody").innerHTML = '<tr><td colspan="4">Belum ada kondisi untuk aturan ini.</td></tr>';
  await loadRules();
}

$("conditionCriteria").addEventListener("change", updateOperatorOptions);
$("conditionOperator").addEventListener("change", updateOperatorValueMode);

$("ruleForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("saveRuleButton").disabled = true;
  $("ruleMessage").textContent = "Menyimpan aturan...";
  const id = $("ruleId").value;
  const status = $("validasi").value;
  const source = $("sumberAturan").value.trim();

  if (status === "tervalidasi" && !source) {
    $("saveRuleButton").disabled = false;
    $("ruleMessage").textContent = "Cantumkan sumber referensi sebelum menandai aturan tervalidasi.";
    return;
  }

  const payload = {
    kode_aturan: $("kodeAturan").value.trim(),
    nama_aturan: $("namaAturan").value.trim(),
    kategori_pakan_id: $("kategoriAturan").value,
    prioritas: Number($("prioritas").value),
    deskripsi: $("deskripsiAturan").value.trim() || null,
    sumber_referensi: source,
    status_validasi: status
  };

  let result;
  if (id) {
    if (status !== "tervalidasi") payload.is_active = false;
    result = await supabase.from("aturan").update(payload).eq("id", id);
  } else {
    result = await supabase.from("aturan").insert({ ...payload, is_active: false });
  }
  $("saveRuleButton").disabled = false;

  if (result.error) {
    $("ruleMessage").textContent = "Gagal menyimpan aturan: " + result.error.message;
    return;
  }

  resetRuleForm();
  $("ruleMessage").textContent = "Aturan berhasil disimpan dalam keadaan nonaktif.";
  await loadRules();
});

$("rulesTableBody").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;

  if (action === "edit") {
    const { data, error } = await supabase.from("aturan").select("*").eq("id", id).single();
    if (error) {
      $("ruleMessage").textContent = error.message;
      return;
    }
    $("ruleId").value = data.id;
    $("kodeAturan").value = data.kode_aturan;
    $("namaAturan").value = data.nama_aturan;
    $("deskripsiAturan").value = data.deskripsi || "";
    $("sumberAturan").value = data.sumber_referensi || "";
    $("prioritas").value = data.prioritas;
    $("validasi").value = data.status_validasi;
    await loadCategories(data.kategori_pakan_id);
    $("ruleFormTitle").textContent = "Edit Aturan";
    $("saveRuleButton").textContent = "Simpan Perubahan";
    $("cancelRuleButton").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (action === "conditions") {
    currentRuleId = id;
    const { data: rule, error } = await supabase.from("aturan").select("kode_aturan,nama_aturan").eq("id", id).single();
    if (error) {
      $("ruleMessage").textContent = error.message;
      return;
    }
    $("conditionPanel").classList.remove("hidden");
    $("conditionTitle").textContent = `Kondisi: ${rule.kode_aturan} - ${rule.nama_aturan}`;
    resetConditionForm();
    await loadCriteriaOptions();
    await loadConditions();
    $("conditionPanel").scrollIntoView({ behavior: "smooth" });
  }

  if (action === "toggle") {
    const currentlyActive = button.dataset.active === "true";
    if (!currentlyActive) {
      if (button.dataset.valid !== "tervalidasi" || button.dataset.source !== "yes" || Number(button.dataset.count) < 1) {
        alert("Aturan belum dapat diaktifkan. Pastikan status tervalidasi, sumber referensi terisi, dan minimal satu kondisi sudah dibuat.");
        return;
      }
      if (!confirm("Aktifkan aturan ini? Pastikan sumber referensi dan kondisi sudah diperiksa.")) return;
    } else if (!confirm("Nonaktifkan aturan ini?")) {
      return;
    }

    const { error } = await supabase.from("aturan").update({ is_active: !currentlyActive }).eq("id", id);
    if (error) {
      $("rulesTableMessage").textContent = "Gagal mengubah status: " + error.message;
      return;
    }
    await loadRules();
  }

  if (action === "delete") {
    if (!confirm("Hapus aturan ini beserta seluruh kondisi yang terkait?")) return;
    const { error } = await supabase.from("aturan").delete().eq("id", id);
    if (error) {
      $("rulesTableMessage").textContent = "Gagal menghapus aturan: " + error.message;
      return;
    }
    if (currentRuleId === id) {
      currentRuleId = null;
      $("conditionPanel").classList.add("hidden");
    }
    await loadRules();
  }
});

$("conditionForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentRuleId) return;

  $("saveConditionButton").disabled = true;
  $("conditionMessage").textContent = "Menyimpan kondisi...";

  const id = $("conditionId").value;
  const criterion = criteriaCache.find(x => x.id === $("conditionCriteria").value);
  if (!criterion) {
    $("saveConditionButton").disabled = false;
    $("conditionMessage").textContent = "Pilih kriteria yang valid.";
    return;
  }

  const operator = $("conditionOperator").value;
  const payload = {
    aturan_id: currentRuleId,
    kriteria_id: criterion.id,
    operator,
    nilai_numerik: null,
    nilai_min: null,
    nilai_max: null,
    nilai_teks: null
  };

  if (operator === "BETWEEN") {
    const min = Number($("rangeMin").value);
    const max = Number($("rangeMax").value);
    if (min > max) {
      $("saveConditionButton").disabled = false;
      $("conditionMessage").textContent = "Nilai minimum tidak boleh lebih besar dari nilai maksimum.";
      return;
    }
    payload.nilai_min = min;
    payload.nilai_max = max;
  } else if (operator === "TEXT_EQ" || operator === "TEXT_NEQ") {
    payload.nilai_teks = $("textValue").value.trim();
  } else {
    payload.nilai_numerik = Number($("numericValue").value);
  }

  const result = id
    ? await supabase.from("detail_aturan").update(payload).eq("id", id)
    : await supabase.from("detail_aturan").insert(payload);

  $("saveConditionButton").disabled = false;
  if (result.error) {
    $("conditionMessage").textContent = "Gagal menyimpan kondisi: " + result.error.message;
    return;
  }

  resetConditionForm();
  $("conditionMessage").textContent = "Kondisi berhasil disimpan.";
  await loadConditions();
});

$("conditionsTableBody").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;

  if (action === "edit-condition") {
    const { data, error } = await supabase.from("detail_aturan").select("*").eq("id", id).single();
    if (error) {
      $("conditionMessage").textContent = error.message;
      return;
    }

    $("conditionId").value = data.id;
    await loadCriteriaOptions(data.kriteria_id);
    $("conditionOperator").value = data.operator;
    updateOperatorValueMode();

    if (data.operator === "BETWEEN") {
      $("rangeMin").value = data.nilai_min;
      $("rangeMax").value = data.nilai_max;
    } else if (data.operator.startsWith("TEXT_")) {
      $("textValue").value = data.nilai_teks || "";
    } else {
      $("numericValue").value = data.nilai_numerik;
    }

    $("saveConditionButton").textContent = "Simpan Perubahan";
    $("cancelConditionButton").hidden = false;
    $("conditionPanel").scrollIntoView({ behavior: "smooth" });
  }

  if (action === "delete-condition") {
    if (!confirm("Hapus kondisi ini?")) return;
    const { error } = await supabase.from("detail_aturan").delete().eq("id", id);
    if (error) {
      $("conditionMessage").textContent = "Gagal menghapus kondisi: " + error.message;
      return;
    }
    resetConditionForm();
    await loadConditions();
  }
});

$("cancelRuleButton").addEventListener("click", resetRuleForm);
$("cancelConditionButton").addEventListener("click", resetConditionForm);

if (await requireAdmin()) {
  await loadCategories();
  await loadRules();
}
