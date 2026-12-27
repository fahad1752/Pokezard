const DEFAULT_TO_EMAIL = "mosiur1752@gmail.com";
const DEFAULT_FROM_EMAIL = "Pokezard Orders <onboarding@resend.dev>";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface CartEntry {
  id?: string;
  name?: string;
  price?: number;
  quantity?: number;
  isMetadata?: boolean;
  transactionId?: string;
  senderNumber?: string;
}

export default async function handler(req: any, res: any) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "pokezard-order-notification",
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("Missing RESEND_API_KEY environment variable");
    return res.status(500).json({ error: "Missing RESEND_API_KEY environment variable" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const record = body.record || body;

    if (!record || !record.id) {
      return res.status(400).json({ error: "Missing order record payload" });
    }

    const rawCart: CartEntry[] = Array.isArray(record.cart) ? record.cart : [];
    const meta = rawCart.find((i) => i && i.isMetadata);
    const items = rawCart.filter((i) => i && !i.isMetadata);

    const orderId = escapeHtml(record.id);
    const customerName = escapeHtml(record.customerName || "Unknown");
    const phone = escapeHtml(record.phone || "N/A");
    const district = escapeHtml(record.district || "N/A");
    const address = escapeHtml(record.address || "N/A");
    const courier = escapeHtml(record.courier || "TBD");
    const paymentMethod = escapeHtml(record.paymentMethod || "N/A");
    const paymentAmountType = escapeHtml(record.paymentAmountType || "full");
    const total = Number(record.total ?? 0);
    const trxId = escapeHtml(record.transactionId || meta?.transactionId || "");
    const senderNumber = escapeHtml(record.senderNumber || meta?.senderNumber || "");

    const itemsRows =
      items.length > 0
        ? items
            .map(
              (item) => `
              <tr>
                <td style="padding:8px 0;border-bottom:1px solid #eee;color:#111;">${escapeHtml(item.quantity ?? 1)}× ${escapeHtml(item.name || "Item")}</td>
                <td style="padding:8px 0;border-bottom:1px solid #eee;color:#111;text-align:right;font-weight:600;">৳${Number(item.price ?? 0) * Number(item.quantity ?? 1)}</td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="2" style="padding:8px 0;color:#666;">No line items attached</td></tr>`;

    const bkashHtml =
      trxId || senderNumber
        ? `
          <p style="margin:6px 0 0;font-size:13px;color:#333;">
            <strong>bKash Sender:</strong> ${senderNumber || "N/A"}<br />
            <strong>Transaction ID:</strong> <span style="font-family:monospace;">${trxId || "N/A"}</span>
          </p>`
        : "";

    const html = `
      <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111;background:#f8fafc;">
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
          <h1 style="margin:0 0 4px;font-size:20px;color:#2A599D;">New Pokezard Order</h1>
          <p style="margin:0 0 20px;font-size:13px;color:#64748b;">Order ID: <strong style="color:#111;">${orderId}</strong></p>

          <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:16px;">
            ${itemsRows}
            <tr>
              <td style="padding:12px 0 0;font-weight:700;">Total</td>
              <td style="padding:12px 0 0;text-align:right;font-weight:800;font-size:16px;color:#2A599D;">৳${total}</td>
            </tr>
          </table>

          <div style="background:#f1f5f9;border-radius:12px;padding:14px;font-size:13px;line-height:1.5;margin-bottom:16px;">
            <strong style="display:block;margin-bottom:4px;color:#0f172a;">Customer &amp; Delivery</strong>
            ${customerName} &bull; ${phone}<br />
            ${address}, ${district}<br />
            <strong>Courier:</strong> ${courier}
          </div>

          <div style="background:#fefce8;border:1px solid #fde047;border-radius:12px;padding:14px;font-size:13px;">
            <strong>Payment:</strong> ${paymentMethod.toUpperCase()} (${paymentAmountType})
            ${bkashHtml}
          </div>

          <p style="margin:20px 0 0;font-size:12px;color:#64748b;">
            Manage this order in the <a href="https://pokezard.vercel.app/" style="color:#2A599D;">Pokezard Admin Panel</a>.
          </p>
        </div>
      </div>
    `;

    const toEmail = process.env.ORDER_NOTIFICATION_EMAIL || DEFAULT_TO_EMAIL;
    const fromEmail = process.env.ORDER_FROM_EMAIL || DEFAULT_FROM_EMAIL;

    const resendResp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject: `New Pokezard Order ${String(record.id)} (৳${total})`,
        html,
      }),
    });

    const data = await resendResp.json().catch(() => ({}));
    if (!resendResp.ok) {
      console.error("Resend API error:", resendResp.status, data);
      return res.status(resendResp.status).json({ error: data?.message || "Failed to send email" });
    }

    return res.status(200).json({ success: true, id: data?.id || null });
  } catch (err: any) {
    console.error("Order notification error:", err);
    return res.status(500).json({ error: err?.message || "Internal server error" });
  }
}
