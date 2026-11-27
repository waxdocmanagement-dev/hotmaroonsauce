export async function sendOrderEmails(env) {
  if (!env.DB || !env.RESEND_API_KEY || !env.ACCOUNT_FROM_EMAIL || env.SEND_TEST_ORDER_EMAILS !== "true") return;
  const pending = await env.DB.prepare("SELECT order_id,recipient,attempts FROM email_outbox WHERE sent_at IS NULL AND attempts<10 AND available_at<=? ORDER BY available_at LIMIT 10")
    .bind(Date.now()).all();
  for (const row of pending.results) {
    let sent = false;
    try {
      const response = await fetch("https://api.resend.com/emails",{
        method:"POST",
        headers:{Authorization:"Bearer " + env.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"sandbox-order-" + row.order_id},
        body:JSON.stringify({from:env.ACCOUNT_FROM_EMAIL,to:[row.recipient],subject:"Hot Maroon Sauce test order confirmed",
          text:"Stripe confirmed your sandbox payment. Your test order reference is " + row.order_id + "."}),
        signal:AbortSignal.timeout(10000)
      });
      sent = response.ok;
    } catch {}
    await env.DB.prepare("UPDATE email_outbox SET sent_at=?, attempts=attempts+1, available_at=? WHERE order_id=? AND sent_at IS NULL")
      .bind(sent ? Date.now() : null,Date.now() + (row.attempts + 1)*300000,row.order_id).run();
  }
}
