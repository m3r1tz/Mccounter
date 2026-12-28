import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") || "";
const privateKey = Deno.env.get("VAPID_PRIVATE_KEY") || "";
const hookSecret = Deno.env.get("PUSH_WEBHOOK_SECRET") || "";
const subject = Deno.env.get("VAPID_SUBJECT") || "";
const origin = "https://m3r1tz.github.io";
const headers = { "Content-Type":"application/json", "Access-Control-Allow-Origin":origin, "Access-Control-Allow-Headers":"content-type,apikey,authorization", "Access-Control-Allow-Methods":"GET, POST, OPTIONS", "Vary":"Origin" };
const reply = (data: unknown, status=200) => new Response(JSON.stringify(data), {status,headers});
function validSubscription(s: any) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === "https:" && !u.port && !u.username && !u.password &&
      u.hostname.endsWith(".push.apple.com") &&
      typeof s.keys?.p256dh === "string" && /^[A-Za-z0-9_-]{80,100}$/.test(s.keys.p256dh) &&
      typeof s.keys?.auth === "string" && /^[A-Za-z0-9_-]{20,30}$/.test(s.keys.auth) &&
      s.endpoint.length < 2048;
  } catch { return false; }
}
const b64url = (bytes: Uint8Array) => btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const enc = (value: string) => b64url(new TextEncoder().encode(value));
async function sendAndroid(event: any, id: number, sport: string) {
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT");
  if (!raw) return;
  const {data:existing,error:lookup} = await db.from("match_push_android_deliveries").select("event_id").eq("event_id",id).maybeSingle();
  if (lookup) throw lookup;
  if (existing) return;
  const account = JSON.parse(raw);
  const now = Math.floor(Date.now()/1000);
  const unsigned = enc(JSON.stringify({alg:"RS256",typ:"JWT"}))+"."+enc(JSON.stringify({iss:account.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600}));
  const pem = account.private_key.replace(/-----[^-]+-----/g,"").replace(/\s/g,"");
  const key = await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+b64url(new Uint8Array(signature))})});
  if (!tokenResponse.ok) throw new Error("FCM OAuth failed");
  const {access_token} = await tokenResponse.json();
  const response = await fetch("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(account.project_id)+"/messages:send",{method:"POST",headers:{Authorization:"Bearer "+access_token,"Content-Type":"application/json"},body:JSON.stringify({message:{topic:"match_counter_wins",notification:{title:"Neuer Sieg",body:event.player_name+" hat bei "+sport+" gewonnen."},android:{notification:{channel_id:"match_wins"}},data:{event_id:String(id)}}})});
  if (!response.ok) throw new Error("FCM send failed");
  const {error} = await db.from("match_push_android_deliveries").upsert({event_id:id});
  if (error) throw error;
}
Deno.serve(async req => {
  if(req.method === "OPTIONS") return new Response(null,{status:204,headers});
  if(req.method === "GET") return reply({publicKey},publicKey ? 200 : 503);
  if(req.method !== "POST") return reply({error:"Method not allowed"},405);
  try {
    const raw = await req.text();
    if(raw.length > 8192) return reply({error:"Too large"},413);
    const body = JSON.parse(raw);
    if(body.action === "subscribe" || body.action === "unsubscribe") {
      const s = body.subscription;
      if(!validSubscription(s)) return reply({error:"Invalid subscription"},400);
      if(body.action === "subscribe") {
        const {error} = await db.from("match_push_subscriptions").upsert({endpoint:s.endpoint,p256dh:s.keys.p256dh,auth:s.keys.auth},{onConflict:"endpoint"});
        if(error) throw error;
      } else {
        const {error} = await db.from("match_push_subscriptions").delete().eq("endpoint",s.endpoint).eq("p256dh",s.keys.p256dh).eq("auth",s.keys.auth);
        if(error) throw error;
      }
      return reply({ok:true});
    }
    if(!hookSecret || req.headers.get("x-push-secret") !== hookSecret) return reply({error:"Unauthorized"},401);
    if(!publicKey || !privateKey || !subject) return reply({error:"Push not configured"},503);
    const id = body.record?.id ?? body.event_id;
    if(!Number.isSafeInteger(Number(id)) || Number(id)<1) return reply({error:"Invalid event"},400);
    const {data:event,error:eventError} = await db.from("match_push_events").select("*").eq("id",id).single();
    if(eventError || !event) return reply({error:"Event not found"},404);
    const {data:subs,error:subError} = await db.from("match_push_subscriptions").select("*");
    if(subError) throw subError;
    const {data:done,error:doneError} = await db.from("match_push_deliveries").select("subscription_id").eq("event_id",id);
    if(doneError) throw doneError;
    const delivered = new Set((done||[]).map(x=>x.subscription_id));
    webpush.setVapidDetails(subject,publicKey,privateKey);
    const sport = ({bowling:"Bowling",kicker:"Tischkicker",siege:"Dart"} as Record<string,string>)[event.sport] || event.sport;
    let androidFailed = false;
    try { await sendAndroid(event, Number(id), sport); } catch { androidFailed = true; }
    const payload = JSON.stringify({title:"🏆 Neuer Sieg",body:event.player_name+" hat bei "+sport+" gewonnen.",url:"/Mccounter/",tag:"win-"+id});
    let failed = 0;
    for(const sub of (subs||[]).filter(s=>!delivered.has(s.id))) {
      try {
        await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},payload,{TTL:3600,timeout:10000});
        const {error} = await db.from("match_push_deliveries").upsert({event_id:id,subscription_id:sub.id});
        if(error) throw error;
      } catch(err: any) {
        if(err.statusCode === 404 || err.statusCode === 410) {
          await db.from("match_push_subscriptions").delete().eq("id",sub.id);
        } else { failed++; }
      }
    }
    return reply({ok:failed===0 && !androidFailed,failed,androidFailed},failed || androidFailed ? 502 : 200);
  } catch { return reply({error:"Push operation failed"},500); }
});
