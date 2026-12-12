// Run from an extracted DIVINE_BLOSSOM_BACKUP.zip directory:
// SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node restore-storage.mjs <backup-root>
const fs=require("node:fs"),path=require("node:path");
const {createClient}=require("@supabase/supabase-js");
const root=path.resolve(process.argv[2]||".");
const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!key){console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your local environment.");process.exit(1);}
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
(async()=>{const inventory=JSON.parse(fs.readFileSync(path.join(root,"02_SUPABASE_RESTORE","storage","STORAGE_INVENTORY.json"),"utf8"));let failed=0;
for(const item of inventory){if(!item.archivePath||item.downloadError){failed++;console.error("Skipped unavailable file: "+item.bucket+"/"+item.path);continue;}
const file=path.join(root,...item.archivePath.split("/"));if(!fs.existsSync(file)){failed++;console.error("Missing archive file: "+item.archivePath);continue;}
const{error}=await db.storage.from(item.bucket).upload(item.path,fs.readFileSync(file),{upsert:true,contentType:item.metadata?.mimetype||undefined});if(error){failed++;console.error(item.bucket+"/"+item.path+": "+error.message);}else console.log("Restored "+item.bucket+"/"+item.path);}
if(failed){console.error("Storage restore has "+failed+" issue(s).");process.exitCode=1;}else console.log("Storage restore finished. Verify object counts and access policies.");})().catch(e=>{console.error(e);process.exit(1);});