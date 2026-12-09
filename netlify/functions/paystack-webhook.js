const crypto=require("crypto");
const{admin}=require("./_supabase");
const json=(statusCode,body)=>({statusCode,headers:{"content-type":"application/json","cache-control":"no-store"},body:JSON.stringify(body)});
function safeEqualHex(a,b){return typeof a==="string"&&typeof b==="string"&&a.length===b.length&&/^[a-f0-9]+$/i.test(a)&&crypto.timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"))}
function validSignature(event,raw){
 const headers=event.headers||{},signature=headers["paystack-signature"]||headers["Paystack-Signature"],signingSecret=process.env.PAYSTACK_WEBHOOK_SECRET;
 if(signature&&signingSecret){
  const parts=String(signature).split(","),timePart=parts.find(x=>x.trim().startsWith("t="))?.trim().slice(2),versions=parts.filter(x=>x.trim().startsWith("v1=")).map(x=>x.trim().slice(3)),timestamp=Number(timePart);
  if(!Number.isFinite(timestamp)||Math.abs(Date.now()/1000-timestamp)>300)return false;
  const expected=crypto.createHmac("sha512",signingSecret).update(String(timestamp)+"."+raw).digest("hex");
  return versions.some(v=>safeEqualHex(v.includes(":")?v.slice(v.indexOf(":")+1):v,expected));
 }
 const legacy=headers["x-paystack-signature"]||headers["X-Paystack-Signature"],secret=process.env.PAYSTACK_SECRET_KEY;
 if(!legacy||!secret)return false;
 return safeEqualHex(String(legacy),crypto.createHmac("sha512",secret).update(raw).digest("hex"));
}
exports.handler=async event=>{
 try{
  if(event.httpMethod!=="POST")return json(405,{error:"Method not allowed."});
  const raw=event.body||"";
  if(!validSignature(event,raw))return json(401,{error:"Invalid webhook signature."});
  const payload=JSON.parse(raw||"{}");
  if(payload.event!=="charge.success")return json(200,{ok:true});
  const t=payload.data||{},reference=String(t.reference||"").trim();
  if(!reference)return json(200,{ok:true});
  const db=admin();
  const{data:p,error:pe}=await db.from("result_access_payments").select("id,student_id,term_id,status,amount_kobo,currency,payer_name,payer_email").eq("reference",reference).maybeSingle();
  if(pe)throw pe;
  if(!p)return json(200,{ok:true});
  if(Number(p.amount_kobo)!==Number(t.amount)||p.currency!==String(t.currency||"")||String(t.status)!=="success"||(t.domain&&t.domain!=="live"))return json(200,{ok:true});
  const meta=t.metadata&&typeof t.metadata==="object"?t.metadata:{};
  if(meta.student_id&&String(meta.student_id)!==String(p.student_id))return json(200,{ok:true});
  if(meta.term_id&&String(meta.term_id)!==String(p.term_id))return json(200,{ok:true});
  if(meta.purpose&&meta.purpose!=="result_access")return json(200,{ok:true});
  const{error:ue}=await db.from("result_access_payments").update({status:"success",paystack_status:"success",paid_at:t.paid_at||new Date().toISOString(),payer_name:String(meta.payer_name||p.payer_name||"").trim()||null,payer_email:String(meta.payer_email||p.payer_email||"").trim()||null}).eq("id",p.id);
  if(ue)throw ue;
  const{data:grant,error:ge}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();
  if(ge)throw ge;
  if(!grant){
   const{error:ie}=await db.from("result_access_grants").insert({student_id:p.student_id,term_id:p.term_id,payment_id:p.id});
   if(ie){const{data:after,error:ae}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();if(ae||!after)throw ie}
  }
  return json(200,{ok:true});
 }catch(e){console.error("paystack-webhook",e);return json(500,{error:"Webhook processing failed."})}
};