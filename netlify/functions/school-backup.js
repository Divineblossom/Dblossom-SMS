const { admin, userFrom, isAdmin } = require("./_supabase");
const { deflateRawSync } = require("zlib");

const TABLES = ["profiles","classes","academic_sessions","terms","students","teachers","parent_profiles","parent_student_links","teacher_assignments","subjects","student_subject_assignments","student_subject_exclusions","results","attendance","student_promotions","admission_applications","announcements","assignments","lesson_plans","learning_materials","class_timetables","fee_categories","fee_invoices","fee_payments","fee_receipts","result_access_grants","result_access_payments","result_locks","parent_messages","parent_notifications","parent_calendar_events","contact_messages","events","gallery_images","audit_logs","bank_transfer_notifications","browser_push_subscriptions","staff_roles","staff_role_permissions","school_settings","system_backups","student_documents"];
const FALLBACK_BUCKETS=["student-passports","school-media","learning-materials"], MAX_ROWS=100000, MAX_FILES=3000, MAX_FILE=26*1024*1024, MAX_TOTAL=180*1024*1024;
const json=(statusCode,body)=>({statusCode,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"},body:JSON.stringify(body)});
const safe=v=>String(v||"record").normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,90)||"record";
const pretty=v=>Buffer.from(JSON.stringify(v,null,2)+"\n","utf8");
const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const label=v=>String(v||"").replace(/[_-]+/g," ").replace(/([a-z])([A-Z])/g,"$1 $2").replace(/\b\w/g,c=>c.toUpperCase());
const HIDDEN_HUMAN_FIELDS=/^(id|.*_id|.*Id|uuid|created_at|updated_at|deleted_at|created_by|updated_by|auth_user|user_id|metadata|raw|payload|bucket|storage_path)$/i;
const UUID_VALUE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function humanValue(v){
 if(v===null||v===undefined||v==="")return '<span class="empty">Not provided</span>';
 if(typeof v==="boolean")return v?"Yes":"No";
 if(typeof v==="number")return esc(v);
 if(typeof v==="string"){
  if(UUID_VALUE.test(v))return '<span class="empty">Available in secure system records</span>';
  if(/^https?:\/\/\S+$/i.test(v))return '<a href="'+esc(v)+'" target="_blank" rel="noopener">Open link</a>';
  if(/^(Students|Teachers|Parents)\/.+\/PROFILE\.html$/i.test(v))return '<a href="'+esc(v)+'">Open profile</a>';
  const d=new Date(v);if(/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(v)&&!Number.isNaN(d.getTime()))return esc(d.toLocaleString("en-GB",{dateStyle:"medium",timeStyle:v.includes("T")?"short":undefined}));
  return esc(v);
 }
 if(Array.isArray(v)){
  if(!v.length)return '<span class="empty">No records available</span>';
  if(v.every(x=>x===null||typeof x!=="object"))return '<ul>'+v.map(x=>'<li>'+humanValue(x)+'</li>').join("")+'</ul>';
  const clean=v.map(x=>x&&typeof x==="object"?Object.fromEntries(Object.entries(x).filter(([k])=>!HIDDEN_HUMAN_FIELDS.test(k))):{Value:x});
  const cols=[...new Set(clean.flatMap(x=>Object.keys(x)))];
  if(!cols.length)return '<span class="empty">No readable details available</span>';
  return '<div class="table-wrap"><table><thead><tr>'+cols.map(c=>'<th>'+esc(label(c))+'</th>').join("")+'</tr></thead><tbody>'+clean.map(row=>'<tr>'+cols.map(c=>'<td>'+humanValue(row[c])+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
 }
 if(typeof v==="object"){
  const fields=Object.entries(v).filter(([k])=>!HIDDEN_HUMAN_FIELDS.test(k));
  if(!fields.length)return '<span class="empty">No readable details available</span>';
  return '<dl>'+fields.map(([k,x])=>'<div class="field"><dt>'+esc(label(k))+'</dt><dd>'+humanValue(x)+'</dd></div>').join("")+'</dl>';
 }
 return esc(v);
}
function humanPage(title,value,school,photoPath){
 return Buffer.from('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>*{box-sizing:border-box}body{margin:0;background:#f3f6fb;color:#17243b;font:15px/1.55 Arial,sans-serif}.page{max-width:1100px;margin:32px auto;padding:0 18px}.top{background:#102b55;color:white;padding:24px 28px;border-radius:14px 14px 0 0}.top h1{margin:0 0 6px;font-size:25px}.top p{margin:0;color:#d7e4fa}.content{background:white;padding:24px 28px;border:1px solid #dce4ef;border-radius:0 0 14px 14px}.student-photo{display:flex;justify-content:center;margin:0 0 22px}.student-photo img{width:170px;height:200px;object-fit:cover;border:5px solid #edf3fa;border-radius:12px;box-shadow:0 4px 16px #102b5522}.field{padding:12px 0;border-bottom:1px solid #e8edf4}.field:last-child{border:0}dt{font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:.04em;color:#60718b;margin-bottom:4px}dd{margin:0;overflow-wrap:anywhere}.table-wrap{overflow-x:auto;margin:12px 0}table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:10px 12px;border:1px solid #e0e7f0;vertical-align:top}th{background:#edf3fa;color:#1c3558}tr:nth-child(even){background:#fafcff}ul{padding-left:22px}.empty{color:#8b96a8;font-style:italic}a{color:#1757a6;overflow-wrap:anywhere}.footer{color:#718096;font-size:12px;margin:18px 2px}@media print{body{background:white}.page{max-width:none;margin:0;padding:0}.top,.content{border-radius:0}.table-wrap{overflow:visible}a{color:inherit;text-decoration:none}}</style></head><body><main class="page"><header class="top"><h1>'+esc(title)+'</h1><p>'+esc(school||"Divine Blossom Model Private School")+'</p></header><section class="content">'+(photoPath?'<div class="student-photo"><img src="./'+esc(photoPath)+'" alt="Student photograph"></div>':"")+humanValue(value)+'</section><p class="footer">School records export • Open this file in any web browser. Use Print → Save as PDF for a printable copy.</p></main></body></html>',"utf8");
}
const addHuman=(targetEntries,name,title,value,photoPath)=>targetEntries.push({name:name.replace(/\.json$/i,".html"),data:humanPage(title,value,undefined,photoPath)});
const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[n]=c>>>0;}return t;})();
function crc32(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
function zip(entries){
 const local=[],central=[];let offset=0;
 for(const e of entries){const name=Buffer.from(e.name.replace(/\\/g,"/"),"utf8"),raw=Buffer.isBuffer(e.data)?e.data:Buffer.from(e.data||""),packed=deflateRawSync(raw,{level:6}),crc=crc32(raw),d=new Date(),yr=Math.max(1980,d.getFullYear()),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),dt=((yr-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt16LE(tm,10);h.writeUInt16LE(dt,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(name.length,26);local.push(h,name,packed);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt16LE(tm,12);c.writeUInt16LE(dt,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);central.push(c,name);offset+=h.length+name.length+packed.length;
 }
 const size=central.reduce((n,x)=>n+x.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,...central,end]);
}
async function rows(db,table){const out=[];for(let from=0;from<MAX_ROWS;from+=1000){const{data,error}=await db.from(table).select("*").range(from,Math.min(from+999,MAX_ROWS-1));if(error)throw new Error(table+": "+error.message);const batch=data||[];out.push(...batch);if(batch.length<1000)return out;}throw new Error(table+": safety limit of "+MAX_ROWS+" rows reached; export stopped to prevent truncation.");}
async function listFiles(db,bucket){const out=[],seen=new Set();async function walk(dir){if(out.length>=MAX_FILES)throw new Error("Storage file safety limit reached in "+bucket);if(seen.has(dir))return;seen.add(dir);for(let offset=0;offset<10000;offset+=100){const{data,error}=await db.storage.from(bucket).list(dir,{limit:100,offset,sortBy:{column:"name",order:"asc"}});if(error)throw new Error(bucket+"/"+dir+": "+error.message);const items=data||[];for(const x of items){if(x.id===null||(!x.metadata&&!x.id)){await walk(dir?dir+"/"+x.name:x.name);}else{out.push({bucket,path:dir?dir+"/"+x.name:x.name,metadata:x.metadata||{}});if(out.length>=MAX_FILES)throw new Error("Storage file safety limit reached in "+bucket);}}if(items.length<100)break;}}await walk("");return out;}
const related=(data,key,id)=>data.filter(x=>String(x[key]||"")===String(id));
const ext=p=>(String(p||"").match(/\.[a-z0-9]{2,8}$/i)||[])[0]||".bin";
const folder=(kind,row)=>"01_HUMAN_READABLE/"+kind+"/"+safe(row.full_name||row.name||row.email||"Unnamed "+kind.slice(0,-1))+(row.admission_number?"_"+safe(row.admission_number):"");
exports.handler=async event=>{
 try{
  if(event.httpMethod!=="GET")return json(405,{error:"Method not allowed."});
  const user=await userFrom(event);if(!await isAdmin(user))return json(401,{error:"Administrator session required."});
  const db=admin(),createdAt=new Date().toISOString(),entries=[],data={},tableStatus=[],storageStatus=[],warnings=[];
  let openapi=null;const url=String(process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL||"").replace(/\/+$/,""),key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(url&&key){try{const r=await fetch(url+"/rest/v1/",{headers:{apikey:key,Authorization:"Bearer "+key,Accept:"application/openapi+json"}});if(!r.ok)throw new Error("HTTP "+r.status);openapi=await r.json();}catch(e){warnings.push("OpenAPI schema could not be exported: "+e.message);}}
  const definitions=openapi?.definitions||openapi?.components?.schemas||{};
  const discoveredTables=Object.entries(definitions).filter(([,v])=>v&&v.properties).map(([name])=>name);
  const exportTables=discoveredTables.length?[...new Set(discoveredTables)]:TABLES;
  await Promise.all(exportTables.map(async t=>{try{const result=await rows(db,t);data[t]=result;tableStatus.push({table:t,status:"exported",rows:result.length});}catch(e){tableStatus.push({table:t,status:"failed",error:e.message});warnings.push(e.message);}}));
  let buckets=[];try{const{data:b,error}=await db.storage.listBuckets();if(error)throw error;buckets=(b||[]).map(x=>x.name);}catch(e){warnings.push("Storage bucket inventory failed: "+e.message);buckets=FALLBACK_BUCKETS;}
  buckets=[...new Set([...buckets,...FALLBACK_BUCKETS])];const files=[];
  for(const b of buckets){try{const found=await listFiles(db,b);files.push(...found);storageStatus.push({bucket:b,status:"listed",files:found.length});}catch(e){storageStatus.push({bucket:b,status:"failed",error:e.message});warnings.push(e.message);}}
  let bytes=0;
  for(let i=0;i<files.length;i+=8){await Promise.all(files.slice(i,i+8).map(async f=>{try{const{data:blob,error}=await db.storage.from(f.bucket).download(f.path);if(error)throw error;const buf=Buffer.from(await blob.arrayBuffer());if(buf.length>MAX_FILE)throw new Error("File exceeds 26 MB safety limit");bytes+=buf.length;if(bytes>MAX_TOTAL)throw new Error("180 MB total storage safety limit reached");f.archivePath="02_SUPABASE_RESTORE/storage/"+safe(f.bucket)+"/"+f.path.split("/").map(safe).join("/");f.bytes=buf.length;entries.push({name:f.archivePath,data:buf});}catch(e){f.downloadError=e.message;warnings.push("Storage "+f.bucket+"/"+f.path+": "+e.message);}}));}
  const profiles=new Map((data.profiles||[]).map(x=>[String(x.id),x]));
  const humanFiles=[];
  for(const student of data.students||[]){
   const p=folder("Students",student),docs=related(data.student_documents||[],"student_id",student.id);
   const child={student,linkedProfile:profiles.get(String(student.profile_id))||null};
   const filesForStudent=[
    ["PROFILE.json","Complete Student Profile",{...child,academicResults:related(data.results||[],"student_id",student.id),attendance:related(data.attendance||[],"student_id",student.id),documents:docs,subjectsAndPromotions:{assignments:related(data.student_subject_assignments||[],"student_id",student.id),exclusions:related(data.student_subject_exclusions||[],"student_id",student.id),promotions:related(data.student_promotions||[],"student_id",student.id)},financialRecords:{invoices:related(data.fee_invoices||[],"student_id",student.id),payments:related(data.fee_payments||[],"student_id",student.id),resultAccessPayments:related(data.result_access_payments||[],"student_id",student.id),resultAccessGrants:related(data.result_access_grants||[],"student_id",student.id)}}],
    ["RESULTS.json","Academic Results",related(data.results||[],"student_id",student.id)],
    ["ATTENDANCE.json","Attendance Record",related(data.attendance||[],"student_id",student.id)],
    ["DOCUMENTS.json","Student Documents",docs],
    ["SUBJECTS_AND_PROMOTIONS.json","Subjects And Promotions",{assignments:related(data.student_subject_assignments||[],"student_id",student.id),exclusions:related(data.student_subject_exclusions||[],"student_id",student.id),promotions:related(data.student_promotions||[],"student_id",student.id)}],
    ["FINANCIAL_RECORDS.json","Financial Records",{invoices:related(data.fee_invoices||[],"student_id",student.id),payments:related(data.fee_payments||[],"student_id",student.id),resultAccessPayments:related(data.result_access_payments||[],"student_id",student.id),resultAccessGrants:related(data.result_access_grants||[],"student_id",student.id)}]
   ];
   const photo=files.find(x=>x.bucket==="student-passports"&&x.path===student.passport_photo_path&&x.archivePath);const photoName=photo?"PHOTOGRAPH"+ext(photo.path):null;if(photo)photo.copyTo=p+"/"+photoName;
   for(const[file,title,value]of filesForStudent){const name=p+"/"+file;addHuman(entries,name,title,value,file==="PROFILE.json"?photoName:null);humanFiles.push(name.replace(/\.json$/i,".html"));}
   for(const doc of docs)for(const f of files){if(f.archivePath&&Object.values(doc||{}).some(v=>typeof v==="string"&&v.includes(f.path)))f.copyTo=p+"/Documents/"+safe(f.path.split("/").pop());}
  }
  for(const teacher of data.teachers||[]){
   const p=folder("Teachers",teacher);
   for(const[file,title,value]of [["PROFILE.json","Teacher Profile",{teacher,linkedProfile:profiles.get(String(teacher.profile_id))||null}],["ASSIGNMENTS.json","Teaching Assignments",related(data.teacher_assignments||[],"teacher_id",teacher.id)],["LESSON_PLANS.json","Lesson Plans",related(data.lesson_plans||[],"teacher_id",teacher.id)],["LEARNING_MATERIALS.json","Learning Materials",related(data.learning_materials||[],"teacher_id",teacher.id)]]){
    const name=p+"/"+file;addHuman(entries,name,title,value);humanFiles.push(name.replace(/\.json$/i,".html"));
   }
  }
  for(const parent of data.parent_profiles||[]){
   const p=folder("Parents",parent),links=related(data.parent_student_links||[],"parent_id",parent.id);
   const children=links.map(link=>({relationship:link.relationship,student:(data.students||[]).find(st=>String(st.id)===String(link.student_id))||null}));
   for(const[file,title,value]of [["PROFILE.json","Parent Profile",{parent,linkedProfile:profiles.get(String(parent.profile_id))||null}],["CHILD_LINKS.json","Child Links",links],["CHILDREN.json","Children",children],["MESSAGES.json","Parent Messages",related(data.parent_messages||[],"parent_id",parent.id)],["NOTIFICATIONS.json","Parent Notifications",related(data.parent_notifications||[],"parent_id",parent.id)]]){
    const name=p+"/"+file;addHuman(entries,name,title,value);humanFiles.push(name.replace(/\.json$/i,".html"));
   }
  }
  entries.push({name:"01_HUMAN_READABLE/INDEX.html",data:humanPage("School Records Index",{students:(data.students||[]).map(x=>({name:x.full_name||x.name||"Student",folder:folder("Students",x).replace("01_HUMAN_READABLE/","")+"/PROFILE.html"})),teachers:(data.teachers||[]).map(x=>({name:x.full_name||x.name||"Teacher",folder:folder("Teachers",x).replace("01_HUMAN_READABLE/","")+"/PROFILE.html"})),parents:(data.parent_profiles||[]).map(x=>({name:x.full_name||x.name||"Parent",folder:folder("Parents",x).replace("01_HUMAN_READABLE/","")+"/PROFILE.html"})),recordFiles:humanFiles.length},"Divine Blossom Model Private School")});
  for(const group of [{kind:"Teachers",rows:data.teachers||[]},{kind:"Parents",rows:data.parent_profiles||[]}])for(const person of group.rows){const profileId=String(person.profile_id||"");if(!profileId)continue;const photoFile=files.find(x=>x.path.startsWith(profileId+"/")&&x.archivePath);if(photoFile)photoFile.copyTo=folder(group.kind,person)+"/PHOTOGRAPH"+ext(photoFile.path);}
  for(const f of files){if(f.copyTo&&f.archivePath){const found=entries.find(x=>x.name===f.archivePath);if(found)entries.push({name:f.copyTo,data:found.data});}}
  for(const[t,r]of Object.entries(data))entries.push({name:"02_SUPABASE_RESTORE/database/tables/"+t+".json",data:pretty(r)});
  if(openapi)entries.push({name:"02_SUPABASE_RESTORE/database/schema/openapi.json",data:pretty(openapi)});
  const defs=openapi?.definitions||openapi?.components?.schemas||{};entries.push({name:"02_SUPABASE_RESTORE/database/schema/relationships.json",data:pretty(Object.entries(defs).map(([name,v])=>({name,properties:v.properties||{},required:v.required||[]})))});
  entries.push({name:"02_SUPABASE_RESTORE/database/schema/TABLE_INVENTORY.json",data:pretty(tableStatus)},{name:"02_SUPABASE_RESTORE/storage/STORAGE_INVENTORY.json",data:pretty(files.map(({bucket,path,metadata,archivePath,bytes,downloadError})=>({bucket,path,metadata,archivePath,bytes,downloadError})))});
  const fs=require("fs"),path=require("path");const migrationDir=path.join(process.cwd(),"supabase","migrations");const migrationFiles=[];try{for(const name of fs.readdirSync(migrationDir).filter(x=>x.endsWith(".sql")).sort()){entries.push({name:"02_SUPABASE_RESTORE/database/migrations/"+name,data:fs.readFileSync(path.join(migrationDir,name))});migrationFiles.push(name);}}catch(e){warnings.push("Migration files unavailable in deployment bundle: "+e.message);}
  const restoreDir=path.join(process.cwd(),"supabase","backup");let restoreScriptCount=0;for(const name of ["restore-data.mjs","restore-storage.mjs","verify-backup.mjs"]){try{entries.push({name:"02_SUPABASE_RESTORE/scripts/"+name,data:fs.readFileSync(path.join(restoreDir,name))});restoreScriptCount++;}catch(e){warnings.push("Restore script "+name+" unavailable: "+e.message);}}
  const failedTables=tableStatus.filter(x=>x.status==="failed"),failedBuckets=storageStatus.filter(x=>x.status==="failed"),failedFiles=files.filter(x=>x.downloadError);
  const manifest={backupName:"DIVINE_BLOSSOM_BACKUP.zip",createdAt,school:"Divine Blossom Model Private School",format:"Logical Supabase export: table JSON, REST schema metadata, migration files and Storage objects.",complete:!failedTables.length&&!failedBuckets.length&&!failedFiles.length&&Boolean(openapi)&&migrationFiles.length>0&&restoreScriptCount===3,warnings,database:{tables:tableStatus,rowCount:Object.values(data).reduce((n,r)=>n+r.length,0),failedTables:failedTables.map(x=>x.table)},storage:{buckets:storageStatus,filesFound:files.length,filesDownloaded:files.length-failedFiles.length,bytesDownloaded:bytes,failedFiles:failedFiles.map(x=>x.bucket+"/"+x.path)},schema:{openApiIncluded:Boolean(openapi),migrationFiles},security:"Auth password hashes, service-role keys and other secrets are not exported. Auth users must be recreated securely.",limitation:"Logical backup, not a physical PostgreSQL pg_dump. Apply destination schema before restoring table data."};
  entries.push({name:"BACKUP_MANIFEST.json",data:pretty(manifest)});
  entries.push({name:"BACKUP_MANIFEST.html",data:humanPage("Backup Status And Contents",manifest)});
  entries.push({name:"02_SUPABASE_RESTORE/RESTORE_GUIDE.html",data:humanPage("Supabase Restore Guide",{first:"Read BACKUP_MANIFEST.json and confirm complete is true before restoring.",second:"Create the destination Supabase project and apply the SQL migration files in order.",third:"Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in a secure local environment only.",fourth:"Run scripts/restore-data.mjs with the extracted backup folder as its argument.",fifth:"Run scripts/restore-storage.mjs with the same folder to restore files to their original bucket and path.",sixth:"Run scripts/verify-backup.mjs to compare destination table counts against the manifest.",seventh:"Recreate Auth users through secure invitation and password-reset flows. Password hashes and secrets are not included."})});
  entries.push({name:"README_BACKUP.txt",data:Buffer.from("DIVINE BLOSSOM MODEL PRIVATE SCHOOL BACKUP\nCreated: "+createdAt+"\nStatus: "+(manifest.complete?"COMPLETE":"INCOMPLETE — READ BACKUP_MANIFEST.json")+"\n\n01_HUMAN_READABLE: individual student, teacher and parent folders with available profile data, results, attendance, documents, assignments, messages and notifications.\n\n02_SUPABASE_RESTORE: table JSON, OpenAPI schema metadata, relationship metadata, SQL migrations, Storage objects, inventories and restore scripts.\n\nRESTORE: inspect BACKUP_MANIFEST.json first. Create the destination Supabase schema and apply the included SQL migrations where applicable. Then run scripts/restore-data.mjs and scripts/restore-storage.mjs using a service-role key from a secure local environment. Run scripts/verify-backup.mjs to compare destination table counts with the manifest. Recreate Auth users through invitation/password-reset flows. Never place a service-role key in browser code or commit it.\n\nIMPORTANT: This is a logical export, not a physical PostgreSQL pg_dump. Auth password hashes, secrets, platform configuration and extensions are not included. A manifest marked INCOMPLETE must not be treated as a verified complete backup.\n","utf8")});
  const archive=zip(entries);
  return{statusCode:200,headers:{"content-type":"application/zip","content-disposition":'attachment; filename="DIVINE_BLOSSOM_BACKUP.zip"',"cache-control":"no-store, no-cache, must-revalidate, private","pragma":"no-cache","content-length":String(archive.length),"x-backup-complete":manifest.complete?"true":"false","x-backup-warning-count":String(warnings.length)},body:archive.toString("base64"),isBase64Encoded:true};
 }catch(e){console.error("school-backup:",e);return json(500,{error:e.message||"Backup could not be created."});}
};

module.exports._zipForTests = zip;
