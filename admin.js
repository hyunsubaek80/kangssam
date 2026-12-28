const $=id=>document.getElementById(id),form=$('edit'),fields=form.elements;
let rows,token,refresh,revision=0,draft,busy=false;
const table='/rest/v1/product_catalog';
const notify=e=>alert(e.message||'작업에 실패했습니다.');
for(const c of categories){fields.cat.add(new Option(c,c));$('filter').add(new Option(c,c))}
async function session(params,type){
 const data=await api('/auth/v1/token?grant_type='+type,params);
 token=data.access_token;refresh=data.refresh_token;
}
$('auth').onsubmit=async e=>{
 e.preventDefault();
 try{
 await session({email:$('email').value.trim(),password:$('pw').value},'password');
 $('pw').value='';
 if(!(await api('/rest/v1/catalog_managers?select=uid',null,token)).length)throw Error('제품 관리자 권한이 필요합니다.');
 const [record]=await api(table+'?id=eq.1',null,token);
 revision=record?.revision||0;
 start(record?.items??seed);
 }catch(err){token=refresh=null;notify(err)}
};
$('demo').onclick=()=>{token=refresh=null;start(seed)};
$('exit').onclick=()=>location.reload();
function start(items){
 rows=structuredClone(items);
 $('login').hidden=true;$('panel').hidden=$('exit').hidden=false;
 draw();
}
function draw(){
 $('mode').textContent=!token?'체험 중 · 이 창에서만 변경됩니다.':!revision?'첫 저장 시 기존 제품 전체를 가져옵니다.':window.CATALOG_LIVE?'저장 즉시 고객 가격표에 반영됩니다.':'관리용 데이터에 저장됩니다. 고객 가격표 전환 전입니다.';
 const visible=rows.filter(r=>(!$('filter').value||r.cat===$('filter').value)&&
 ($('status').value?r.state===$('status').value:r.state!=='휴지통')&&
 (r.name+' '+r.id).toLowerCase().includes($('query').value.toLowerCase().trim()));
 $('count').textContent='조회 '+visible.length+'개  /  전체 '+rows.length+'개 · 확인 필요 '+rows.filter(r=>r.review).length+'개';
 $('list').innerHTML=visible.map(r=>'<div class="row"><img loading="lazy" alt="" src="'+photo(r.thumb)+'"><div class="info"><em>'+esc(r.cat)+' · '+esc(r.state)+'</em><br><b>'+esc(r.name)+'</b><br><small>'+esc(r.review)+'</small></div><div class="amount">'+money(r.price)+'<br>'+(r.review?'확인 필요':'설치 포함 '+money(total(r)))+'</div><div class="bar">'+
 (r.state==='휴지통'?['복구']:['수정','복사','삭제']).map(a=>'<button data-index="'+rows.indexOf(r)+'" class="'+(a==='삭제'?'danger':'')+'">'+a+'</button>').join('')+'</div></div>').join('')||'조건에 맞는 제품이 없습니다.';
}
for(const id of ['filter','query','status'])$(id).oninput=draw;
async function persist(next){
 if(token){
 if(refresh)await session({refresh_token:refresh},'refresh_token');
 const result=await api(table+(revision?'?id=eq.1&revision=eq.'+revision:''),{id:1,revision:revision+1,items:next},token,revision?'PATCH':'POST');
 if(!result.length)throw Error('다른 관리자가 먼저 저장했습니다. 새로고침 후 다시 시도하세요.');
 revision++;
 }
 rows=next;draw();
}
async function run(fn){
 if(busy)return;
 busy=true;$('save').disabled=true;$('panel').inert=true;
 try{await fn()}catch(e){notify(e)}finally{busy=false;$('save').disabled=false;$('panel').inert=false}
}
$('list').onclick=e=>{
 const i=e.target.dataset.index;if(i===undefined)return;
 const r=structuredClone(rows[i]),action=e.target.textContent;
 if(action==='삭제'||action==='복구'){
 if(!confirm(r.name+(action==='삭제'?' 제품을 휴지통으로 옮길까요?':' 제품을 숨김 상태로 복구할까요?')))return;
 r.state=action==='삭제'?'휴지통':r.review?'검토':'숨김';
 run(()=>persist(rows.map(x=>x.id===r.id?r:x)));return;
 }
 if(action==='복사'){r.id=crypto.randomUUID();r.name+=' 복사';r.title='';r.state='숨김'}
 openEditor(r);
};
$('add').onclick=()=>openEditor({id:crypto.randomUUID(),cat:$('filter').value||categories[0],name:'',price:'',travel:'',labor:'',state:'공개',thumb:'',images:[]});
function openEditor(r){
 draft=r;form.reset();
 $('heading').textContent=rows.some(x=>x.id===r.id)?'제품 수정':'제품 등록';
 $('warning').textContent=r.review||'';
 for(const k of ['name','cat','price','travel','labor','title','description','note'])fields.namedItem(k).value=r[k]??'';
 fields.state.value=r.state==='검토'?'숨김':r.state;fields.included.checked=!!r.included;
 if(r.id==='s04-s200'&&r.review)fields.travel.value=fields.labor.value='';
 renderImages();calculate();$('editor').showModal();
}
function calculate(){
 const included=fields.included.checked;
 $('fees').style.display=included?'none':'grid';
 fields.travel.disabled=fields.labor.disabled=included;
 $('sum').textContent='설치 포함 '+money(+fields.price.value+(included?0:+fields.travel.value + +fields.labor.value));
}
form.oninput=calculate;
function renderImages(){
 $('preview').hidden=!draft.thumb;if(draft.thumb)$('preview').src=draft.thumb;
 $('gallery').innerHTML=draft.images.map((s,i)=>'<figure><img src="'+photo(s)+'" alt=""><button type="button" data-i="'+i+'">제거</button></figure>').join('');
}
$('gallery').onclick=e=>{if(e.target.dataset.i!==undefined){draft.images.splice(+e.target.dataset.i,1);renderImages()}};
const files=new Map();
for(const id of ['cover','pictures'])$(id).onchange=e=>{
 for(const file of e.target.files){
 const url=URL.createObjectURL(file);files.set(url,file);
 if(id==='cover')draft.thumb=url;else draft.images.push(url);
 }
 e.target.value='';renderImages();
};
async function upload(url){
 if(!files.has(url))return url;
 if(!token){const preview=await createImageBitmap(files.get(url));preview.close();return url;}
 const image=await createImageBitmap(files.get(url)),canvas=document.createElement('canvas');
 const ratio=Math.min(1,1800/image.width,12000/image.height);
 canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
 canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.88));
 if(!blob||blob.size>5242880)throw Error('사진을 줄여 주세요. 변환 후 최대 5MB입니다.');
 const path='catalog-images/'+crypto.randomUUID()+'.webp';
 await api('/storage/v1/object/'+path,blob,token);
 return base+'/storage/v1/object/public/'+path;
}
$('cancel').onclick=()=>{if(!busy)$('editor').close()};
$('editor').oncancel=e=>{if(busy)e.preventDefault()};
form.onsubmit=e=>{
 e.preventDefault();
 run(async()=>{
 const r=structuredClone(draft);
 for(const k of ['name','title','description','note','cat','state'])r[k]=fields.namedItem(k).value.trim();
 if(!r.name||!r.thumb)throw Error('제품명과 대표 이미지를 등록하세요.');
 r.included=fields.included.checked;
 for(const k of ['price','travel','labor'])r[k]=Number(fields[k].value);
 if(r.review&&!confirm(r.review+'\n입력한 금액으로 확정할까요?'))return;
 r.review='';
 r.thumb=await upload(r.thumb);
 for(let i=0;i<r.images.length;i++)r.images[i]=await upload(r.images[i]);
 const next=rows.slice(),i=next.findIndex(x=>x.id===r.id);
 if(i<0)next.unshift(r);else next[i]=r;
 await persist(next);$('editor').close();
 });
};
