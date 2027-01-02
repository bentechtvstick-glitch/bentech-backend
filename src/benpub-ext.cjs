// Done ki soti sou lòt sit: meteyo, nouvèl, to chanj, tranblemanntè.
'use strict';
const http=require('node:http'),https=require('node:https'),dns=require('node:dns'),net=require('node:net'),zlib=require('node:zlib');
class ExtErr extends Error{}
/* Kliyan yo ka antre nenpòt adrès RSS: pa janm kite sèvè a rele yon adrès prive */
const block=new net.BlockList();
for(const[a,b]of[['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]])block.addSubnet(a,b,'ipv4');
const pub6=new net.BlockList();pub6.addSubnet('2000::',3,'ipv6');
for(const[a,b]of[['2001:db8::',32],['2002::',16],['2001::',23],['64:ff9b::',96]])block.addSubnet(a,b,'ipv6');
const isPublic=ip=>net.isIPv4(ip)?!block.check(ip,'ipv4'):net.isIPv6(ip)?pub6.check(ip,'ipv6')&&!block.check(ip,'ipv6'):false;
const lookup=(h,o,cb)=>dns.lookup(h,{...o,all:true},(e,a)=>{if(e)return cb(e);const g=a.filter(x=>isPublic(x.address));if(!g.length||g.length!==a.length)return cb(new ExtErr('Adrès sa a pa pèmèt.'));o.all?cb(null,g):cb(null,g[0].address,g[0].family)});
function get(u,{headers={},max=3e6,hops=3}={}){return new Promise((ok,no)=>{let x;try{x=new URL(u)}catch{return no(new ExtErr('Adrès la pa bon.'))}
 const host=x.hostname.replace(/^\[|\]$/g,'');
 if(!['http:','https:'].includes(x.protocol)||x.port||x.username||(net.isIP(host)&&!isPublic(host)))return no(new ExtErr('Adrès sa a pa pèmèt.'));
 const r=(x.protocol==='https:'?https:http).get(x,{lookup,headers:{'accept-encoding':'gzip','user-agent':UA(),...headers}},res=>{const c=res.statusCode;
  if([301,302,303,307,308].includes(c)&&res.headers.location){res.resume();clearTimeout(t);return hops?ok(get(new URL(res.headers.location,x).href,{headers,max,hops:hops-1})):no(new ExtErr('Twòp redireksyon.'))}
  if(c!==200){res.resume();clearTimeout(t);return no(new ExtErr('Sit la pa reponn byen ('+c+').'))}
  const s=res.headers['content-encoding']==='gzip'?res.pipe(zlib.createGunzip()):res;let n=0,a=[];
  s.on('data',d=>{n+=d.length;if(n>max){r.destroy(new ExtErr('Repons lan twò gwo.'))}else a.push(d)});s.on('end',()=>{clearTimeout(t);ok({body:Buffer.concat(a),headers:res.headers})});s.on('error',fail);res.on('error',fail)});
 const fail=e=>{clearTimeout(t);no(e instanceof ExtErr?e:new ExtErr('Nou pa ka jwenn sit la.'))};const t=setTimeout(()=>r.destroy(new ExtErr('Sit la pran twòp tan.')),12000);r.on('error',fail)})}
const UA=()=>'BenPub/1.0 '+(process.env.PUBLIC_URL||'');
/* kach: menm demann lan pa janm soti de fwa anvan lè a */
const C=new Map();async function cached(k,f){const c=C.get(k);if(c&&(c.p||Date.now()<c.exp)){if(c.p)return c.p;if(c.err)throw new ExtErr(c.err);return c.v}
 const p=(async()=>{try{const{v,ttl}=await f();C.set(k,{v,exp:Date.now()+ttl});return v}catch(e){const m=e instanceof ExtErr?e.message:'Repons sit la pa bon.';if(c?.v){C.set(k,{v:c.v,exp:Date.now()+3e5});return c.v}C.set(k,{err:m,exp:Date.now()+12e4});throw new ExtErr(m)}})();
 if(C.size>800)for(const q of C.keys()){if(C.size<=600)break;if(!C.get(q).p)C.delete(q)}C.set(k,{...c,p});return p}

const V=`Pòtoprens|18.54|-72.34|H;Petyonvil|18.51|-72.29|H;Kap Ayisyen|19.76|-72.20|H;Okap|19.76|-72.20|H;Okay|18.20|-73.75|H;Jakmèl|18.23|-72.53|H;Gonayiv|19.45|-72.69|H;Jeremi|18.65|-74.12|H;Pòdepè|19.94|-72.83|H;Ench|19.15|-72.02|H;Sen Mak|19.11|-72.70|H;Fòlibète|19.67|-71.84|H;Leyogàn|18.51|-72.63|H;Mibalè|18.83|-72.11|H;Ti Gwav|18.43|-72.87|H;Miragwàn|18.45|-73.09|H;Wanament|19.55|-71.72|H;Port-au-Prince|18.54|-72.34|H;Cap-Haitien|19.76|-72.20|H;Les Cayes|18.20|-73.75|H;
Miami|25.76|-80.19|N;North Miami|25.89|-80.19|N;Fort Lauderdale|26.12|-80.14|N;Pompano Beach|26.24|-80.12|N;West Palm Beach|26.71|-80.05|N;Delray Beach|26.46|-80.07|N;Orlando|28.54|-81.38|N;Tampa|27.95|-82.46|N;Naples|26.14|-81.79|N;Jacksonville|30.33|-81.66|N;New York|40.71|-74.01|N;Brooklyn|40.68|-73.94|N;Queens|40.73|-73.79|N;Newark|40.74|-74.17|N;Boston|42.36|-71.06|N;Brockton|42.08|-71.02|N;Philadelphia|39.95|-75.17|N;Washington|38.91|-77.04|N;Atlanta|33.75|-84.39|N;Charlotte|35.23|-80.84|N;Chicago|41.88|-87.63|America/Chicago;Houston|29.76|-95.37|America/Chicago;Dallas|32.78|-96.80|America/Chicago;Los Angeles|34.05|-118.24|America/Los_Angeles;
Montreal|45.50|-73.57|N;Laval|45.57|-73.69|N;Ottawa|45.42|-75.70|N;Toronto|43.65|-79.38|N;Santo Domingo|18.47|-69.89|America/Santo_Domingo;Santiago|19.45|-70.70|America/Santo_Domingo;Punta Cana|18.58|-68.40|America/Santo_Domingo;Nassau|25.05|-77.36|America/Nassau;Providenciales|21.77|-72.27|America/Grand_Turk;San Juan|18.47|-66.11|America/Puerto_Rico;Kingston|17.97|-76.79|America/Jamaica;Fort-de-France|14.60|-61.07|America/Martinique;Pointe-a-Pitre|16.24|-61.53|America/Guadeloupe;Kayèn|4.92|-52.31|America/Cayenne;Cayenne|4.92|-52.31|America/Cayenne;
Pari|48.86|2.35|Europe/Paris;Paris|48.86|2.35|Europe/Paris;Lyon|45.76|4.84|Europe/Paris;London|51.51|-0.13|Europe/London;Brussels|50.85|4.35|Europe/Brussels;Mexico|19.43|-99.13|America/Mexico_City;Tijuana|32.51|-117.04|America/Tijuana;Santiago Chili|-33.45|-70.67|America/Santiago;Sao Paulo|-23.55|-46.63|America/Sao_Paulo;Brasilia|-15.79|-47.88|America/Sao_Paulo;Dakar|14.72|-17.47|Africa/Dakar`;
const key=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]+/g,' ').trim();
const CITY=new Map(V.split(';').map(x=>{const[n,a,b,t]=x.trim().split('|');return[key(n),{n,lat:+a,lon:+b,tz:t==='H'?'America/Port-au-Prince':t==='N'?'America/New_York':t}]}));
function place(q){const m=String(q).trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);if(m&&Math.abs(m[1])<=90&&Math.abs(m[2])<=180){const o=-Math.round(m[2]/15);return{n:m[0],lat:+(+m[1]).toFixed(2),lon:+(+m[2]).toFixed(2),tz:o?'Etc/GMT'+(o>0?'+':'')+o:'UTC'}}
 const c=CITY.get(key(String(q)));if(!c)throw new ExtErr('Nou pa konnen vil sa a. Antre latitid,lonjitid.');return c}

