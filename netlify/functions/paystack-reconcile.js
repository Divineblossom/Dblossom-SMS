const{admin,userFrom}=require("./_supabase");
const json=(s,b)=>({statusCode:s,headers:{"content-type":"application/json","cache-control":"no-store"},body:JSON.stringify(b)});
exports.handler=async event=>{
 try{
  const user=await userFrom(event);if(!user)return json(401,{error:"Authentication required."});
  const db=admin(),{data:profile,error:pe}=await db.from("profiles").select("role").eq("id",user.id).maybeSingle();if(pe)throw pe;
  const role=String(profile?.role||"");if(!["student","parent"].includes(role))return json(403,{error:"Only students and parents can reconcile result payments."});
  let studentIds=[];
  if(role==="student"){const{data,error}=await db.from("students").select("id").eq("profile_id",user.id);if(error)throw error;studentIds=(data||[]).map(x=>x.id)}
  else{const{data:parent,error}=await db.from("parent_profiles").select("id").eq("profile_id",user.id).maybeSingle();if(error)throw error;if(parent){const{data,error:le}=await db.from("parent_student_links").select("student_id").eq("parent_id",parent.id);if(le)throw le;studentIds=(data||[]).map(x=>x.student_id)}}
  if(!studentIds.length)return json(200,{data:{checked:0,released:0}});
  const{data:payments,error}=await db.from("result_access_payments").select("id,student_id,term_id,reference,amount_kobo,currency,status,paystack_status,payer_name,payer_email").in("student_id",studentIds).in("status",["initialized","pending","failed","success"]).order("created_at",{ascending:false}).limit(50);if(error)throw error;
  const secret=process.env.PAYSTACK_SECRET_KEY;if(!secret)return json(503,{error:"Payment verification is not configured."});
  let released=0;
  for(const p of payments||[]){
   const candidate=["initialized","pending","success"].includes(String(p.status||""))||["success","authorization_expired"].includes(String(p.paystack_status||""));if(!candidate)continue;
   const{data:existingGrant,error:existingGrantError}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();if(existingGrantError)throw existingGrantError;if(existingGrant)continue;
   const response=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(p.reference),{headers:{Authorization:"Bearer "+secret}});
   const payload=await response.json().catch(()=>({})),t=payload.data||{};
   const meta=t.metadata&&typeof t.metadata==="object"?t.metadata:{};
   const valid=response.ok&&payload.status===true&&t.status==="success"&&String(t.reference||"")===String(p.reference)&&Number(t.amount)===Number(p.amount_kobo)&&String(t.currency||"")===String(p.currency)&&(!t.domain||t.domain==="live")&&(!meta.student_id||String(meta.student_id)===String(p.student_id))&&(!meta.term_id||String(meta.term_id)===String(p.term_id))&&(!meta.purpose||meta.purpose==="result_access");
   if(!valid)continue;
   const{error:ue}=await db.from("result_access_payments").update({status:"success",paystack_status:"success",paid_at:t.paid_at||new Date().toISOString(),payer_name:String(meta.payer_name||p.payer_name||"").trim()||null,payer_email:String(meta.payer_email||p.payer_email||"").trim()||null}).eq("id",p.id);if(ue)throw ue;
   const{data:grant,error:ge}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();if(ge)throw ge;
   if(!grant){const{error:ie}=await db.from("result_access_grants").insert({student_id:p.student_id,term_id:p.term_id,payment_id:p.id});if(ie){const{data:again,error:ae}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();if(ae||!again)throw ie}}
   released++;
  }
  return json(200,{data:{checked:(payments||[]).length,released}});
 }catch(e){console.error("paystack-reconcile",e);return json(500,{error:"Unable to reconcile successful payments."})}
};