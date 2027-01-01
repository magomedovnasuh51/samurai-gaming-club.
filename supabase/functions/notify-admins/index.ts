import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authorization = req.headers.get("Authorization");
    if (!authorization) throw new Error("Missing authorization");

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload = await req.json();
    const allowedEvents = new Set(["booking_requested", "customer_arrived", "food_ordered"]);
    if (!allowedEvents.has(payload.event)) {
      return new Response(JSON.stringify({ error: "Unsupported event" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const recordId = String(payload.record_id || "");
    if (!recordId) throw new Error("Missing record_id");
    let verified = false;
    if (payload.event === "booking_requested" || payload.event === "customer_arrived") {
      const expectedStatus = payload.event === "booking_requested" ? "pending" : "arrived";
      const { data: booking } = await userClient.from("bookings")
        .select("id").eq("id", recordId).eq("user_id", userData.user.id)
        .eq("status", expectedStatus).maybeSingle();
      verified = !!booking;
    } else if (payload.event === "food_ordered") {
      const { data: order } = await userClient.from("food_orders")
        .select("id").eq("id", recordId).eq("user_id", userData.user.id)
        .eq("status", "new").maybeSingle();
      verified = !!order;
    }
    if (!verified) {
      return new Response(JSON.stringify({ error: "Event does not match an active record" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: dedupeError } = await adminClient
      .from("admin_notification_events")
      .insert({ event_type: payload.event, record_id: recordId });
    if (dedupeError?.code === "23505") {
      return new Response(JSON.stringify({ sent: 0, duplicate: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (dedupeError) throw dedupeError;

    const { data: admins, error: adminsError } = await adminClient
      .from("profiles").select("id").eq("role", "admin");
    if (adminsError) throw adminsError;

    const adminIds = (admins || []).map((row: { id: string }) => row.id);
    if (!adminIds.length) {
      return new Response(JSON.stringify({ sent: 0, message: "No admin profiles" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: tokens, error: tokenError } = await adminClient
      .from("admin_push_tokens").select("expo_push_token").in("user_id", adminIds);
    if (tokenError) throw tokenError;

    const messages = (tokens || []).map((row: { expo_push_token: string }) => ({
      to: row.expo_push_token,
      sound: "default",
      title: String(payload.title || "SAMURAI GAMING CLUB").slice(0, 80),
      body: String(payload.body || "Новое событие в клубе").slice(0, 180),
      data: payload.data && typeof payload.data === "object" ? payload.data : {},
      priority: "high",
      channelId: "default",
    }));

    let sent = 0;
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(batch),
      });
      if (!response.ok) throw new Error("Expo Push API returned " + response.status);
      sent += batch.length;
    }

    return new Response(JSON.stringify({ sent }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