function forecast(j,p){const T=j.properties.timeseries,now=Date.now(),cur=[...T].reverse().find(x=>Date.parse(x.time)<=now)||T[0],nx=x=>x.data.next_1_hours||x.data.next_6_hours||x.data.next_12_hours,f=new Intl.DateTimeFormat('en-CA',{timeZone:p.tz,year:'numeric',month:'2-digit',day:'2-digit'}),hh=new Intl.DateTimeFormat('en-GB',{timeZone:p.tz,hour:'2-digit',hourCycle:'h23'}),D=new Map();
 for(const x of T){const t=new Date(x.time),d=f.format(t),a=x.data.instant.details.air_temperature,o=D.get(d)||D.set(d,{d,min:a,max:a,y:'',g:99}).get(d);for(const v of[a,x.data.next_6_hours?.details?.air_temperature_max,x.data.next_6_hours?.details?.air_temperature_min])if(Number.isFinite(v)){o.min=Math.min(o.min,v);o.max=Math.max(o.max,v)}const g=Math.abs(+hh.format(t)-12),y=(x.data.next_6_hours||nx(x))?.summary.symbol_code;if(y&&g<o.g){o.g=g;o.y=y}}
 const i=cur.data.instant.details;return{now:{t:i.air_temperature,h:i.relative_humidity,w:i.wind_speed,y:nx(cur)?.summary.symbol_code||''},days:[...D.values()].slice(0,5).map(({g,...o})=>o)}}
