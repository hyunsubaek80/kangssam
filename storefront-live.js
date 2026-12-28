window.CATALOG_LIVE = true;
const {supabaseUrl:base,supabaseAnonKey:key}=window.REPAIR_APP_CONFIG;
const categories=['세면수전','주방수전','샤워수전','디지털도어락','욕실 환풍기'];
const page=c=>categories.indexOf(c)<3?'faucet.html':c===categories[3]?'doorlock.html':'fan.html';
const money=n=>n.toLocaleString('ko-KR')+'원';
const total=r=>r.price+(r.included?0:r.travel+r.labor);
const esc=s=>String(s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll('\n','<br>');
const photo=s=>s&&(s.startsWith('img/')||s.startsWith(base+'/storage/v1/object/public/catalog-images/')||s.startsWith('blob:'))?esc(s):'';
async function api(path,body,token,method=body?'POST':'GET'){
 const headers={apikey:key};
 if(token) headers.Authorization='Bearer '+token;
 if(body instanceof Blob) headers['Content-Type']='image/webp';
 else if(body) {headers['Content-Type']='application/json';body=JSON.stringify(body)}
 if(method==='PATCH'||path.startsWith('/rest/v1/product_catalog')&&body) headers.Prefer='return=representation';
 const response=await fetch(base+path,{headers,method,body,signal:AbortSignal.timeout(20000)});
 if(!response.ok) throw Error(response.status===401?'로그인을 다시 해주세요.':response.status===409?'다른 변경이 있습니다. 새로고침하세요.':'연결 또는 권한을 확인하세요 ('+response.status+')');
 return response.json();
}
function detail(r){
 const line=(label,n,cls='col_m')=>'<div class="'+cls+'"><span>'+label+'</span><span>'+money(n)+'</span></div>';
 return {categoryName:r.cat,categoryLink:page(r.cat),images:r.images.length?r.images:[r.thumb],
 priceHtml:(r.included?'<span class="product_title">'+esc(r.title||r.name)+'</span>'+line('설치비포함',r.price,'col_m2'):
 line('ㆍ제품가',r.price)+line('ㆍ출장비',r.travel)+line('ㆍ설치공임',r.labor)+line('총 비용',total(r),'col_m2'))+
 (r.note?'<span class="sub_text">'+esc(r.note)+'</span>':''),
 descHtml:r.included&&!r.description?'':'<div class="prod_wrap"><div class="prod1"><span>'+esc(r.title||r.name)+'</span><span>'+esc(r.description)+'</span></div><div class="prod2"><span>'+(r.included?'설치비포함':'판매가격')+'</span><span>'+money(r.price)+'</span></div></div>'}
}
function watchCatalog(rows){
 const id=new URLSearchParams(location.search).get('id');
 const fingerprint=list=>JSON.stringify(document.getElementById('dynamic-price-area')
   ?list.find(r=>r.id===id):list.filter(r=>location.pathname.endsWith('/'+page(r.cat))));
 const initial=fingerprint(rows);
 let checking=false;
 async function check(){
   if(document.hidden||checking)return;
   checking=true;
   try{
     const latest=await api('/rest/v1/rpc/visible_catalog',{});
     if(Array.isArray(latest)&&fingerprint(latest)!==initial)location.reload();
   }catch{ /* Keep the displayed price until the next successful check. */ }
   finally{checking=false}
 }
 setInterval(check,30000);
 document.addEventListener('visibilitychange',check);
 window.addEventListener('pageshow',e=>{if(e.persisted)check()});
}
async function liveCatalog(){
 if(!window.CATALOG_LIVE)return null;
 try{
 const rows=await api('/rest/v1/rpc/visible_catalog',{});
 if(!Array.isArray(rows))throw Error();
 watchCatalog(rows);
 return rows;
 }catch{
 document.body.innerHTML='<main style="padding:3rem">가격표를 불러오지 못했습니다. <a href="">다시 시도</a></main>';
 throw Error('catalog unavailable')
 }
}
async function renderList(){
 const rows=await liveCatalog();
 if(!rows)return;
 const headings=document.querySelectorAll('h1');
 document.querySelectorAll('.item_wrapper').forEach((box,i)=>{
 box.innerHTML=rows.filter(r=>r.cat===headings[i].textContent.trim()).map(r=>
 '<a href="detail.html?id='+encodeURIComponent(r.id)+'"><div class="item"><img loading="lazy" src="'+photo(r.thumb)+'" alt=""><span>'+esc(r.name)+'</span><span>'+money(r.price)+'</span></div></a>').join('')||'<p>등록된 제품이 없습니다.</p>';
 });
 document.documentElement.classList.remove('loading-catalog');
}
