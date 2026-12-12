// Run from an extracted DIVINE_BLOSSOM_BACKUP.zip directory:
// SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node restore-data.mjs <backup-root>
const fs=require("node:fs"),path=require("node:path");
const {createClient}=require("@supabase/supabase-js");
const root=path.resolve(process.argv[2]||".");
const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!url||!key){console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your local environment.");process.exit(1);}
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const priority=["profiles","classes","academic_sessions","terms","students","teachers","parent_profiles","subjects","parent_student_links","teacher_assignments","student_subject_assignments","student_subject_exclusions","results","attendance","student_promotions","admission_applications","announcements","assignments","lesson_plans","learning_materials","class_timetables","fee_categories","fee_invoices","fee_payments","fee_receipts","result_access_grants","result_access_payments","result_locks","parent_messages","parent_notifications","parent_calendar_events","contact_messages","events","gallery_images","audit_logs","bank_transfer_notifications","browser_push_subscriptions","staff_roles","staff_role_permissions","school_settings","system_backups","student_documents"];
(async()=>{const dir=path.join(root,"02_SUPABASE_RESTORE","database","tables");let failures=0;
const available=fs.readdirSync(dir).filter(x=>x.endsWith(".json")).map(x=>x.slice(0,-5));
const tables=[...priority.filter(x=>available.includes(x)),...available.filter(x=>!priority.includes(x)).sort()];
for(const table of tables){const file=path.join(dir,table+".json");const rows=JSON.parse(fs.readFileSync(file,"utf8"));if(!Array.isArray(rows)||!rows.length){console.log(table+": no rows");continue;}let tableFailed=false;
for(let i=0;i<rows.length;i+=100){const batch=rows.slice(i,i+100);const{error}=await db.from(table).upsert(batch);if(error){console.error(table+" batch "+i+": "+error.message);failures++;tableFailed=true;break;}}
if(!tableFailed)console.log(table+": "+rows.length+" rows restored");}
if(failures){console.error("Restore finished with "+failures+" table error(s). Review errors and restore in dependency order.");process.exitCode=1;}else console.log("Table data restore finished. Verify counts and relationships before reopening the application.");})().catch(e=>{console.error(e);process.exit(1);});