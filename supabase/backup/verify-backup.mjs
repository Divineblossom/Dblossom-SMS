// Verify restored table counts against BACKUP_MANIFEST.json.
// SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node verify-backup.mjs <backup-root>
const fs=require("node:fs"),path=require("node:path");
const {createClient}=require("@supabase/supabase-js");
const root=path.resolve(process.argv[2]||".");
const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!key){console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your local environment.");process.exit(1);}
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
(async()=>{const manifest=JSON.parse(fs.readFileSync(path.join(root,"BACKUP_MANIFEST.json"),"utf8"));let failed=0;
for(const item of manifest.database.tables||[]){if(item.status!=="exported")continue;const{count,error}=await db.from(item.table).select("*",{count:"exact",head:true});if(error||Number(count)!==Number(item.rows)){failed++;console.error(item.table+": expected "+item.rows+", destination "+(count??"unavailable")+" "+(error?.message||""));}else console.log(item.table+": OK ("+count+")");}
if(failed){console.error("Verification failed for "+failed+" table(s).");process.exitCode=1;}else console.log("All exported table row counts match the backup manifest. Verify Storage object counts separately using STORAGE_INVENTORY.json.");})().catch(e=>{console.error(e);process.exit(1);});