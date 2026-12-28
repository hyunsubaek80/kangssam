const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const elements={};
function el(id){return elements[id]??={value:'',style:{},add(){},reset(){},showModal(){},close(){},elements:fields}}
const fields=new Proxy({namedItem:el},{get:(o,k)=>o[k]||el(k)});
const ctx={window:{REPAIR_APP_CONFIG:{}},document:{getElementById:el},Option:function(){},crypto,structuredClone,confirm:()=>true,alert:msg=>{throw Error(msg)},assert,console,setTimeout};
vm.createContext(ctx);
for(const p of ['catalog.js','catalog-seed.js','admin.js'])vm.runInContext(fs.readFileSync(p,'utf8'),ctx);
vm.runInContext(`(async()=>{
$('demo').onclick();assert.equal(rows.length,68);
const action=(n,a)=>$('list').onclick({target:{dataset:{index:String(n)},textContent:a}});
const wait=()=>new Promise(resolve=>setTimeout(resolve,10));
action(0,'복사');fields.price.value=10000;fields.travel.value=15000;fields.labor.value=30000;
form.onsubmit({preventDefault(){}});await wait();assert.equal(rows.length,69);assert.equal(total(rows[0]),55000);
action(0,'삭제');await wait();assert.equal(rows[0].state,'휴지통');
action(0,'복구');await wait();assert.equal(rows[0].state,'숨김');
assert.equal(new Set(rows.map(r=>r.id)).size,69);
for(const row of rows)assert.ok(detail(row).priceHtml.includes(money(total(row))));
console.log('PASS');
})()`,ctx);