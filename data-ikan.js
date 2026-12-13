import { supabase } from "../supabase-client.js";
const $ = id => document.getElementById(id);
let currentUser = null;
const form = $("fishForm"), body = $("fishTableBody");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

async function guard() {
  const {data:{user}, error} = await supabase.auth.getUser();
  if (error || !user) { location.href = "login.html"; return false; }
  const {data:profile,error:e} = await supabase.from("profiles").select("role").eq("id",user.id).single();
  if (e || profile?.role !== "admin") { await supabase.auth.signOut(); location.href="login.html"; return false; }
  currentUser = user; return true;
}
function resetForm() {
  form.reset(); $("recordId").value=""; $("formTitle").textContent="Tambah Data Ikan";
  $("saveButton").textContent="Simpan Data"; $("cancelButton").hidden=true; $("formMessage").textContent="";
}
async function load() {
  $("tableMessage").textContent="Memuat data...";
  const {data,error}=await supabase.from("data_ikan").select("id,kode_sampel,strain,kode_kolam,catatan").order("created_at",{ascending:false});
  if(error){$("tableMessage").textContent="Gagal memuat: "+error.message;return;}
  $("tableMessage").textContent=data.length ? `${data.length} data ditemukan.` : "Belum ada data ikan.";
  body.innerHTML=data.map(r=>`<tr><td>${esc(r.kode_sampel)}</td><td>${esc(r.strain||"-")}</td><td>${esc(r.kode_kolam||"-")}</td><td>${esc(r.catatan||"-")}</td><td><div class="actions"><button class="small" data-act="edit" data-id="${esc(r.id)}">Edit</button><button class="small danger" data-act="delete" data-id="${esc(r.id)}">Hapus</button></div></td></tr>`).join("");
}
form.addEventListener("submit",async e=>{
  e.preventDefault(); $("saveButton").disabled=true; $("formMessage").textContent="Menyimpan...";
  const id=$("recordId").value;
  const row={kode_sampel:$("kodeSampel").value.trim(),strain:$("strain").value.trim()||null,kode_kolam:$("kodeKolam").value.trim()||null,catatan:$("catatan").value.trim()||null};
  const result=id ? await supabase.from("data_ikan").update(row).eq("id",id) : await supabase.from("data_ikan").insert({...row,created_by:currentUser.id});
  $("saveButton").disabled=false;
  if(result.error){$("formMessage").textContent="Gagal menyimpan: "+result.error.message;return;}
  resetForm(); $("formMessage").textContent="Data berhasil disimpan."; await load();
});
body.addEventListener("click",async e=>{
  const b=e.target.closest("button[data-act]"); if(!b)return;
  const {act,id}=b.dataset;
  if(act==="edit"){
    const {data,error}=await supabase.from("data_ikan").select("*").eq("id",id).single();
    if(error){$("formMessage").textContent=error.message;return;}
    $("recordId").value=data.id;$("kodeSampel").value=data.kode_sampel||"";$("strain").value=data.strain||"";
    $("kodeKolam").value=data.kode_kolam||"";$("catatan").value=data.catatan||"";
    $("formTitle").textContent="Edit Data Ikan";$("saveButton").textContent="Simpan Perubahan";$("cancelButton").hidden=false;scrollTo({top:0,behavior:"smooth"});
  } else if(act==="delete" && confirm("Hapus data ikan ini?")){
    const {error}=await supabase.from("data_ikan").delete().eq("id",id);
    if(error){$("tableMessage").textContent="Gagal menghapus: "+error.message;return;} await load();
  }
});
$("cancelButton").addEventListener("click",resetForm);
if(await guard()) await load();
