
function escapeHtml(text = '') {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toINR(n = 0) {
  return `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(dateLike) {
  if (!dateLike) return '';
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return String(dateLike);
  const day = d.getDate();
  const month = d.toLocaleString('en-IN', { month: 'short' });
  const year = d.getFullYear();
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return `${day} ${month} ${year} ${time}`;
}
export function buildInvoiceHTML({
  orderNumber,
  placedAt,
  items = [],
  subtotal = 0,
  tax = 0,
  deliveryFee = 0,
  platformFee = 0,
  total,
  customerName = '',
  customerPhone = '',
  storeName = '',
}) {
  // safe defaults & compute totals if total not provided
  subtotal = Number(subtotal || items.reduce((s, it) => s + (Number(it.price || 0) * Number(it.qty || 1)), 0));
  tax = Number(tax || 0);
  deliveryFee = Number(deliveryFee || 0);
  platformFee = Number(platformFee || 0);
  const computedTotal = Number(total ?? (subtotal + tax + deliveryFee + platformFee));

  const rows = items
    .map((it, i) => {
      const name = escapeHtml(it.name ?? 'Item');
      const qty = Number(it.qty ?? 1);
      const price = Number(it.price ?? 0);
      const amount = price * qty;
      return `
      <tr>
        <td style="padding:8px;text-align:center">${i + 1}</td>
        <td style="padding:8px">${name}</td>
        <td style="padding:8px;text-align:center">${qty}</td>
        <td style="padding:8px;text-align:right">${toINR(price)}</td>
        <td style="padding:8px;text-align:right">${toINR(amount)}</td>
      </tr>
    `;
    })
    .join('');

  const placedAtLabel = placedAt ? formatDate(placedAt) : '';

  return `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
      :root { --accent: #FF6B7A; --muted:#777; --table-head:#FFF3E0; font-family: Arial, Helvetica, sans-serif; }
      body { font-family: Arial, Helvetica, sans-serif; color:#222; padding:20px; margin:0; background:#fff; }
      .container { max-width:800px; margin:0 auto; }
      header { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:18px; }
      .brand { font-size:28px; font-weight:800; color:var(--accent); line-height:1; }
      .meta { font-size:13px; color:#444; }
      .small { color:var(--muted); font-size:12px; }
      table { width:100%; border-collapse: collapse; margin-top:12px; }
      thead th { text-align:left; background: var(--table-head); padding:10px 8px; font-weight:700; font-size:12px; letter-spacing:0.6px; }
      tbody td { padding:10px 8px; border-bottom:1px solid #eee; font-size:13px; color:#333; }
      .right { text-align:right; }
      .totals { margin-top: 14px; width:100%; display:flex; flex-direction:column; gap:6px; align-items:flex-end; }
      .totals .row { width:320px; display:flex; justify-content:space-between; font-size:13px; color:#333; }
      .grand { font-weight:800; color:var(--accent); font-size:16px; margin-top:8px; }
      footer { margin-top:22px; font-size:12px; color:var(--muted); }
      @media print { body { padding:8mm } }
    </style>
  </head>
  <body>
    <div class="container">
      <header>
        <div>
          <div class="brand">TrendRush</div>
          <div class="small">Fast fashion, delivered quickly</div>
        </div>
        <div class="meta right">
          <div><strong>Invoice</strong></div>
          <div>Order: <strong>${escapeHtml(String(orderNumber ?? ''))}</strong></div>
          ${placedAtLabel ? `<div class="small">Placed at: ${escapeHtml(placedAtLabel)}</div>` : ''}
        </div>
      </header>

      <section>
        <div style="display:flex; justify-content:space-between; gap:12px; margin-bottom:8px;">
          <div>
            <div class="small">Store</div>
            <div><strong>${escapeHtml(storeName ?? '')}</strong></div>
          </div>
          <div>
            <div class="small">Customer</div>
            <div>${escapeHtml(customerName ?? '')}${customerPhone ? ` • ${escapeHtml(customerPhone)}` : ''}</div>
          </div>
        </div>
      </section>

      <table>
        <thead>
          <tr>
            <th style="width:6%;">#</th>
            <th style="width:56%;">Product</th>
            <th style="width:12%;text-align:center">Qty</th>
            <th style="width:13%;text-align:right">Price</th>
            <th style="width:13%;text-align:right">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>

      <div class="totals" role="note" aria-label="Totals">
        <div class="row"><div>Subtotal</div><div>${toINR(subtotal)}</div></div>
        <div class="row"><div>Tax</div><div>${toINR(tax)}</div></div>
        <div class="row"><div>Delivery</div><div>${toINR(deliveryFee)}</div></div>
        <div class="row"><div>Platform Fee</div><div>${toINR(platformFee)}</div></div>
        <div class="row grand"><div>Total</div><div>${toINR(computedTotal)}</div></div>
      </div>

      <footer>
        This is a system generated invoice from TrendRush. For support contact: support@trendrush.com
      </footer>
    </div>
  </body>
  </html>`;
}
