import { supabase } from "./supabase-client.js";

const form = document.getElementById("loginForm");
const message = document.getElementById("message");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "Memeriksa akun...";

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    console.error("Detail error Supabase:", error);

    message.textContent = "Login gagal: " + error.message;

    return;
}

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", data.user.id)
    .single();

  if (profileError) {
    console.error("Error profil:", profileError);
    await supabase.auth.signOut();
    message.textContent = "Gagal membaca profil: " + profileError.message;
    return;
}

if (profile?.role !== "admin") {
    await supabase.auth.signOut();
    message.textContent = "Akun belum memiliki hak akses admin.";
    return;
}

  window.location.href = "dashboard.html";
});
