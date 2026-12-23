import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply({ success: false, error: "요청 방식이 올바르지 않습니다." }, 405);
  const authorization = request.headers.get("Authorization");
  if (!authorization) return reply({ success: false, error: "로그인이 필요합니다." }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const firstKey = (name: string) => {
    try { const values = Object.values(JSON.parse(Deno.env.get(name) || "{}")); return values.find((value) => typeof value === "string") as string | undefined; } catch { return undefined; }
  };
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || firstKey("SUPABASE_PUBLISHABLE_KEYS");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || firstKey("SUPABASE_SECRET_KEYS");
  if (!url || !anonKey || !serviceKey) return reply({ success: false, error: "직원 등록 함수의 Supabase 비밀 설정이 완료되지 않았습니다." }, 500);
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await caller.auth.getUser();
  if (authError || !authData.user) return reply({ success: false, error: "로그인 정보를 확인할 수 없습니다. 다시 로그인해 주세요." }, 401);
  const { data: profile, error: profileError } = await caller.from("repair_profiles").select("role,approved").eq("id", authData.user.id).maybeSingle();
  if (profileError || profile?.role !== "admin" || profile?.approved !== true) return reply({ success: false, error: "승인된 관리자만 직원을 등록할 수 있습니다." }, 403);
  let input: { displayName?: unknown; phone?: unknown; email?: unknown; password?: unknown };
  try { input = await request.json(); } catch { return reply({ success: false, error: "입력 내용을 읽을 수 없습니다." }, 400); }
  const displayName = String(input.displayName ?? "").trim(), phone = String(input.phone ?? "").trim(), email = String(input.email ?? "").trim().toLowerCase(), password = String(input.password ?? "");
  if (!displayName || !phone || !email || password.length < 8) return reply({ success: false, error: "이름, 휴대폰번호, 이메일을 입력하고 비밀번호는 8자 이상으로 설정해 주세요." }, 400);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: displayName } });
  if (createError || !created.user) return reply({ success: false, error: createError?.message || "직원 계정을 만들지 못했습니다." }, 400);
  const { error: profileSaveError } = await admin.from("repair_profiles").upsert({ id: created.user.id, display_name: displayName, email, phone, role: "technician", approved: false }, { onConflict: "id" });
  if (profileSaveError) {
    console.error("repair_profiles save failed", profileSaveError);
    await admin.auth.admin.deleteUser(created.user.id);
    return reply({ success: false, error: `프로필 저장 실패: ${profileSaveError.message}` }, 500);
  }
  return reply({ success: true });
});