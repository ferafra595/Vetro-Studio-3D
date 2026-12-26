// Stripe Sandbox integration. No live key, live event or existing tenant can enter this flow.
import {commercialPlans} from './entitlements.js';
import {TRIAL_PLAN,accessReady} from './access-lifecycle.js';
export const stripeChoices=Object.freeze([
 {plan:'essential',interval:'month',price:'price_1UqbMQCvwrMhf4U7ZWKk2cNj',amount:4900},
 {plan:'essential',interval:'year',price:'price_1UqbRHCvwrMhf4U7kzSkQj8n',amount:49000},
 {plan:'professional-v2',interval:'month',price:'price_1UqbO1CvwrMhf4U73DqZ5MeQ',amount:9900},
 {plan:'professional-v2',interval:'year',price:'price_1UqbQuCvwrMhf4U7Gm58TbyO',amount:99000},
 {plan:'enterprise-v2',interval:'month',price:'price_1UqbOeCvwrMhf4U7mJWqLPMW',amount:14900},
 {plan:'enterprise-v2',interval:'year',price:'price_1UqbQDCvwrMhf4U7492x6SYW',amount:149000}
]);
const dbSchema=[
 "CREATE TABLE IF NOT EXISTS vs_stripe_sandbox(tenant_id TEXT PRIMARY KEY,checkout_key TEXT UNIQUE,price_id TEXT,session_id TEXT UNIQUE,subscription_id TEXT UNIQUE,customer_id TEXT,checkout_url TEXT,checkout_status TEXT NOT NULL DEFAULT 'none',billing_status TEXT NOT NULL DEFAULT 'none',period_end TEXT,invoice_id TEXT,invoice_paid INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,FOREIGN KEY(tenant_id) REFERENCES tenants(id))",
 "CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_events(id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,event_type TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_paid(tenant_id TEXT PRIMARY KEY,subscription_id TEXT NOT NULL,price_id TEXT NOT NULL,period_end TEXT NOT NULL,invoice_id TEXT NOT NULL,cancel_at_end INTEGER NOT NULL DEFAULT 0)",
 "CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_invoices(invoice_id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,subscription_id TEXT NOT NULL,price_id TEXT NOT NULL,period_end TEXT NOT NULL,amount INTEGER NOT NULL,recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_archive(subscription_id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,price_id TEXT,period_end TEXT,invoice_id TEXT,invoice_paid INTEGER NOT NULL,archived_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
 "CREATE TABLE IF NOT EXISTS vs_stripe_sandbox_config(name TEXT PRIMARY KEY,value TEXT NOT NULL)"
];
const ready=new WeakMap(),enc=new TextEncoder(),iso=()=>new Date().toISOString();
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store'}});
const fail=(status,error)=>json({error},status);
export async function stripeReady(db){if(!ready.has(db))ready.set(db,db.batch(dbSchema.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));await ready.get(db)}
export const stripeConfigured=env=>/^((sk|rk)_test_)[A-Za-z0-9_]+$/.test(String(env.STRIPE_TEST_SECRET_KEY||''))&&/^whsec_[A-Za-z0-9_]+$/.test(String(env.STRIPE_TEST_WEBHOOK_SECRET||''));
export async function sandboxTenant(db,id){await stripeReady(db);return db.prepare('SELECT * FROM vs_stripe_sandbox WHERE tenant_id=?').bind(id).first()}
const stripeId=(s,p)=>typeof s==='string'&&s.startsWith(p)&&/^[A-Za-z0-9_]+$/.test(s);
const choiceFor=(plan,interval)=>stripeChoices.find(c=>c.plan===plan&&c.interval===interval);
const choiceByPrice=price=>stripeChoices.find(c=>c.price===price);
const productFor=plan=>commercialPlans.find(p=>p.id===plan);
const publicOrigin='https://vetro-studio-3d.pages.dev';
function safeStripeURL(value,kind){
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname===(kind==='portal'?'billing.stripe.com':'checkout.stripe.com')?u.href:null}catch{return null}
}
async function stripe(env,path,{method='GET',fields={},key}={}){
 if(!stripeConfigured(env))throw Error('Stripe Sandbox non configurato');
 const headers={Authorization:'Bearer '+env.STRIPE_TEST_SECRET_KEY,'Stripe-Version':'2025-04-30.basil'};
 if(method==='POST')headers['Content-Type']='application/x-www-form-urlencoded';if(key)headers['Idempotency-Key']=key;
 const response=await fetch('https://api.stripe.com/v1/'+path,{method,headers,body:method==='POST'?new URLSearchParams(fields):undefined,signal:AbortSignal.timeout(15000)});
 const data=await response.json().catch(()=>({}));if(!response.ok){
  // Expose only bounded Stripe identifiers, never payloads, credentials or URLs.
  const safe=v=>typeof v==='string'&&/^[A-Za-z0-9_\[\].-]{1,120}$/.test(v)?v:null;
  const type=safe(data?.error?.type),code=safe(data?.error?.code),param=safe(data?.error?.param),requestId=safe(response.headers.get('request-id'));
  const detail=[code,param,requestId].filter(Boolean).join(' · ');
  const error=new Error('Stripe ha rifiutato la richiesta ('+response.status+')'+(detail?' · '+detail:''));
  error.stripeStatus=response.status;error.stripeType=type;
  throw error;
 }
 return data;
}
function validatePrice(price,c){
 return price?.id===c.price&&price.livemode===false&&price.active===true&&price.currency==='eur'&&price.unit_amount===c.amount&&price.type==='recurring'&&price.recurring?.interval===c.interval&&price.recurring?.interval_count===1&&price.recurring?.usage_type==='licensed'&&price.tax_behavior!=='inclusive';
}
async function checkPrice(env,c){const p=await stripe(env,'prices/'+c.price);if(!validatePrice(p,c))throw Error('Prezzo non corrispondente a '+productFor(c.plan).name+' '+(c.interval==='month'?'mensile':'annuale')+' ('+(c.amount/100)+' EUR, ricorrente, sandbox, IVA esclusa).');return p}
const terminal=s=>['canceled','incomplete_expired'].includes(s);
async function paidState(db,row,company){
 const saved=await db.prepare('SELECT * FROM vs_stripe_sandbox_paid WHERE tenant_id=? AND subscription_id=?').bind(row.tenant_id,row.subscription_id).first();
 if(saved)return saved;
 // Compatibility for payments verified before the entitlement ledger existed.
 if(!row.subscription_id||!row.invoice_id||!row.period_end||row.billing_status!=='active'||choiceByPrice(row.price_id)?.plan!==company?.plan_id||row.period_end!==company?.ends_at)return null;
 return {tenant_id:row.tenant_id,subscription_id:row.subscription_id,price_id:row.price_id,period_end:row.period_end,invoice_id:row.invoice_id,cancel_at_end:0};
}
const RENEWAL_GRACE_MS=24*60*60*1000;
const graceDeadline=paid=>{const time=Date.parse(paid?.period_end);return Number.isFinite(time)?new Date(time+RENEWAL_GRACE_MS).toISOString():null};
function view(row,paid){
 const c=choiceByPrice(row.price_id),effective=choiceByPrice(paid?.price_id);
 const grace=row.billing_status==='renewal_processing'?graceDeadline(paid):null;
 const expired=grace&&Date.parse(grace)<=Date.now();
 return {tenant_id:row.tenant_id,plan:c?.plan||null,interval:c?.interval||null,paid_plan:effective?.plan||null,paid_interval:effective?.interval||null,paid_until:paid?.period_end||null,grace_until:grace,cancel_at_end:!!paid?.cancel_at_end,checkout_status:row.checkout_status,billing_status:expired?'renewal_expired':row.billing_status,period_end:row.period_end,invoice_paid:row.invoice_paid,updated_at:row.updated_at,hasSubscription:!!row.subscription_id,hasCustomer:!!row.customer_id,canCheckout:!row.subscription_id||terminal(row.billing_status)}
}
async function portalConfiguration(env){
 const db=env.DB,name='plans-v1';
 const cached=await db.prepare('SELECT value FROM vs_stripe_sandbox_config WHERE name=?').bind(name).first();
 if(stripeId(cached?.value,'bpc_'))return cached.value;
 const prices=await Promise.all(stripeChoices.map(async c=>({...c,product:(await checkPrice(env,c)).product})));
 const groups=new Map();
 for(const p of prices){if(!stripeId(p.product,'prod_'))throw Error('Prodotto Stripe non valido');if(!groups.has(p.product))groups.set(p.product,[]);groups.get(p.product).push(p)}
 if(groups.size!==3||[...groups.values()].some(ps=>ps.length!==2||ps[0].plan!==ps[1].plan))throw Error('Catalogo Stripe non coerente');
 const fields={name:'Vetro Studio Sandbox v1','features[invoice_history][enabled]':'true','features[payment_method_update][enabled]':'true','features[subscription_cancel][enabled]':'true','features[subscription_cancel][mode]':'at_period_end','features[subscription_update][enabled]':'true','features[subscription_update][default_allowed_updates][0]':'price','features[subscription_update][proration_behavior]':'always_invoice'};
 let i=0;for(const [product,ps] of groups){fields['features[subscription_update][products]['+i+'][product]']=product;ps.forEach((p,j)=>fields['features[subscription_update][products]['+i+'][prices]['+j+']']=p.price);i++}
 const config=await stripe(env,'billing_portal/configurations',{method:'POST',fields,key:'vs-sandbox-portal-plans-v1'});
 if(config.livemode!==false||config.active!==true||!stripeId(config.id,'bpc_'))throw Error('Configurazione portale non valida');
 await db.prepare('INSERT OR IGNORE INTO vs_stripe_sandbox_config(name,value) VALUES(?,?)').bind(name,config.id).run();
 return config.id;
}
function catalog(){return stripeChoices.map(c=>({plan:c.plan,name:productFor(c.plan).name,interval:c.interval,amount:c.amount,price:c.price}))}

