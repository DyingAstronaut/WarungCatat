import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface UpgradeRequest {
  warung_id: string;
  warung_name?: string;
  owner_name?: string;
  phone?: string;
  action?: "create_snap" | "activate_pro_demo";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body: UpgradeRequest = await req.json();
    const { warung_id, warung_name, owner_name, phone, action = "create_snap" } = body;

    if (!warung_id) {
      return new Response(
        JSON.stringify({ error: "warung_id wajib diisi" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Aktivasi paket Pro setelah pembayaran Sandbox sukses
    if (action === "activate_pro_demo") {
      const proUntil = new Date();
      proUntil.setDate(proUntil.getDate() + 30);

      const { error } = await supabase
        .from("warungs")
        .update({ plan: "pro", pro_until: proUntil.toISOString() })
        .eq("id", warung_id);

      if (error) throw error;

      return new Response(
        JSON.stringify({ status: "pro_activated", pro_until: proUntil.toISOString() }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const midtransServerKey = Deno.env.get("MIDTRANS_SERVER_KEY");
    if (!midtransServerKey) {
      return new Response(
        JSON.stringify({
          error: "MIDTRANS_SERVER_KEY belum diatur di Supabase Edge Function Secrets.",
          code: "MISSING_MIDTRANS_KEY",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const orderId = `WCPRO-${warung_id.slice(0, 8)}-${Date.now()}`;
    const authString = btoa(`${midtransServerKey}:`);

    const midtransPayload = {
      transaction_details: {
        order_id: orderId,
        gross_amount: 25000,
      },
      item_details: [
        {
          id: "WARUNGCATAT-PRO-1M",
          price: 25000,
          quantity: 1,
          name: "WarungCatat Paket Pro (1 Bulan)",
        },
      ],
      customer_details: {
        first_name: owner_name || "Pemilik Warung",
        last_name: warung_name ? `(${warung_name})` : "",
        phone: phone || "081234567890",
      },
    };

    const midtransRes = await fetch("https://app.sandbox.midtrans.com/snap/v1/transactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Basic ${authString}`,
      },
      body: JSON.stringify(midtransPayload),
    });

    const midtransData = await midtransRes.json();

    if (!midtransRes.ok) {
      return new Response(
        JSON.stringify({
          error: "Gagal membuat transaksi Midtrans Sandbox",
          details: midtransData,
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        token: midtransData.token,
        redirect_url: midtransData.redirect_url,
        order_id: orderId,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Terjadi kesalahan server" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
