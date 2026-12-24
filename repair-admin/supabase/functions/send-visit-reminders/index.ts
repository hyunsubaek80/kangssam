import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

function todayInSeoul() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

async function rest(path: string, init: RequestInit = {}) {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
}

async function solapiSignature(date: string, salt: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(date + salt));
  return [...new Uint8Array(signature)].map((n) => n.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret || req.headers.get("x-cron-secret") !== cronSecret) return json({ error: "Unauthorized" }, 401);

  const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_PF_ID", "SOLAPI_TEMPLATE_ID"];
  const missing = required.filter((key) => !Deno.env.get(key));
  if (missing.length) return json({ error: "Missing function secrets", missing }, 500);

  const visitDate = todayInSeoul();
  const recordsResponse = await rest("repair_records?select=id,data");
  if (!recordsResponse.ok) return json({ error: "Could not load repair records" }, 502);
  const rows = await recordsResponse.json();
  const due = rows.filter((row: any) =>
    row.data?.status === "assigned" &&
    (row.data?.scheduledVisitDate || row.data?.visit1Date) === visitDate
  );

  let sent = 0;
  let skipped = 0;
  const failures: string[] = [];
  for (const row of due) {
    const record = row.data;
    const logUrl = `repair_reminder_logs?record_id=eq.${encodeURIComponent(row.id)}&visit_date=eq.${visitDate}`;
    const reserve = await rest("repair_reminder_logs?on_conflict=record_id,visit_date", {
      method: "POST",
      headers: { prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ record_id: row.id, visit_date: visitDate, status: "sending" }),
    });
    if (!reserve.ok) {
      failures.push(`${row.id}: reminder log insert failed`);
      continue;
    }
    const reservationRows = await reserve.json();
    if (!reservationRows.length) {
      const previousResponse = await rest(`${logUrl}&select=status`);
      const previousRows = previousResponse.ok ? await previousResponse.json() : [];
      if (previousRows[0]?.status === "failed") {
        await rest(logUrl, { method: "PATCH", body: JSON.stringify({ status: "sending", error_message: null }) });
      } else {
        skipped++;
        continue;
      }
    }

    try {
      let profileQuery = "repair_profiles?select=display_name,phone,approved&approved=eq.true";
      if (record.techId) profileQuery += `&id=eq.${encodeURIComponent(record.techId)}`;
      else profileQuery += `&display_name=eq.${encodeURIComponent(record.tech || "")}`;
      const profileResponse = await rest(profileQuery);
      if (!profileResponse.ok) throw new Error("기사 정보를 조회하지 못했습니다.");
      const profiles = await profileResponse.json();
      const profile = profiles[0];
      if (!profile?.phone) throw new Error("승인된 기사 휴대폰번호가 없습니다.");

      const date = new Date().toISOString();
      const salt = crypto.randomUUID().replaceAll("-", "");
      const signature = await solapiSignature(date, salt, Deno.env.get("SOLAPI_API_SECRET")!);
      const slot = record.scheduledVisitSlot || record.visit1Slot || "";
      const visitTime = slot === "18:00+" ? "오후 6시 이후" : slot.replace("-", "–");
      const message = {
        showMessageList: true,
        messages: [{
          to: profile.phone.replace(/[^0-9]/g, ""),
          type: "ATA",
          kakaoOptions: {
            pfId: Deno.env.get("SOLAPI_PF_ID"),
            templateId: Deno.env.get("SOLAPI_TEMPLATE_ID"),
            disableSms: true,
            variables: {
              "#{기사명}": profile.display_name,
              "#{방문시간}": visitTime,
              "#{접수번호}": row.id,
              "#{제품명}": record.product || "집수리",
            },
          },
        }],
      };
      const response = await fetch("https://api.solapi.com/messages/v4/send-many/detail", {
        method: "POST",
        headers: { authorization: `HMAC-SHA256 apiKey=${Deno.env.get("SOLAPI_API_KEY")}, date=${date}, salt=${salt}, signature=${signature}`, "content-type": "application/json" },
        body: JSON.stringify(message),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`SOLAPI 요청 실패 (HTTP ${response.status})`);
      if (Array.isArray(result.failedMessageList) && result.failedMessageList.length) {
        const failed = result.failedMessageList[0];
        throw new Error(`SOLAPI 접수 실패: ${failed.statusCode || ""} ${failed.statusMessage || "원인 확인 필요"}`);
      }
      if (!Array.isArray(result.messageList) || !result.messageList.length) {
        throw new Error("SOLAPI 접수 결과를 확인할 수 없습니다. 발송 내역을 확인해 주세요.");
      }

      await rest(logUrl, {
        method: "PATCH",
        body: JSON.stringify({ status: "sent", sent_at: new Date().toISOString(), error_message: null }),
      });
      sent++;
    } catch (error) {
      const message = error instanceof Error ? error.message : "알 수 없는 발송 오류";
      await rest(logUrl, { method: "PATCH", body: JSON.stringify({ status: "failed", error_message: message.slice(0, 500) }) });
      failures.push(`${row.id}: ${message}`);
    }
  }

  return json({ date: visitDate, due: due.length, sent, skipped, failures });
});
