// Read-only receipt presentation. Uses the existing saved subtotal and 5% calculation.
// No invoice numbers, payment records or order status are created or changed here.
function receiptMoney(value) {
    const n=Number(value);
    if(!Number.isFinite(n)||n<0)throw new Error('Invalid bill amount.');
    return n.toFixed(2);
}
function receiptDate(value) {
    const d=new Date(value);
    return Number.isNaN(d.getTime())?'—':d.toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
}
function receiptRef(value) {
    const n=Number(value);
    if(!Number.isSafeInteger(n)||n<=0)throw new Error('Invalid receipt reference.');
    return String(n);
}
function buildReceipt(record, paymentCopy=false) {
    const id=receiptRef(paymentCopy?record.order_id:record.id);
    const paymentId=paymentCopy?receiptRef(record.id):null;
    const subtotal=Number(record.total_price);
    receiptMoney(subtotal);
    const gst=subtotal*0.05,total=subtotal+gst;
    const paid=paymentCopy||record.status==='Paid';
    const label=paid?'PAYMENT RECEIPT · COPY':'ORDER BILL · NOT MARKED PAID';
    const fulfillment=record.fulfillment==='delivery'?'Home delivery':record.fulfillment==='takeaway'?'Takeaway':record.table_number?('Table #'+String(record.table_number)):'Not specified';
    let items;
    if(paymentCopy) {
        // The historical payment snapshot stores names/quantities as text, not unit prices.
        // Reprint that exact snapshot instead of reconstructing it from today's menu.
        items='<div class="saved-summary">'+escapeHtml(record.items||'Item details unavailable')+'</div>';
    } else {
        if(!Array.isArray(record.items)||!record.items.length)throw new Error('Saved item details unavailable.');
        items='<table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amt</th></tr></thead><tbody>'+record.items.map(row=>{
            const qty=Number(row.quantity);
            if(!Number.isInteger(qty)||qty<=0)throw new Error('Invalid item quantity.');
            const price=Number(row.price);
            return '<tr><td>'+escapeHtml(row.name||'Menu item')+'</td><td>'+qty+'</td><td>'+receiptMoney(price)+'</td><td>'+receiptMoney(qty*price)+'</td></tr>';
        }).join('')+'</tbody></table>';
    }
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Thamizhisai Food Court · Order #${id}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#eee9df;font-family:Arial,sans-serif;color:#111;font-size:12px}.tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:12px;background:#171714;color:#fff}.tools select,.tools button{font:inherit;padding:9px 12px;border-radius:6px;border:1px solid #8b795b}.tools button{background:#e7b860;color:#111;font-weight:bold;cursor:pointer}.receipt{width:72mm;min-width:0;max-width:100%;margin:12px auto;padding:4mm 1.5mm;background:#fff;box-shadow:0 4px 18px #0002;overflow-wrap:anywhere}.receipt.narrow{width:48mm;font-size:10px}.brand{text-align:center;margin:0;font-size:19px;font-weight:800;line-height:1.1;letter-spacing:-.25px}.narrow .brand{font-size:16px}.subtitle{text-align:center;font-size:9px;letter-spacing:.07em;font-weight:bold;margin:5px 0 8px}.divider{border-top:1px dashed #111;margin:8px 0}.detail{display:flex;justify-content:space-between;gap:6px;margin:4px 0;font-size:inherit}.detail span:last-child{text-align:right;overflow-wrap:anywhere}.detail span:first-child{flex:none}.saved-summary{line-height:1.5;white-space:pre-wrap;padding:3px 0}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:inherit}table th,table td{padding:5px 1px;vertical-align:top;text-align:right;overflow-wrap:anywhere}table th{border-bottom:1px solid #111}table th:first-child,table td:first-child{text-align:left;width:44%}table th:nth-child(2){width:11%}table th:nth-child(3){width:22%}table th:nth-child(4){width:23%}.total{font-weight:800;font-size:15px}.narrow .total{font-size:13px}.footer{text-align:center;line-height:1.5;margin:10px 0 0;font-size:10px}.tools p{flex-basis:100%;text-align:center;margin:0;color:#e3d6bc}
@media print{@page{size:auto;margin:0}body{background:white;margin:0}.tools{display:none!important}.receipt{margin:0 auto;padding:2mm 1mm;box-shadow:none;max-width:none;width:72mm}.receipt.narrow{width:48mm}.detail,table tr{break-inside:avoid}.brand,.subtitle{break-after:avoid}.divider{break-after:avoid}}
</style></head><body><div class="tools"><label for="paper-size">Paper width</label><select id="paper-size"><option value="80">80 mm</option><option value="58">58 mm</option></select><button id="print" type="button">Print bill</button><p>Choose your thermal printer and matching paper width in the print dialog.</p></div><main class="receipt" id="receipt">
<h1 class="brand">Thamizhisai Food Court</h1><p class="subtitle">${label}</p><div class="divider"></div>
<div class="detail"><span>Order #</span><strong>${id}</strong></div>
${paymentId?'<div class="detail"><span>Payment ref.</span><strong>#'+paymentId+'</strong></div>':''}
<div class="detail"><span>${paymentCopy?'Recorded at':'Order date'}</span><span>${escapeHtml(receiptDate(record.created_at))}</span></div>
<div class="detail"><span>Service</span><span>${escapeHtml(fulfillment)}</span></div>
<div class="detail"><span>Customer</span><span>${escapeHtml(record.customer_name||'Guest')}</span></div>
${paid?'<div class="detail"><span>Payment</span><span>'+escapeHtml(record.payment_method||'Not recorded')+'</span></div>':''}
<div class="divider"></div>${items}<div class="divider"></div>
<div class="detail"><span>Subtotal</span><span>₹${receiptMoney(subtotal)}</span></div>
<div class="detail"><span>GST (5%)</span><span>₹${receiptMoney(gst)}</span></div>
<div class="divider"></div><div class="detail total"><span>Total</span><span>₹${receiptMoney(total)}</span></div>
<div class="divider"></div><p class="footer">Thank you for dining with us.<br>Thamizhisai Food Court</p>
</main><script>
document.getElementById('paper-size').addEventListener('change',function(){document.getElementById('receipt').classList.toggle('narrow',this.value==='58')});
document.getElementById('print').addEventListener('click',function(){window.print()});
</script></body></html>`;
}
function openReceipt(record,paymentCopy) {
    try {
        const html=buildReceipt(record,paymentCopy);
        const preview=window.open('','','width=480,height=760');
        if(!preview){alert('Allow pop-ups to open the bill preview.');return;}
        preview.document.open();
        preview.document.write(html);
        preview.document.close();
        preview.opener=null;
    } catch(error) {alert(error.message||'Could not prepare receipt.');}
}
function printBill(order){openReceipt(order,false);}
function printPaymentBill(payment){openReceipt(payment,true);}
