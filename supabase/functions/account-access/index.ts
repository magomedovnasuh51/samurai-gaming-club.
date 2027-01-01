import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function hashCode(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return "SAM-" + [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const payload = await req.json();
    const action = String(payload.action || "");

    if (action === "create_invites" || action === "create_invite") {
      const authorization = req.headers.get("Authorization");
      if (!authorization) return response({ error: "Требуется вход администратора." }, 401);
      const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await userClient.auth.getUser();
      if (authError || !authData.user) return response({ error: "Сессия недействительна." }, 401);

      const { data: profile, error: profileError } = await admin
        .from("profiles").select("role").eq("id", authData.user.id).maybeSingle();
      if (profileError) throw profileError;
      if (profile?.role !== "admin") return response({ error: "Только администратор может создавать коды." }, 403);

      const requested = Number(payload.count ?? 1);
      const count = [1, 5, 10, 20, 50].includes(requested) ? requested : 0;
      if (!count) return response({ error: "Можно создать 1, 5, 10, 20 или 50 кодов." }, 400);

      const codes: string[] = [];
      for (let index = 0; index < count; index++) {
        let inserted = false;
        for (let attempt = 0; attempt < 5; attempt++) {
          const rawCode = makeCode();
          const { error } = await admin.from("account_invites").insert({
            code_hash: await hashCode(rawCode),
            created_by: authData.user.id,
          });
          if (!error) {
            codes.push(rawCode);
            inserted = true;
            break;
          }
          if (error.code !== "23505") throw error;
        }
        if (!inserted) throw new Error("Не удалось создать уникальный код. Повтори попытку.");
      }
      return response({ codes, count: codes.length, expires_in_hours: 24 });
    }

    if (action === "redeem_invite") {
      const username = String(payload.username || "").trim().toLowerCase();
      const password = String(payload.password || "");
      const code = String(payload.code || "").trim().toUpperCase().replace(/\s+/g, "");
      if (!/^[a-z0-9_]{2,20}$/.test(username)) {
        return response({ error: "Логин: 2–20 символов, латинские буквы, цифры или _." }, 400);
      }
      if (password.length < 1 || password.length > 10) return response({ error: "Пароль должен содержать от 1 до 10 символов." }, 400);
      if (!/^SAM-[A-HJ-NP-Z2-9]{12}$/.test(code)) return response({ error: "Проверь одноразовый код." }, 400);

      const codeHash = await hashCode(code);
      const { data: claimed, error: claimError } = await admin
        .from("account_invites")
        .update({ used_at: new Date().toISOString() })
        .eq("code_hash", codeHash)
        .is("used_at", null)
        .gt("expires_at", new Date().toISOString())
        .select("id")
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) return response({ error: "Код недействителен, уже использован или истёк." }, 400);

      const syntheticEmail = username + "@accounts.samurai.invalid";
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: syntheticEmail,
        password,
        email_confirm: true,
        user_metadata: { username, account_type: "club_customer" },
      });
      if (createError || !created.user) {
        await admin.from("account_invites").update({ used_at: null }).eq("id", claimed.id);
        const message = createError?.message || "Не удалось создать аккаунт.";
        if (/already been registered|already exists|unique/i.test(message)) {
          return response({ error: "Этот логин уже занят. Выбери другой." }, 409);
        }
        throw createError || new Error(message);
      }
      return response({ success: true, username });
    }

    return response({ error: "Неизвестное действие." }, 400);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    console.error("account-access:", message);
    return response({ error: "Не удалось выполнить запрос. Попробуй ещё раз." }, 500);
  }
});