const ent=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos|nbsp);/gi,(m,e)=>{if(e[0]==='#'){const n=/x/i.test(e[1])?parseInt(e.slice(2),16):+e.slice(1);return n>0&&n<0x110000?String.fromCodePoint(n):''}return{amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[e.toLowerCase()]});
const txt=s=>ent(ent(s||'')).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const tag=(x,t)=>{const a=x.search(new RegExp('<'+t+'[\\s>]','i'));if(a<0)return'';const b=x.indexOf('>',a)+1,c=x.indexOf('</'+t,b);return c<0?'':x.slice(b,c)};
function feed(buf,ct=''){const head=buf.subarray(0,300).toString('latin1'),cs=(head.match(/encoding=["']([\w-]+)/i)||ct.match(/charset=([\w-]+)/i)||[])[1]||'utf-8';let x;try{x=new TextDecoder(cs).decode(buf)}catch{x=buf.toString('utf8')}
 if(!/<(rss|feed|rdf:RDF)[\s>]/i.test(x))throw new ExtErr('Lyen sa a pa yon fil RSS.');const P=x.split(/<(?:item|entry)[\s>]/i);
 return{title:txt(tag(P[0],'title')).slice(0,80)||'RSS',items:P.slice(1,16).map(p=>({t:txt(tag('<i>'+p,'title')).slice(0,220)})).filter(i=>i.t).slice(0,12)}}
const km=(a,b,c,d)=>{const r=x=>x*Math.PI/180,h=Math.sin(r(c-a)/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;return 12742*Math.asin(Math.sqrt(h))};

const API={
 async weather(q){const p=place(q.get('q')||'');if(!(process.env.PUBLIC_URL||'').startsWith('https://'))throw new ExtErr('Meteyo a bezwen PUBLIC_URL sou sèvè a.');
  return{name:p.n,...await cached('w'+p.lat+','+p.lon+p.tz,async()=>{const r=await get(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat}&lon=${p.lon}`),e=Date.parse(r.headers.expires||'')-Date.now();return{v:forecast(JSON.parse(r.body),p),ttl:Math.max(18e5,Math.min(72e5,e||0))+Math.random()*12e4}})}},
 rss:q=>{const u=q.get('url')||'';if(u.length>500)throw new ExtErr('Adrès la twò long.');return cached('r'+u,async()=>{const r=await get(u);return{v:feed(r.body,r.headers['content-type']),ttl:9e5}})},
 fx:q=>{const b=(q.get('base')||'').toUpperCase();if(!/^[A-Z]{3}$/.test(b))throw new ExtErr('Kòd lajan an pa bon.');return cached('f'+b,async()=>{const j=JSON.parse((await get('https://open.er-api.com/v6/latest/'+b)).body);if(j.result!=='success')throw new ExtErr('Kòd lajan an pa bon.');return{v:{rates:j.rates},ttl:Math.max(36e5,Math.min(864e5,j.time_next_update_unix*1000-Date.now()+6e5))}})},
 async quake(q){const p=place(q.get('q')||''),m=Math.min(5000,Math.max(50,+q.get('km')||500));const L=await cached('q',async()=>{const j=JSON.parse((await get('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson')).body);return{v:j.features.map(f=>({m:f.properties.mag,at:f.properties.time,lat:f.geometry.coordinates[1],lon:f.geometry.coordinates[0]})),ttl:6e5}});
  return{list:L.map(x=>({m:x.m,at:x.at,km:Math.round(km(p.lat,p.lon,x.lat,x.lon))})).filter(x=>x.km<=m&&Number.isFinite(x.m)).sort((a,b)=>b.at-a.at).slice(0,5)}}
};
module.exports={API,ExtErr,get,isPublic,feed,forecast,place};
