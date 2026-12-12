const assert=require("node:assert/strict");
const {inflateRawSync}=require("node:zlib");
const { _zipForTests }=require("../../netlify/functions/school-backup");
const source=[{name:"01_HUMAN_READABLE/Students/Test/PROFILE.json",data:Buffer.from('{"name":"Test Student"}')},{name:"02_SUPABASE_RESTORE/database/tables/students.json",data:Buffer.from('[{"id":"1"}]')}];
const archive=_zipForTests(source);
assert.equal(archive.readUInt32LE(0),0x04034b50,"ZIP local file header signature");
let offset=0,found=[];
while(offset<archive.length&&archive.readUInt32LE(offset)===0x04034b50){
 const compressedSize=archive.readUInt32LE(offset+18),nameLength=archive.readUInt16LE(offset+26),extraLength=archive.readUInt16LE(offset+28);
 const name=archive.subarray(offset+30,offset+30+nameLength).toString("utf8");
 const start=offset+30+nameLength+extraLength,content=inflateRawSync(archive.subarray(start,start+compressedSize)).toString("utf8");
 found.push({name,content});offset=start+compressedSize;
}
assert.equal(found.length,2,"both files are present");
assert.equal(found[0].name,source[0].name);
assert.equal(found[0].content,'{"name":"Test Student"}');
assert.equal(found[1].name,source[1].name);
assert.equal(archive.readUInt32LE(offset),0x02014b50,"ZIP central directory signature");
console.log("ZIP archive integrity test passed: folder paths, file names, compression and contents verified.");