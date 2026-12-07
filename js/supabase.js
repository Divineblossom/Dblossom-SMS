import {getConfig} from "./config.js";

let clientPromise;
let libraryPromise;

function loadSupabaseLibrary(){
  if(window.supabase?.createClient)return Promise.resolve(window.supabase);
  if(libraryPromise)return libraryPromise;

  const sources=[
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js",
    "https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js"
  ];

  libraryPromise=(async()=>{
    let lastError;
    for(const src of sources){
      try{
        await new Promise((resolve,reject)=>{
          const script=document.createElement("script");
          let settled=false;
          const finish=error=>{
            if(settled)return;
            settled=true;
            clearTimeout(timeout);
            if(error){script.remove();reject(error);}
            else resolve();
          };
          const timeout=setTimeout(()=>finish(new Error("Timed out loading the Supabase client library.")),12000);
          script.src=src;
          script.async=true;
          script.crossOrigin="anonymous";
          script.onload=()=>window.supabase?.createClient?finish():finish(new Error("Supabase library loaded without its client API."));
          script.onerror=()=>finish(new Error("Could not load the Supabase client library from "+new URL(src).hostname+"."));
          document.head.appendChild(script);
        });
        return window.supabase;
      }catch(error){
        lastError=error;
      }
    }
    throw lastError||new Error("Supabase client library is unavailable. Check your internet connection and reload.");
  })().catch(error=>{
    libraryPromise=null;
    throw error;
  });

  return libraryPromise;
}

export async function getSupabase(){
  if(!clientPromise){
    clientPromise=(async()=>{
      const [config,library]=await Promise.all([getConfig(),loadSupabaseLibrary()]);
      if(!config?.url||!config?.key)throw new Error("Supabase configuration is incomplete.");
      if(!library?.createClient)throw new Error("Supabase client library is unavailable.");
      return library.createClient(config.url,config.key,{
        auth:{
          persistSession:true,
          autoRefreshToken:true,
          detectSessionInUrl:true
        }
      });
    })().catch(error=>{
      clientPromise=null;
      throw error;
    });
  }
  return clientPromise;
}

export async function getSession(){
  const sb=await getSupabase();
  return (await sb.auth.getSession()).data.session;
}

export async function signOut(){
  const sb=await getSupabase();
  try{
    const{error}=await sb.auth.signOut({scope:"local"});
    if(error)console.warn("Portal local sign-out returned an error:",error.message);
  }finally{
    try{sessionStorage.removeItem("dblossom_student_record_id")}catch{}
    location.replace("/");
  }
}

export function esc(value){
  return String(value??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
}
