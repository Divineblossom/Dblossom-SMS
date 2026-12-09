const{admin,userFrom}=require("./_supabase");
const json=(s,b)=>({statusCode:s,headers:{"content-type":"application/json","cache-control":"no-store"},body:JSON.stringify(b)});
async function grantVerifiedPayment(db,p,t){
  const meta=t.metadata&&typeof t.metadata==="object"?t.metadata:{};
  if(meta.student_id&&String(meta.student_id)!==String(p.student_id))throw Error("Verified transaction student metadata does not match.");
  if(meta.term_id&&String(meta.term_id)!==String(p.term_id))throw Error("Verified transaction term metadata does not match.");
  if(meta.purpose&&meta.purpose!=="result_access")throw Error("Transaction purpose does not match.");
  const update={status:"success",paystack_status:"success",paid_at:t.paid_at||new Date().toISOString(),payer_name:String(meta.payer_name||p.payer_name||"").trim()||null,payer_email:String(meta.payer_email||p.payer_email||"").trim()||null};
  const{error:ue}=await db.from("result_access_payments").update(update).eq("id",p.id);
  if(ue)throw ue;
  const{data:existing,error:ge}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();
  if(ge)throw ge;
  if(!existing){
    const{error:ie}=await db.from("result_access_grants").insert({student_id:p.student_id,term_id:p.term_id,payment_id:p.id});
    if(ie){
      // A concurrent webhook/return verification may have inserted the same grant.
      const{data:after,error:ae}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();
      if(ae||!after)throw ie;
    }
  }
}
exports.handler=async event=>{
 try{
  const user=await userFrom(event),ref=String(event.queryStringParameters?.reference||"").trim();
  if(!user||!ref)return json(400,{error:"Session and payment reference are required."});
  const db=admin();
  const{data:profile,error:profileError}=await db.from("profiles").select("role").eq("id",user.id).maybeSingle();
  if(profileError)throw profileError;
  const role=String(profile?.role||"");
  if(!["student","parent"].includes(role))return json(403,{error:"Only a student or parent can verify result payment."});
  const{data:p,error:pe}=await db.from("result_access_payments").select("id,student_id,term_id,amount_kobo,currency,status,payer_name,payer_email").eq("reference",ref).maybeSingle();
  if(pe)throw pe;
  if(!p||Number(p.amount_kobo)!==100000||p.currency!=="NGN")return json(403,{error:"Invalid result payment."});
  if(role==="student"){
    const{data:rows,error}=await db.from("students").select("id").eq("profile_id",user.id);
    if(error)throw error;
    if(!(rows||[]).some(s=>s.id===p.student_id))return json(403,{error:"This payment does not belong to the signed-in student."});
  }else{
    const{data:parent,error}=await db.from("parent_profiles").select("id").eq("profile_id",user.id).maybeSingle();
    if(error)throw error;
    const{data:link,error:le}=parent?await db.from("parent_student_links").select("student_id").eq("parent_id",parent.id).eq("student_id",p.student_id).maybeSingle():{data:null,error:null};
    if(le)throw le;
    if(!link)return json(403,{error:"You are not linked to this student."});
  }
  if(p.status==="success"){
    const{data:existing,error}=await db.from("result_access_grants").select("id").eq("student_id",p.student_id).eq("term_id",p.term_id).maybeSingle();
    if(error)throw error;
    if(existing)return json(200,{data:{verified:true}});
  }
  const secret=process.env.PAYSTACK_SECRET_KEY;
  if(!secret)return json(503,{error:"Payment verification is not configured."});
  const response=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(ref),{headers:{Authorization:"Bearer "+secret}});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||payload.status!==true||!payload.data)return json(502,{error:"Paystack verification is temporarily unavailable. Please retry; do not pay again."});
  const t=payload.data;
  const success=t.status==="success"&&String(t.reference||"")===ref&&Number(t.amount)===Number(p.amount_kobo)&&String(t.currency||"")===p.currency&&(!t.domain||t.domain==="live");
  if(!success){
    const status=String(t.status||"verification_failed");
    if(["failed","abandoned","reversed"].includes(status)){
      const{error}=await db.from("result_access_payments").update({status:"failed",paystack_status:status}).eq("id",p.id);
      if(error)throw error;
    }else{
      const{error}=await db.from("result_access_payments").update({paystack_status:status}).eq("id",p.id);
      if(error)throw error;
    }
    return json(["failed","abandoned","reversed"].includes(status)?400:202,{data:{verified:false,pending:true},error:status==="failed"?"Paystack has not confirmed a successful payment.":undefined});
  }
  await grantVerifiedPayment(db,p,t);
  return json(200,{data:{verified:true}});
 }catch(e){console.error("paystack-verify",e);return json(500,{error:"Unable to verify payment."})}
};