export async function stripeSandboxAPI(req,env,u,staffRole){
 const p=new URL(req.url).pathname,m=req.method,db=env.DB;
 await stripeReady(db);
 if(p==='/api/billing/admin'&&m==='GET'){
  if(u.role!=='superadmin')return fail(403,'Non autorizzato');
  const rows=(await db.prepare("SELECT b.*,t.name,t.status,t.plan_id,t.ends_at FROM vs_stripe_sandbox b JOIN tenants t ON t.id=b.tenant_id ORDER BY b.updated_at DESC LIMIT 200").all()).results;
  const invoices=(await db.prepare("SELECT i.price_id,i.period_end,i.amount,i.recorded_at,t.name FROM vs_stripe_sandbox_invoices i JOIN vs_stripe_sandbox b ON b.tenant_id=i.tenant_id JOIN tenants t ON t.id=i.tenant_id ORDER BY i.recorded_at DESC,i.rowid DESC LIMIT 100").all()).results;
  return json({mode:'sandbox',configured:stripeConfigured(env),prices:catalog(),items:await Promise.all(rows.map(async r=>{const v=view(r,await paidState(db,r,r));return {...v,name:r.name,tenant_status:r.status==='active'&&v.billing_status==='renewal_expired'?'paused':r.status,active_plan:r.plan_id}})),invoices:invoices.map(i=>({...i,plan:choiceByPrice(i.price_id)?.plan,interval:choiceByPrice(i.price_id)?.interval}))})
 }
 if(p==='/api/billing/verify'&&m==='POST'){
  if(u.role!=='superadmin')return fail(403,'Non autorizzato');if(!stripeConfigured(env))return fail(503,'Configura i due segreti Stripe di test su Cloudflare.');
  const items=await Promise.all(stripeChoices.map(async c=>{try{await checkPrice(env,c);return {...c,ok:true}}catch(e){return {...c,ok:false,error:e.message}}}));
  return json({ok:items.every(c=>c.ok),items});
 }
 if(u.role!=='tenant'||staffRole!=='titolare')return fail(403,'Solo il titolare della vetreria di collaudo.');
 let row=await sandboxTenant(db,u.tenant_id);if(!row)return fail(403,'Pagamenti online non ancora attivi. Sandbox riservata alle vetrerie di collaudo.');
 if(p==='/api/billing/status'&&m==='GET'){
  const company=await db.prepare('SELECT plan_id,ends_at FROM tenants WHERE id=?').bind(row.tenant_id).first();
  const paid=await paidState(db,row,company),history=(await db.prepare('SELECT price_id,period_end,amount,recorded_at FROM vs_stripe_sandbox_invoices WHERE tenant_id=? ORDER BY recorded_at DESC,rowid DESC LIMIT 50').bind(row.tenant_id).all()).results;
  return json({mode:'sandbox',configured:stripeConfigured(env),prices:catalog(),...view(row,paid),history:history.map(h=>({plan:choiceByPrice(h.price_id)?.plan,interval:choiceByPrice(h.price_id)?.interval,period_end:h.period_end,amount:h.amount,recorded_at:h.recorded_at}))})
 }
 if(!stripeConfigured(env))return fail(503,'Stripe Sandbox non configurato');
 if(p==='/api/billing/checkout'&&m==='POST'){
  if(!['active','paused'].includes(u.tenant_status))return fail(403,'Accesso non disponibile');
  const body=await req.json().catch(()=>({})),c=choiceFor(body.plan,body.interval);
  if(!c)return fail(400,'Scegli un piano e una periodicità validi');
  if(row.subscription_id){
   if(!terminal(row.billing_status))return fail(409,'Abbonamento già creato: gestiscilo dal portale Stripe.');
   try{
    await checkPrice(env,c);
    const old=await stripe(env,'subscriptions/'+row.subscription_id);
    if(old.livemode!==false||old.id!==row.subscription_id||old.customer!==row.customer_id||!terminal(old.status))return fail(409,'Abbonamento precedente ancora in corso.');
    const result=await db.batch([
     db.prepare('INSERT OR IGNORE INTO vs_stripe_sandbox_archive(subscription_id,tenant_id,price_id,period_end,invoice_id,invoice_paid) SELECT subscription_id,tenant_id,price_id,period_end,invoice_id,invoice_paid FROM vs_stripe_sandbox WHERE tenant_id=? AND revision=? AND subscription_id=?').bind(row.tenant_id,row.revision,row.subscription_id),
     db.prepare("UPDATE vs_stripe_sandbox SET subscription_id=NULL,checkout_key=NULL,session_id=NULL,checkout_url=NULL,price_id=NULL,checkout_status='none',billing_status='none',period_end=NULL,invoice_id=NULL,invoice_paid=0,revision=revision+1,updated_at=? WHERE tenant_id=? AND revision=? AND subscription_id=?").bind(iso(),row.tenant_id,row.revision,row.subscription_id)
    ]);
    if(!result[1].meta.changes)return fail(409,'Aggiornamento concorrente, riprova.');
    row=await sandboxTenant(db,u.tenant_id);
   }catch(e){return fail(502,e.message)}
  }
  if(row.checkout_key&&!['expired','none'].includes(row.checkout_status)&&row.price_id!==c.price)return fail(409,'Completa o annulla la sessione di pagamento già aperta.');
  if(row.checkout_status==='open'&&row.checkout_url){
   return json({url:row.checkout_url});
  }
  let checkoutAttemptKey=null;
  try{
   await checkPrice(env,c);
   if(!row.checkout_key||['expired','none'].includes(row.checkout_status)){
    const key=crypto.randomUUID();
    await db.prepare("UPDATE vs_stripe_sandbox SET checkout_key=?,price_id=?,checkout_status='creating',session_id=NULL,checkout_url=NULL,revision=revision+1,updated_at=? WHERE tenant_id=? AND revision=? AND subscription_id IS NULL").bind(key,c.price,iso(),row.tenant_id,row.revision).run();
    row=await sandboxTenant(db,u.tenant_id);if(row.price_id!==c.price||row.subscription_id)return fail(409,'Checkout modificato nel frattempo');
   }
   const fields={mode:'subscription','line_items[0][price]':c.price,'line_items[0][quantity]':'1','payment_method_types[0]':'card','managed_payments[enabled]':'false',client_reference_id:row.tenant_id,success_url:publicOrigin+'/?billing=success',cancel_url:publicOrigin+'/?billing=cancel',...(row.customer_id?{customer:row.customer_id}:{customer_email:u.email}),'metadata[vs_sandbox_key]':row.checkout_key,'metadata[vs_tenant]':row.tenant_id,'subscription_data[metadata][vs_sandbox_key]':row.checkout_key,'subscription_data[metadata][vs_tenant]':row.tenant_id};
   // The old idempotency key may contain a cached Stripe 400 from Managed Payments.
   // Version the request key once; retries of this fixed request still share the same key.
   checkoutAttemptKey=row.checkout_key;
   const session=await stripe(env,'checkout/sessions',{method:'POST',fields,key:'vs-sandbox-v2-'+row.checkout_key});
   const url=safeStripeURL(session.url,'checkout');
   if(session.livemode!==false||session.mode!=='subscription'||session.client_reference_id!==row.tenant_id||!stripeId(session.id,'cs_test_')||!url)throw Error('Sessione Stripe Sandbox non valida');
   const saved=await db.prepare("UPDATE vs_stripe_sandbox SET session_id=?,checkout_url=?,checkout_status='open',updated_at=?,revision=revision+1 WHERE tenant_id=? AND checkout_key=? AND checkout_status IN ('creating','open') AND subscription_id IS NULL").bind(session.id,url,iso(),row.tenant_id,row.checkout_key).run();
   if(!saved.meta.changes)return fail(409,'Checkout già elaborato: aggiorna la pagina');
   return json({url});
  }catch(e){
   // A definite invalid request created no session. Allow a new attempt once
   // the issue is corrected; keep the key on ambiguous network/server errors.
   if(checkoutAttemptKey&&e.stripeStatus===400&&e.stripeType==='invalid_request_error'){
    await db.prepare("UPDATE vs_stripe_sandbox SET checkout_key=NULL,checkout_status='none',price_id=NULL,checkout_url=NULL,revision=revision+1,updated_at=? WHERE tenant_id=? AND checkout_key=? AND checkout_status='creating' AND session_id IS NULL AND subscription_id IS NULL").bind(iso(),row.tenant_id,checkoutAttemptKey).run();
   }
   return fail(502,e.message)
  }
 }
 if(p==='/api/billing/expire'&&m==='POST'){
  if(!row.session_id||row.subscription_id)return fail(409,'Nessuna sessione aperta da annullare');
  try{const s=await stripe(env,'checkout/sessions/'+row.session_id+'/expire',{method:'POST',key:'expire-'+row.checkout_key});if(s.livemode!==false||s.status!=='expired')throw Error('Sessione non scaduta');await db.prepare("UPDATE vs_stripe_sandbox SET checkout_status='expired',checkout_url=NULL,revision=revision+1,updated_at=? WHERE tenant_id=? AND session_id=? AND subscription_id IS NULL").bind(iso(),row.tenant_id,row.session_id).run();return json({ok:true})}catch(e){return fail(502,e.message)}
 }
 if(p==='/api/billing/portal'&&m==='POST'){
  if(!stripeId(row.customer_id,'cus_'))return fail(409,'Nessun cliente Stripe associato');
  try{const s=await stripe(env,'billing_portal/sessions',{method:'POST',fields:{customer:row.customer_id,configuration:await portalConfiguration(env),return_url:publicOrigin+'/?billing=portal'}});const url=safeStripeURL(s.url,'portal');if(s.livemode!==false||!url)throw Error('Portale Stripe Sandbox non valido');return json({url})}catch(e){return fail(502,e.message)}
 }
 return fail(404,'Endpoint sconosciuto');
}

