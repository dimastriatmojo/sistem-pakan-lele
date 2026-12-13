import { supabase } from "../supabase-client.js";
const $ = id => document.getElementById(id);
const form=$("feedForm"), body=$("feedTableBody"), category=$("kategori");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function guard(){
  const {data:{user},error}=await supabase.auth.getUser();
  if(error||!user){location.href="login.html";return false;}
  const {data:p,error:e}=await supabase.from("profiles").select("role").eq("id",user.id).single();
  if(e||p?.role!=="admin"){await supabase.auth.signOut();location.href="login.html";return false;}
  return true;
}
async function loadCategories(selected=""){
  const {data,error}=await supabase.from("kategori_pakan").select("id,nama").order("nama");
  if(error){category.innerHTML='<option value="">Gagal memuat kategori</option>';$("formMessage").textContent=error.message;return;}
  category.innerHTML='<option value="">Pilih kategori</option>'+data.map(x=>`<option value="${esc(x.id)}">${esc(x.nama)}</option>`).join("");
  if(selected)category.value=selected;
}
function reset(){form.reset();$("recordId").value="";$("aktif").value="true";$("formTitle").textContent="Tambah Produk Pakan";$("saveButton").textContent="Simpan Produk";$("cancelButton").hidden=true;$("formMessage").textContent="";}
async function load(){
  $("tableMessage").textContent="Memuat data...";
  const {data,error}=await supabase.from("data_pakan").select("id,kode_pakan,nama_pakan,bentuk,ukuran_pelet_mm,protein_persen,is_active,kategori_pakan(nama)").order("created_at",{ascending:false});
  if(error){$("tableMessage").textContent="Gagal memuat: "+error.message;return;}
  $("tableMessage").textContent=data.length?`${data.length} produk ditemukan.`:"Belum ada produk pakan.";
  body.innerHTML=data.map(r=>`<tr><td>${esc(r.kode_pakan)}</td><td>${esc(r.nama_pakan)}</td><td>${esc(r.kategori_pakan?.nama||"-")}</td><td>${esc(r.bentuk||"-")}</td><td>${esc(r.ukuran_pelet_mm??"-")}</td><td>${esc(r.protein_persen??"-")}</td><td>${r.is_active?"Aktif":"Tidak aktif"}</td><td><div class="actions"><button class="small" data-act="edit" data-id="${esc(r.id)}">Edit</button><button class="small danger" data-act="delete" data-id="${esc(r.id)}">Hapus</button></div></td></tr>`).join("");
}
form.addEventListener("submit",async e=>{
  e.preventDefault();$("saveButton").disabled=true;$("formMessage").textContent="Menyimpan...";
  const id=$("recordId").value, size=$("ukuran").value, protein=$("protein").value;
  const row={kode_pakan:$("kodePakan").value.trim(),nama_pakan:$("namaPakan").value.trim(),kategori_pakan_id:category.value,merek:$("merek").value.trim()||null,bentuk:$("bentuk").value||null,ukuran_pelet_mm:size===""?null:Number(size),protein_persen:protein===""?null:Number(protein),sumber_referensi:$("sumber").value.trim()||null,is_active:$("aktif").value==="true"};
  const result=id?await supabase.from("data_pakan").update(row).eq("id",id):await supabase.from("data_pakan").insert(row);
  $("saveButton").disabled=false;
  if(result.error){$("formMessage").textContent="Gagal menyimpan: "+result.error.message;return;}
  reset();$("formMessage").textContent="Produk berhasil disimpan.";await load();
});
body.addEventListener("click",async e=>{
  const b=e.target.closest("button[data-act]");if(!b)return;const {act,id}=b.dataset;
  if(act==="edit"){
    const {data,error}=await supabase.from("data_pakan").select("*").eq("id",id).single();
    if(error){$("formMessage").textContent=error.message;return;}
    $("recordId").value=data.id;$("kodePakan").value=data.kode_pakan;$("namaPakan").value=data.nama_pakan;$("merek").value=data.merek||"";
    $("bentuk").value=data.bentuk||"";$("ukuran").value=data.ukuran_pelet_mm??"";$("protein").value=data.protein_persen??"";$("sumber").value=data.sumber_referensi||"";$("aktif").value=String(data.is_active);
    await loadCategories(data.kategori_pakan_id);$("formTitle").textContent="Edit Produk Pakan";$("saveButton").textContent="Simpan Perubahan";$("cancelButton").hidden=false;scrollTo({top:0,behavior:"smooth"});
  }else if(act==="delete"&&confirm("Hapus produk pakan ini?")){
    const {error}=await supabase.from("data_pakan").delete().eq("id",id);
    if(error){$("tableMessage").textContent="Gagal menghapus: "+error.message;return;}await load();
  }
});
$("cancelButton").addEventListener("click",async()=>{reset();await loadCategories();});
if(await guard()){await loadCategories();await load();}
