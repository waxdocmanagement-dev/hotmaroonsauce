const answers = {
  heat: {text:"The Geechee, Quilombo and The Carib are each listed in Hot and Mild.", href:"/shop", label:"Explore the sauces"},
  bundle: {text:"The shop lists All Three Hot, All Three Mild and an All Six Hot and Mild bundle.", href:"/bundles", label:"View bundles"},
  campaign: {text:"The campaign page shows the currently configured seasonal promotion.", href:"/sale/black-friday", label:"See the campaign"},
  pairing: {text:"Try The Geechee with grilled steak, Quilombo with chargrilled chicken, or The Carib with grilled seafood. Start with Mild for a gentler heat.", href:"/#pairings", label:"See serving ideas"},
  order: {text:"Use your order reference to check the payment status of a sandbox order.", href:"/track-order", label:"Check an order"},
  contact: {text:"For shipping policies, product label questions or help with an existing purchase, contact Hot Maroon Sauce.", href:"mailto:sales@hotmaroonsauce.com", label:"Email support"}
};

export async function support(request,env,action) {
  const reply = (data,status = 200) => Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
  if (request.method !== "POST") return reply({error:"Method not allowed."},405);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply({error:"Invalid origin."},403);
  const reader = request.body?.getReader();
  if (!reader) return reply({error:"Missing request body."},400);
  let bytes = 0;
  let body = "";
  const decoder = new TextDecoder();
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 2048) {
      await reader.cancel();
      return reply({error:"Request too large."},413);
    }
    body += decoder.decode(value,{stream:true});
  }
  let input;
  try { input = JSON.parse(body + decoder.decode()); }
  catch { return reply({error:"Invalid request."},400); }
  if (action === "newsletter") {
    const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({error:"Enter a valid email address."},400);
    if (!env.DB) return reply({error:"Newsletter signup is unavailable."},503);
    await env.DB.prepare("INSERT INTO newsletter_subscriptions VALUES (?,?) ON CONFLICT DO NOTHING").bind(email,Date.now()).run();
    return reply({message:"You’re on the newsletter list."});
  }
  const question = typeof input?.question === "string" ? input.question.trim() : "";
  if (!question || question.length > 250) return reply({error:"Enter a question up to 250 characters."},400);
  const clean = question.toLowerCase();
  let intent = /order|track/.test(clean) ? "order" :
    /sale|discount|black friday|coupon/.test(clean) ? "campaign" :
    /bundle|gift/.test(clean) ? "bundle" :
    /pair|steak|chicken|seafood|cook|serve/.test(clean) ? "pairing" :
    /hot|mild|heat|flavor|sauce/.test(clean) ? "heat" : "contact";
  if (env.AI && env.AI_MODEL && env.SUPPORT_LIMITER) {
    const allowed = await env.SUPPORT_LIMITER.limit({key:request.headers.get("CF-Connecting-IP") || "preview"});
    if (allowed.success) {
      try {
        const result = await env.AI.run(env.AI_MODEL,{messages:[
          {role:"system",content:"Classify the customer support question. Output only one word: heat, bundle, campaign, order, pairing, contact."},
          {role:"user",content:question}
        ],max_tokens:12});
        const category = result.response?.trim().toLowerCase();
        if (Object.hasOwn(answers,category)) intent = category;
      } catch {}
    }
  }
  return reply(answers[intent]);
}
