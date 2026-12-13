// Mesin inferensi Forward Chaining untuk rekomendasi kategori pakan lele.
// Modul ini hanya mengevaluasi aturan yang disediakan aplikasi.
// Modul tidak menentukan ambang biologis atau teknis secara otomatis.

export function evaluateCondition(condition, facts) {
  const fact = facts.get(condition.kriteria_id);
  const criterion = condition.kriteria || {};
  const base = {
    kriteria_id: condition.kriteria_id,
    kode_kriteria: criterion.kode_kriteria || "",
    nama_kriteria: criterion.nama_kriteria || "Kriteria",
    operator: condition.operator,
    actual: fact?.value ?? null,
    expected: null,
    matched: false
  };

  if (!fact) {
    return { ...base, reason: "Fakta untuk kriteria ini tidak diisi." };
  }

  const operator = condition.operator;

  if (["=", "!=", ">", ">=", "<", "<=", "BETWEEN"].includes(operator)) {
    const actual = Number(fact.value);
    if (fact.type !== "numeric" || !Number.isFinite(actual)) {
      return { ...base, reason: "Tipe fakta bukan angka yang valid." };
    }

    if (operator === "BETWEEN") {
      const min = Number(condition.nilai_min);
      const max = Number(condition.nilai_max);
      const matched = actual >= min && actual <= max;
      return {
        ...base,
        actual,
        expected: { min, max },
        matched,
        reason: matched ? "Nilai berada dalam rentang." : "Nilai berada di luar rentang."
      };
    }

    const expected = Number(condition.nilai_numerik);
    let matched = false;
    switch (operator) {
      case "=": matched = actual === expected; break;
      case "!=": matched = actual !== expected; break;
      case ">": matched = actual > expected; break;
      case ">=": matched = actual >= expected; break;
      case "<": matched = actual < expected; break;
      case "<=": matched = actual <= expected; break;
    }

    return {
      ...base,
      actual,
      expected,
      matched,
      reason: matched ? "Kondisi numerik terpenuhi." : "Kondisi numerik tidak terpenuhi."
    };
  }

  if (operator === "TEXT_EQ" || operator === "TEXT_NEQ") {
    if (fact.type !== "text") {
      return { ...base, reason: "Tipe fakta bukan teks." };
    }

    const actual = String(fact.value).trim().toLocaleLowerCase("id-ID");
    const expected = String(condition.nilai_teks ?? "").trim().toLocaleLowerCase("id-ID");
    const equal = actual === expected;
    const matched = operator === "TEXT_EQ" ? equal : !equal;

    return {
      ...base,
      actual: fact.value,
      expected: condition.nilai_teks,
      matched,
      reason: matched ? "Kondisi teks terpenuhi." : "Kondisi teks tidak terpenuhi."
    };
  }

  return { ...base, reason: "Operator aturan tidak dikenali." };
}

export function evaluateRule(rule, facts) {
  const conditions = Array.isArray(rule.detail_aturan) ? rule.detail_aturan : [];
  const evaluations = conditions.map(condition => evaluateCondition(condition, facts));

  // Aturan tanpa kondisi tidak boleh dianggap cocok.
  const matched = conditions.length > 0 && evaluations.every(item => item.matched);

  return {
    ruleId: rule.id,
    ruleCode: rule.kode_aturan,
    ruleName: rule.nama_aturan,
    priority: Number(rule.prioritas || 1),
    categoryId: rule.kategori_pakan_id,
    categoryName: rule.kategori_pakan?.nama || "Kategori tidak diketahui",
    matched,
    evaluations
  };
}

export function resolveRuleResults(evaluations) {
  const matchedRules = evaluations.filter(item => item.matched);
  if (!matchedRules.length) {
    return { status: "tidak_ditemukan", categoryId: null, categoryName: null, primaryRule: null, matchedRules };
  }

  const categoryIds = [...new Set(matchedRules.map(item => item.categoryId))];
  if (categoryIds.length > 1) {
    return { status: "konflik", categoryId: null, categoryName: null, primaryRule: null, matchedRules };
  }

  // Angka prioritas lebih kecil berarti aturan lebih tinggi.
  matchedRules.sort((a, b) => a.priority - b.priority || a.ruleCode.localeCompare(b.ruleCode));
  const primaryRule = matchedRules[0];

  return {
    status: "berhasil",
    categoryId: primaryRule.categoryId,
    categoryName: primaryRule.categoryName,
    primaryRule,
    matchedRules
  };
}
