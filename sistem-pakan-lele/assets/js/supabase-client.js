// Isi dengan Project URL dan Publishable key dari Supabase.
// Publishable/anon key boleh berada di frontend jika RLS dan policy sudah benar.
// JANGAN PERNAH menaruh service_role key di frontend.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://nrbnjeedgpvlfklpfgpj.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_RnNuFCQZlvZTUbh50GGNbQ_-yMEpefG";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);