export async function verifyStripeSignature(raw,header,secret,now=Date.now()){
 if(!header||!secret)return false;const fields=header.split(',').map(s=>s.trim().split('=')),t=fields.find(x=>x[0]==='t')?.[1],sigs=fields.filter(x=>x[0]==='v1').map(x=>x[1]);
 if(!/^\d+$/.test(t||'')||Math.abs(now/1000-Number(t))>300||!sigs.length)return false;
 const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 for(const sig of sigs){if(!/^[a-f0-9]{64}$/i.test(sig||''))continue;const bytes=Uint8Array.from(sig.match(/../g),s=>parseInt(s,16));if(await crypto.subtle.verify('HMAC',k,bytes,enc.encode(t+'.'+raw)))return true}
 return false;
}
const evtTypes=new Set(['checkout.session.completed','checkout.session.expired','customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','invoice.created','invoice.finalized','invoice.paid','invoice.payment_failed']);
function subFromInvoice(o){return o.parent?.subscription_details?.subscription||o.subscription||null}
function subIdOf(o,type){return type.startsWith('customer.subscription.')?o.id:type.startsWith('invoice.')?subFromInvoice(o):o.subscription}
export async function stripeWebhook(req,env){
 if(!stripeConfigured(env))return fail(503,'Stripe Sandbox non configurato');if(req.method!=='POST')return fail(405,'Metodo non supportato');
 const raw=await req.text();if(raw.length>1024*1024)return fail(413,'Payload troppo grande');
 if(!await verifyStripeSignature(raw,req.headers.get('stripe-signature'),env.STRIPE_TEST_WEBHOOK_SECRET))return fail(400,'Firma non valida');
 let evt;try{evt=JSON.parse(raw)}catch{return fail(400,'Evento non valido')}
 if(evt.livemode!==false)return fail(400,'Eventi live non ammessi');
 if(!evtTypes.has(evt.type))return json({ok:true,ignored:true});
 if(!stripeId(evt.id,'evt_')||!evt.data?.object)return fail(400,'Evento non valido');
 const db=env.DB;await stripeReady(db);await accessReady(db);const o=evt.data.object;
 if(await db.prepare('SELECT id FROM vs_stripe_sandbox_events WHERE id=?').bind(evt.id).first())return json({ok:true,duplicate:true});
 try{
  let row,subId=subIdOf(o,evt.type);
  if(evt.type.startsWith('checkout.session.')){
   if(!stripeId(o.id,'cs_test_'))return fail(400,'Sessione non test');
   row=await db.prepare('SELECT * FROM vs_stripe_sandbox WHERE session_id=?').bind(o.id).first();
   if(!row)return json({ok:true,ignored:true});
   const s=await stripe(env,'checkout/sessions/'+o.id);
   if(s.livemode!==false||s.id!==row.session_id||s.metadata?.vs_sandbox_key!==row.checkout_key||s.client_reference_id!==row.tenant_id)throw Error('Sessione non riconosciuta');
   if(evt.type==='checkout.session.expired'){
    if(s.status!=='expired'||row.subscription_id)return json({ok:true,ignored:true});
    await db.batch([db.prepare("UPDATE vs_stripe_sandbox SET checkout_status='expired',checkout_url=NULL,updated_at=?,revision=revision+1 WHERE tenant_id=? AND session_id=? AND subscription_id IS NULL").bind(iso(),row.tenant_id,s.id),db.prepare('INSERT OR IGNORE INTO vs_stripe_sandbox_events(id,tenant_id,event_type) VALUES(?,?,?)').bind(evt.id,row.tenant_id,evt.type)]);return json({ok:true});
   }
   if(s.status!=='complete'||s.mode!=='subscription')throw Error('Checkout non completato');subId=s.subscription;
  }
  if(!stripeId(subId,'sub_'))return json({ok:true,ignored:true});
  if(await db.prepare('SELECT subscription_id FROM vs_stripe_sandbox_archive WHERE subscription_id=?').bind(subId).first())return json({ok:true,ignored:true});
  // Resolve only by stored subscription or the unguessable locally registered checkout key.
  if(!row)row=await db.prepare('SELECT * FROM vs_stripe_sandbox WHERE subscription_id=?').bind(subId).first();
  if(!row&&evt.type.startsWith('customer.subscription.')&&typeof o.metadata?.vs_sandbox_key==='string')row=await db.prepare('SELECT * FROM vs_stripe_sandbox WHERE checkout_key=? AND tenant_id=?').bind(o.metadata.vs_sandbox_key,o.metadata.vs_tenant||'').first();
  const sub=await stripe(env,'subscriptions/'+subId+'?expand%5B%5D=latest_invoice');
  if(sub.livemode!==false||sub.id!==subId||!stripeId(sub.customer,'cus_'))throw Error('Abbonamento non test');
  if(!row&&typeof sub.metadata?.vs_sandbox_key==='string')row=await db.prepare('SELECT * FROM vs_stripe_sandbox WHERE checkout_key=? AND tenant_id=?').bind(sub.metadata.vs_sandbox_key,sub.metadata.vs_tenant||'').first();
  if(!row)return json({ok:true,ignored:true});
  if(row.checkout_key!==sub.metadata?.vs_sandbox_key||row.tenant_id!==sub.metadata?.vs_tenant||row.subscription_id&&row.subscription_id!==sub.id||row.customer_id&&row.customer_id!==sub.customer)throw Error('Abbonamento non associato');
  // On first link require an actual completed session from the registered Checkout.
  if(!row.subscription_id){
   if(!row.session_id)return fail(503,'Sessione non ancora registrata, riprovare');
   const s=await stripe(env,'checkout/sessions/'+row.session_id);
   if(s.livemode!==false||s.status!=='complete'||s.subscription!==sub.id||s.customer!==sub.customer||s.metadata?.vs_sandbox_key!==row.checkout_key) return fail(503,'Checkout in attesa di completamento');
  }
  const item=sub.items?.data?.length===1?sub.items.data[0]:null,c=choiceByPrice(item?.price?.id);
  if(!item||!c||item.quantity!==1||!validatePrice(item.price,c)||!row.subscription_id&&row.price_id!==c.price)throw Error('Prezzo o quantità non supportati');
  const end=Number(item.current_period_end||sub.current_period_end),period=Number.isSafeInteger(end)&&end>0&&end<253402300800?new Date(end*1000).toISOString():null,invoice=sub.latest_invoice;
  const company=await db.prepare('SELECT status,plan_id,ends_at FROM tenants WHERE id=?').bind(row.tenant_id).first();
  if(!company||company.status==='revoked'||company.status==='blocked')return json({ok:true,ignored:true});
  const previous=await paidState(db,row,company);
  const samePaid=previous?.price_id===c.price&&previous?.period_end===period&&previous?.invoice_id===invoice?.id;
  // A positive/zero matching invoice line proves the invoiced target price and
  // service period. Credits/proration may make amount_paid smaller than list price.
  let lines=invoice?.lines?.data||[];
  if(invoice?.lines?.has_more&&stripeId(invoice.id,'in_')){
   const all=await stripe(env,'invoices/'+invoice.id+'/lines?limit=100');
   if(all.has_more)throw Error('Fattura con troppe righe da verificare');
   lines=all.data||[];
  }
  const matchesLine=l=>{
   const price=l.pricing?.price_details?.price??l.price?.id;
   const owner=l.parent?.subscription_item_details?.subscription_item??l.subscription_item;
   return price===c.price&&Number(l.period?.end)===end&&Number(l.amount)>=0&&l.currency==='eur'&&(!owner||owner===item.id);
  };
  const matchingLine=lines.some(matchesLine);
  const invoiceOwned=stripeId(invoice?.id,'in_')&&invoice.livemode===false&&invoice.currency==='eur'&&(!invoice.customer||invoice.customer===sub.customer)&&(!subFromInvoice(invoice)||subFromInvoice(invoice)===sub.id);
  const invoiceValid=invoiceOwned&&invoice.status==='paid'&&Number.isSafeInteger(invoice.amount_paid)&&invoice.amount_paid>=0;
  const proof=!!samePaid||matchingLine&&(!row.subscription_id?invoice.amount_paid>=c.amount:invoice.id!==previous?.invoice_id);
  const paid=!!(sub.status==='active'&&invoiceValid&&proof&&period&&end*1000>Date.now());
  const keepPrevious=!!(!paid&&previous&&previous.price_id!==c.price&&Date.parse(previous.period_end)>Date.now()&&['active','past_due'].includes(sub.status)&&!terminal(row.billing_status));
  const paidBefore=!!previous||row.billing_status==='active'||!!row.period_end;
  // The access deadline may have a strictly bounded renewal grace; the paid
  // ledger and history never advance until the new invoice is actually paid.
  const graceUntil=graceDeadline(previous);
  const failedCurrent=(evt.type==='invoice.payment_failed'&&(!o.id||o.id===invoice?.id))||(row.billing_status==='past_due'&&row.invoice_id===invoice?.id);
  const pendingCycle=invoiceOwned&&invoice.id!==previous?.invoice_id&&invoice.billing_reason==='subscription_cycle'&&invoice.collection_method==='charge_automatically'&&invoice.auto_advance!==false&&['draft','open'].includes(invoice.status)&&lines.some(l=>matchesLine(l)&&Number(l.period?.start)*1000===Date.parse(previous?.period_end));
  // Stripe can advance the subscription just before its new invoice is visible.
  const cycleTransition=invoiceValid&&invoice.id===previous?.invoice_id&&Number(item.current_period_start)*1000===Date.parse(previous?.period_end);
  const ordinaryRenewal=!!(!paid&&previous&&previous.price_id===c.price&&c.plan===company.plan_id&&company.status==='active'&&['active','renewal_processing'].includes(row.billing_status)&&!previous.cancel_at_end&&!sub.cancel_at_period_end&&sub.status==='active'&&!failedCurrent&&(pendingCycle||cycleTransition)&&end*1000>Date.parse(previous.period_end)&&graceUntil&&Date.parse(graceUntil)>Date.now());
  const billingStatus=paid?'active':ordinaryRenewal?'renewal_processing':sub.status==='active'?(failedCurrent&&!keepPrevious?'past_due':'payment_pending'):String(sub.status||'unknown');
  // Compare-and-swap guards concurrent deliveries; Stripe retries HTTP 503.
  const statements=[db.prepare("UPDATE vs_stripe_sandbox SET subscription_id=?,customer_id=?,price_id=?,checkout_status='complete',checkout_url=NULL,billing_status=?,period_end=?,invoice_id=?,invoice_paid=?,revision=revision+1,updated_at=? WHERE tenant_id=? AND revision=? AND (subscription_id IS NULL OR subscription_id=?) AND EXISTS(SELECT 1 FROM tenants t WHERE t.id=vs_stripe_sandbox.tenant_id AND t.status IN ('active','paused'))").bind(sub.id,sub.customer,c.price,billingStatus,period,row.invoice_id===invoice?.id?row.invoice_id:invoice?.id||null,Number(invoice?.amount_paid)||0,iso(),row.tenant_id,row.revision,sub.id),
   db.prepare("INSERT OR IGNORE INTO vs_stripe_sandbox_events(id,tenant_id,event_type) SELECT ?,?,? WHERE changes()>0").bind(evt.id,row.tenant_id,evt.type)];
  // Only test-created tenants are affected. Never reactivate blocked/revoked access.
  const guard="EXISTS(SELECT 1 FROM vs_stripe_sandbox_events WHERE id=? AND tenant_id=?) AND EXISTS(SELECT 1 FROM vs_stripe_sandbox WHERE tenant_id=? AND revision=?)";
  const guardArgs=[evt.id,row.tenant_id,row.tenant_id,row.revision+1];
  if(previous){
   // Seed the ledger on the first update of an already paid legacy account.
   statements.push(db.prepare("INSERT OR IGNORE INTO vs_stripe_sandbox_paid(tenant_id,subscription_id,price_id,period_end,invoice_id,cancel_at_end) SELECT ?,?,?,?,?,? WHERE "+guard).bind(row.tenant_id,previous.subscription_id,previous.price_id,previous.period_end,previous.invoice_id,previous.cancel_at_end,...guardArgs));
   if(previous.invoice_id===row.invoice_id)statements.push(db.prepare("INSERT OR IGNORE INTO vs_stripe_sandbox_invoices(invoice_id,tenant_id,subscription_id,price_id,period_end,amount) SELECT ?,?,?,?,?,? WHERE "+guard).bind(previous.invoice_id,row.tenant_id,previous.subscription_id,previous.price_id,previous.period_end,row.invoice_paid,...guardArgs));
  }
  if(paid){
   statements.push(db.prepare("INSERT INTO vs_stripe_sandbox_paid(tenant_id,subscription_id,price_id,period_end,invoice_id,cancel_at_end) SELECT ?,?,?,?,?,? WHERE "+guard+" ON CONFLICT(tenant_id) DO UPDATE SET subscription_id=excluded.subscription_id,price_id=excluded.price_id,period_end=excluded.period_end,invoice_id=excluded.invoice_id,cancel_at_end=excluded.cancel_at_end").bind(row.tenant_id,sub.id,c.price,period,invoice.id,sub.cancel_at_period_end?1:0,...guardArgs));
   statements.push(db.prepare("INSERT OR IGNORE INTO vs_stripe_sandbox_invoices(invoice_id,tenant_id,subscription_id,price_id,period_end,amount) SELECT ?,?,?,?,?,? WHERE "+guard).bind(invoice.id,row.tenant_id,sub.id,c.price,period,invoice.amount_paid,...guardArgs));
   statements.push(db.prepare("UPDATE tenants SET plan_id=?,ends_at=?,status='active' WHERE id=? AND status IN ('active','paused') AND "+guard).bind(c.plan,period,row.tenant_id,...guardArgs));
   statements.push(db.prepare("UPDATE vs_access_trials SET converted_at=?,converted_plan=? WHERE tenant_id=? AND converted_at IS NULL AND changes()>0").bind(iso(),c.plan,row.tenant_id));
  }else if(ordinaryRenewal){
   // Anchor to the last paid period end, never to the latest webhook time.
   statements.push(db.prepare("UPDATE tenants SET ends_at=? WHERE id=? AND status='active' AND plan_id=? AND "+guard).bind(graceUntil,row.tenant_id,c.plan,...guardArgs));
  }else if(paidBefore&&company.plan_id!==TRIAL_PLAN){
   // A definite failure, cancellation, or unverified period removes any grace.
   // Preserve the prior paid plan on an unpaid plan change, but never its grace.
   const restore=previous&&choiceByPrice(previous.price_id)?.plan===company.plan_id?previous.period_end:null;
   statements.push(db.prepare("UPDATE tenants SET status=CASE WHEN ?=1 THEN status ELSE 'paused' END,ends_at=COALESCE(?,ends_at) WHERE id=? AND status IN ('active','paused') AND "+guard).bind(keepPrevious?1:0,restore,row.tenant_id,...guardArgs));
  }
  const result=await db.batch(statements);if(!result[0].meta.changes)return fail(503,'Aggiornamento concorrente, riprovare');
  return json({ok:true})
 }catch(e){console.warn('Stripe Sandbox webhook:',e.message);return fail(503,'Sincronizzazione Sandbox non riuscita; riprovare')}
}
