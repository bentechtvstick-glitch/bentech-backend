// Lòt aplikasyon BenPub yo. Chak: [non, gwoup, esplikasyon, tit egzanp, kontni egzanp, desen, opsyon]
// opsyon: live = chanje ak lè a, nob = san kontni, net = bezwen sèvè a, frame = fenèt yon lòt sit
window.BP_APPS=({esc,H,ul,rows,qr,fz,dt,mins,nowM,dayIn,DAYS,DL,MO,pad,net})=>{
const L={live:1},B=(t,z=20)=>`<b style="font-size:${z}cqmin">${esc(t||'')}</b>`,P=(t,z=5.4)=>`<p style="font-size:${z}cqmin">${esc(t||'')}</p>`,N=(t,z=46)=>`<div class="n" style="font-size:${z}cqmin">${esc(t)}</div>`;
const fit=(t,a=16,b=9)=>(t||'').length<18?a:(t||'').length<45?(a+b)/2:b,pick=(R,sec)=>R[Math.floor(Date.now()/1000/sec)%(R.length||1)]||['',''];
const d0=()=>{const n=new Date();return new Date(n.getFullYear(),n.getMonth(),n.getDate())},dn=()=>{const n=new Date();return Math.floor(Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())/864e5)},days=d=>Math.round((new Date(d.getFullYear(),d.getMonth(),d.getDate())-d0())/864e5),fd=d=>d.getDate()+' '+MO[d.getMonth()];
const daily=R=>R[dn()%(R.length||1)]||['',''],hm=m=>m>=60?Math.floor(m/60)+' è '+pad(m%60):m+' min',num=x=>parseFloat(String(x||'').replace(/[^\d.-]/g,''))||0;
const today=s=>rows(s).filter(x=>dayIn(x[0])),span=x=>(x||'').split('-').map(mins),inS=([a,b],n=nowM())=>a!=null&&b!=null&&(a<=b?n>=a&&n<b:n>=a||n<b);
const tbl=(R,m=5.6)=>`<table style="font-size:${fz(R.length,m)}cqmin">`+R.map((x,i)=>'<tr>'+x.map(y=>i?`<td>${esc(y)}</td>`:`<th>${esc(y)}</th>`).join('')+'</tr>').join('')+'</table>';
const tiles=(R,z=13)=>{const w=R.length>3?30:44,m=Math.max(2,...R.map(x=>(x[1]||'').length));return`<div class="wc" style="grid-template-columns:repeat(auto-fit,minmax(${w}cqmin,1fr))">`+R.map(x=>`<div><strong style="font-size:${Math.min(z,w/(m*.62)).toFixed(1)}cqmin">${esc(x[1]||'')}</strong><span>${esc(x[0])}${x[2]?' · '+esc(x[2]):''}</span></div>`).join('')+'</div>'};
const svg=(b,w=100,h=50)=>`<svg viewBox="0 0 ${w} ${h}" style="width:100%;height:${h>60?60:46}cqmin;position:static;object-fit:contain">${b}</svg>`;
const A={};const add=(g,o)=>{for(const k in o){const[n,h,t,b,f,x]=o[k];A[k]=[n,g,h,t,b,f,x||{}]}};

add('Anons',{
faq:['Kesyon ak repons','kesyon | repons. Youn chak 10 segonn','Kesyon moun poze','Èske nou louvri dimanch? | Wi, maten sèlman\nÈske gen pakin? | Wi, dèyè bilding lan',s=>{const x=pick(rows(s),10);return H(s,6)+B(x[0],fit(x[0],13,8))+P(x[1],7)},L],
avis:['Temwayaj','tèks | non. Mete sèlman mo vrè kliyan','Sa kliyan nou yo di','Ekri mo yon vrè kliyan isit la | Non kliyan an',s=>{const x=pick(rows(s),10);return H(s,6)+B('“'+x[0]+'”',fit(x[0],13,8))+P(x[1],6)},L],
konsey:['Konsèy jounen an','Yon konsèy pa liy. Li chanje chak jou','Konsèy jounen an','Bwè anpil dlo\nPran yon ti poz chak èdtan',s=>{const x=daily(rows(s));return H(s,7)+B(x.join(' | '),fit(x[0],15,9))},L],
mo:['Mo jounen an','mo | siyifikasyon. Li chanje chak jou','Mo jounen an','Solidarite | Lè moun kanpe youn pou lòt\nPasyans | Kapasite pou tann san fache',s=>{const x=daily(rows(s));return H(s,6)+B(x[0],18)+P(x[1],6.5)},L],
lang:['Kreyòl ak anglè','kreyòl | anglè. Li chanje chak 8 segonn','Aprann yon mo','Bonjou | Good morning\nMèsi | Thank you\nKonbyen? | How much?',s=>{const x=pick(rows(s),8);return H(s,6)+B(x[0],16)+P(x[1],9)},L],
devinet:['Devinèt','kesyon | repons. Repons lan parèt apre 8 segonn','Devinèt','Dlo kouche? | Melon\nDlo kanpe? | Kann',s=>{const x=pick(rows(s),14),o=Date.now()/1000%14>8;return H(s,7)+B(x[0],14)+P(o?x[1]:'...',9)},L],
verse:['Vèsè','tèks | referans. Li chanje chak jou','Vèsè jounen an','Ekri vèsè a isit la | Referans lan',s=>{const x=daily(rows(s));return H(s,6)+B(x[0],fit(x[0],13,7.5))+P(x[1],6)},L],
gwomo:['Gwo mo','Yon sèl mo oswa de','','LOUVRI',s=>N((s.body||'').trim(),(s.body||'').length<5?56:(s.body||'').length<9?34:20)+(s.title?P(s.title,7):'')],
fleche:['Direksyon','agoch, dwat, anwo oswa anba | kote','','dwat | Resepsyon\nagoch | Twalèt',s=>{const R=rows(s),a={agoch:'←',dwat:'→',anwo:'↑',anba:'↓'},z=fz(R.length,16,46);return H(s,8)+R.map(x=>`<b style="font-size:${z}cqmin">${a[(x[0]||'').toLowerCase()]||'→'} ${esc(x[1]||'')}</b>`).join('')}],
etaj:['Repètwa bilding','etaj | sa ki ladan l','Repètwa','1 | Resepsyon\n2 | Kontablite\n3 | Direksyon',s=>H(s)+tbl([['Etaj',''],...rows(s)],6.5)],
reg:['Règleman','Yon règ pa liy','Règ kay la','Pa fimen\nPa kouri\nRespekte lòt moun',s=>H(s)+ul(rows(s).map(x=>['• '+x.join(' | ')]))],
chek:['Lis travay','Mete x | devan sa ki fini','Travay jodi a','x | Netwaye kwizin nan\n| Ranje depo a\n| Rele founisè a',s=>H(s)+ul((s.body||'').split('\n').filter(x=>x.trim()).map(l=>{const i=l.indexOf('|'),d=/^\s*x\s*\|/i.test(l);return[(d?'● ':'○ ')+(i<0?l:l.slice(i+1)).trim()]}))],
ijans:['Nimewo ijans','sèvis | nimewo. Verifye chak nimewo anvan','Nimewo ijans','Lapolis | Antre nimewo a\nAnbilans | Antre nimewo a\nPonpye | Antre nimewo a',s=>H(s)+ul(rows(s))],
travay:['Travay disponib','pòs | detay','N ap anboche','Kesye | Maten\nChofè | Tan plen',s=>H(s)+ul(rows(s))],
avan:['Chwa ak konparezon','Kolòn separe ak |. Premye liy lan se tit yo','Konpare','Fonksyon | Debaz | Pwo\nEkran | 1 | 10\nSipò | Imèl | Telefòn',s=>H(s)+tbl(rows(s))],
istwa:['Liy tan','ane oswa dat | sa k te pase','Istwa nou','2018 | Premye magazen\n2022 | Dezyèm magazen\n2026 | Sèvis sou entènèt',s=>H(s)+tbl([['',''],...rows(s)],6)]
});
add('Vant',{
pibliye:['Meni jou a','jou | pla. Li montre jodi a sèlman','Pla jodi a','Len | Mayi moulen ak poul\nMad | Diri kole\nMèk | Bouyon\nJed | Lalo\nVan | Pwason\nSam | Griyo\nDim | Soup joumou',s=>{const R=today(s);return H(s)+(R.length?R.map(x=>B(x[1],R.length>1?11:17)).join(''):B('Fèmen jodi a',14))},L],
pwojou:['Pwomosyon pa jou','jou | pwomosyon. Li montre jodi a sèlman','Jodi a','Len-Jed | Dezyèm kafe gratis\nVan-Dim | 10% sou desè',s=>{const R=today(s);return H(s,8)+(R.map(x=>B(x[1],fit(x[1]))).join('')||B('Demen gen plis',12))},L],
moman:['Meni selon lè a','debi-fen | sa pou montre','Kounye a','06:00-11:00 | Dejene\n11:00-16:00 | Manje midi\n16:00-22:00 | Dine',s=>{const x=rows(s).find(x=>inS(span(x[0])));return H(s,8)+B(x?x[1]:'Nou fèmen',18)+(x?P(x[0],6):'')},L],
happy:['Happy hour','debi-fen | sa k ap pase','Happy hour','17:00-19:00 | De bwason pou pri youn',s=>{const x=rows(s)[0]||[],[a,b]=span(x[0]),n=nowM();if(a==null||b==null)return H(s)+P('Ekri lè yo: 17:00-19:00 | tèks');const o=inS([a,b]);return H(s,9)+N(hm(((o?b:a)-n+1440)%1440),26)+P(o?'ki rete. '+(x[1]||''):'anvan li kòmanse. '+(x[1]||''),6)},L],
gwose:['Pri pa gwosè','Kolòn separe ak |. Premye liy lan se gwosè yo','Ji ak kafe','| P | M | G\nKafe | $2 | $3 | $4\nJi | $3 | $4 | $5',s=>H(s)+tbl((s.body||'').split('\n').filter(x=>x.trim()).map(l=>l.split('|').map(x=>x.trim())),6.5)],
combo:['Konbo ak nimewo','non | pri. Nimewo yo ajoute poukont yo','Chwazi nimewo ou','Poul ak bannann | $10\nGriyo ak pikliz | $12\nPwason ak diri | $14',s=>H(s)+ul(rows(s).map((x,i)=>[(i+1)+'  '+x[0],x[1]||'']))],
vedet:['Pwodui vedèt','non | pri | deskripsyon','Nou rekòmande','Kafe Ayiti | $12 | Sak yon liv, griye isit la',s=>{const x=rows(s)[0]||[];return H(s,7)+B(x[0],fit(x[0]))+N(x[1]||'',24)+P(x[2],6)}],
kod:['Kòd rabè','kòd | sa li bay','Sèvi ak kòd sa a','BENPUB10 | 10% sou pwochen kòmand ou',s=>{const x=rows(s)[0]||[];return H(s)+`<div class="n" style="font-size:${(x[0]||'').length<8?28:18}cqmin;border:1cqmin dashed;padding:3cqmin 5cqmin;align-self:start">${esc(x[0]||'')}</div>`+P(x[1],6.5)}],
stok:['Estòk','pwodui | kantite','Sa ki rete','Diri | 24\nLwil | 6\nSik | 0',s=>H(s)+ul(rows(s).map(x=>[x[0],num(x[1])>0?x[1]+' rete':'Fini']))],
gaz:['Pri gaz','kalite | pri','Pri jodi a','Gazolin | $3.49\nDyezèl | $3.89\nKewozèn | $4.10',s=>H(s)+tiles(rows(s),19)],
chanj:['To chanj (ou antre l)','lajan | nou achte | nou vann','To chanj jodi a','Lajan | Achte | Vann\nUSD | 130.00 | 133.00\nEUR | 140.00 | 145.00',s=>H(s)+tbl(rows(s),7)],
peman:['Metòd peman','metòd | nimewo oswa nòt','Nou aksepte','Lajan kach | Wi\nKat kredi | Wi\nMonCash | Mande nimewo a',s=>H(s)+ul(rows(s))],
kay:['Kay pou vann oswa lwe','adrès | pri | detay. Youn chak 10 segonn','Kay disponib','Ri Lape 12 | $1,200 pa mwa | 3 chanm, 2 twalèt\nRi Solèy 4 | $185,000 | 4 chanm, lakou',s=>{const x=pick(rows(s),10);return H(s,7)+B(x[0],12)+N(x[1]||'',16)+P(x[2],6.5)},L],
machin:['Machin pou vann','modèl | pri | detay. Youn chak 10 segonn','Machin disponib','Pikòp 2021 | $18,500 | 42 mil mil\nOto 2019 | $9,900 | Yon sèl mèt',s=>{const x=pick(rows(s),10);return H(s,7)+B(x[0],14)+N(x[1]||'',24)+P(x[2],6.5)},L],
fidel:['Kat fidelite','total pwen | kado','Kat fidelite','10 | Yon kafe gratis',s=>{const x=rows(s)[0]||[],n=Math.min(12,Math.max(1,num(x[0])));return H(s)+`<div style="font-size:${n>6?9:13}cqmin;line-height:1.1;letter-spacing:.1em">${'●'.repeat(n-1)}★</div>`+P(n+' acha: '+(x[1]||''),7)}],
lotri:['Nimewo ki soti','non tiraj | nimewo separe ak espas','Rezilta tiraj la','Midi | 12 45 78\nAswè | 03 21 90',s=>H(s)+rows(s).map(x=>`<p style="font-size:6cqmin">${esc(x[0])}</p><div style="display:flex;gap:3cqmin;flex-wrap:wrap">${(x[1]||'').split(/\s+/).filter(Boolean).map(n=>`<span style="font-size:10cqmin;font-weight:600;line-height:1;border:.8cqmin solid;border-radius:9cqmin;padding:2.5cqmin 3.5cqmin">${esc(n)}</span>`).join('')}</div>`).join('')]
});
const ser=s=>rows(s).map(x=>[x[0],num(x[1]),x[1]||'']);
add('Chif',{
kpi:['Chif kle','non | chif | chanjman','Chif jodi a','Vant | $4,200 | +8%\nKliyan | 132 | +12\nRetou | 3 | -2',s=>H(s)+tiles(rows(s),16)],
kolon:['Grafik kolòn','non | chif','Vant pa mwa','Jan | 42\nFev | 55\nMas | 61\nAvr | 74',s=>{const R=ser(s),m=Math.max(1,...R.map(x=>x[1])),w=100/Math.max(R.length,1);return H(s,8)+svg(R.map((x,i)=>{const h=Math.max(0,x[1]/m*36);return`<rect x="${i*w+w*.12}" y="${43-h}" width="${w*.76}" height="${h}" fill="currentColor"/><text x="${i*w+w/2}" y="49" font-size="4" text-anchor="middle" fill="currentColor">${esc(x[0])}</text><text x="${i*w+w/2}" y="${41.5-h}" font-size="4" text-anchor="middle" fill="currentColor">${esc(x[2])}</text>`}).join(''))}],
liy:['Grafik liy','non | chif','Vizit pa semèn','S1 | 120\nS2 | 150\nS3 | 140\nS4 | 190',s=>{const R=ser(s),m=Math.max(1,...R.map(x=>x[1])),f=(x,i)=>[6+i*88/Math.max(R.length-1,1),42-x[1]/m*33];return H(s,8)+svg(`<polyline points="${R.map((x,i)=>f(x,i).map(v=>v.toFixed(1)).join()).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.4"/>`+R.map((x,i)=>{const[a,b]=f(x,i);return`<circle cx="${a}" cy="${b}" r="1.6" fill="currentColor"/><text x="${a}" y="${b-3}" font-size="4" text-anchor="middle" fill="currentColor">${esc(x[2])}</text><text x="${a}" y="49" font-size="4" text-anchor="middle" fill="currentColor">${esc(x[0])}</text>`}).join(''))}],
beny:['Grafik wonn','non | chif (jiska 6)','Kote vant yo soti','Magazen | 55\nSou entènèt | 30\nTelefòn | 15',s=>{const R=ser(s).slice(0,6),t=R.reduce((a,x)=>a+Math.max(0,x[1]),0)||1;let o=0;return H(s,8)+`<div style="display:flex;gap:6cqmin;align-items:center"><svg viewBox="0 0 42 42" style="width:46cqmin;height:46cqmin;flex:none;transform:rotate(-90deg)">${R.map((x,i)=>{const p=Math.max(0,x[1])/t*100,r=`<circle cx="21" cy="21" r="15.915" fill="none" stroke="currentColor" stroke-opacity="${1-i*.15}" stroke-width="9" stroke-dasharray="${Math.max(0,p-1)} ${101-p}" stroke-dashoffset="${-o}"/>`;o+=p;return r}).join('')}</svg><div>${R.map((x,i)=>`<p style="font-size:5.5cqmin;opacity:${1-i*.06}">${Math.round(x[1]/t*100)}% ${esc(x[0])}</p>`).join('')}</div></div>`}],
kontèr:['Gwo chif','chif | inite oswa nòt','Kliyan nou sèvi','12,500 | depi 2018',s=>{const x=rows(s)[0]||[];return H(s)+N(x[0]||'',(x[0]||'').length<6?44:28)+P(x[1],7)}],
klas:['Klasman','non | pwen. Li ranje yo poukont li','Klasman vandè yo','Marie | 82\nJean | 95\nPaul | 71',s=>H(s)+ul(ser(s).sort((a,b)=>b[1]-a[1]).map((x,i)=>[(i+1)+'. '+x[0],x[2]]))],
skor:['Eskò match','ekip | gòl, de liy','Match jodi a','Ekip A | 2\nEkip B | 1',s=>{const[a=[],b=[]]=rows(s);return H(s,8)+N((a[1]||0)+' - '+(b[1]||0),44)+P((a[0]||'')+' kont '+(b[0]||''),7.5)}],
match:['Match k ap vini','dat lè | match, pa egzanp 2027-06-12 18:00 | A kont B','Pwochen match yo','2027-06-12 18:00 | Ekip A kont Ekip B\n2027-06-19 18:00 | Ekip C kont Ekip A',s=>{const R=rows(s).map(x=>[dt(x[0]),x[1]||'']).filter(x=>x[0]&&+x[0]>Date.now()-72e5).sort((a,b)=>a[0]-b[0]).slice(0,5);return H(s)+(R.length?ul(R.map(x=>[x[1],fd(x[0])+', '+pad(x[0].getHours())+':'+pad(x[0].getMinutes())])):P('Pa gen match ki pwograme'))},L],
sondaj:['Rezilta sondaj','chwa | vòt','Nou te mande ou','Wi | 64\nNon | 36',s=>{const R=ser(s),t=R.reduce((a,x)=>a+x[1],0)||1;return H(s)+R.map(x=>`<p style="font-size:6cqmin">${esc(x[0])}, ${Math.round(x[1]/t*100)}%</p><div class="bar" style="height:6cqmin"><i style="width:${Math.max(0,x[1]/t*100)}%"></i></div>`).join('')}],
jej:['Mezi','chif | maksimòm | inite','Nivo tank dlo a','68 | 100 | %',s=>{const[a,b,u]=rows(s)[0]||[],p=Math.max(0,Math.min(1,num(a)/(num(b)||1)));return H(s)+svg(`<path d="M15 46A35 35 0 0 1 85 46" fill="none" stroke="currentColor" stroke-opacity=".2" stroke-width="9"/><path d="M15 46A35 35 0 0 1 85 46" fill="none" stroke="currentColor" stroke-width="9" pathLength="100" stroke-dasharray="${p*100} 200"/><text x="50" y="45" font-size="15" font-weight="600" text-anchor="middle" fill="currentColor">${esc((a||'')+(u||''))}</text>`)}]
});
add('Sèvis',{
giche:['Nimewo pa gichè','gichè | nimewo','N ap sèvi','Gichè 1 | A12\nGichè 2 | B07\nGichè 3 | A13',s=>H(s)+tiles(rows(s),22)],
tann:['Tan pou tann','minit','Tan pou tann','15',s=>H(s)+N((s.body||'').trim(),50)+P('minit konsa',8)],
okip:['Kantite moun','kantite | maksimòm','Kantite moun andedan','42 | 60',s=>{const[a,b]=(rows(s)[0]||[]).map(num);return H(s)+N((a||0)+' / '+(b||0),34)+P((a||0)>=(b||0)?'Plen, tanpri tann':'Ou ka antre',9)}],
plas:['Plas ki lib','kote | kantite','Plas pou pake','Etaj 1 | 12\nEtaj 2 | 0\nEtaj 3 | 31',s=>H(s)+ul(rows(s).map(x=>[x[0],num(x[1])?x[1]+' lib':'Plen']))],
lisnon:['Lis moun k ap tann','Yon non pa liy. Premye a se pwochen an','Lis datant','Marie P.\nJean L.\nRose D.',s=>{const R=rows(s);return H(s)+(R[0]?B('Pwochen: '+R[0][0],13):'')+ul(R.slice(1,7).map((x,i)=>[(i+2)+'. '+x[0]]))}],
kòmand:['Eta kòmand yo','nimewo | Pare oswa Ap fèt','Kòmand yo','101 | Pare\n102 | Pare\n103 | Ap fèt',s=>{const R=rows(s),f=r=>R.filter(x=>/^pare/i.test(x[1]||'')===r).map(x=>x[0]);return H(s,8)+'<div class="wc">'+[['Pare',f(true)],['Ap fèt',f(false)]].map(([t,a])=>`<div><span>${t}</span>${a.slice(0,5).map(x=>`<strong>${esc(x)}</strong>`).join('')}</div>`).join('')+'</div>'}],
ekip:['Ki moun k ap travay','non | debi-fen. Li montre moun ki la kounye a','Ekip ki la kounye a','Marie | 08:00-16:00\nJean | 12:00-20:00\nPaul | 20:00-04:00',s=>{const R=rows(s).filter(x=>inS(span(x[1])));return H(s)+(R.length?ul(R):B('Pèsonn pou kounye a',11))},L],
gad:['Moun ki degad jodi a','jou | non','Degad jodi a','Len-Mèk | Dr Marie\nJed-Sam | Dr Paul\nDim | Dr Rose',s=>H(s)+(today(s).map(x=>B(x[1],16)).join('')||P('Pèsonn pa degad')),L],
dokte:['Doktè yo','non | espesyalite | sal','Doktè ki la','Non | Espesyalite | Sal\nDr Marie | Pedyatri | 2\nDr Paul | Je | 4',s=>H(s)+tbl(rows(s))],
bis:['Pwochen depa','Lè depa yo separe ak espas','Pwochen bis','06:00 07:30 09:00 12:00 15:00 17:30 19:00',s=>{const T=(s.body||'').match(/\d\d?:\d\d/g)||[],n=nowM(),R=T.map(t=>[t,mins(t)]).sort((a,b)=>a[1]-b[1]),F=R.filter(x=>x[1]>=n);return H(s)+(F[0]?N(F[0][1]===n?'Kounye a':hm(F[0][1]-n),30)+P('Depa '+F[0][0]+(F[1]?', apre sa '+F.slice(1,4).map(x=>x[0]).join(', '):''),6.5):B('Pa gen lòt depa jodi a',12)+P('Premye depa demen: '+(R[0]?.[0]||''),6.5))},L],
fèmti:['Tan ki rete anvan fèmti','Lè fèmti, pa egzanp 18:00','N ap fèmen nan','18:00',s=>{const m=mins(s.body||'');if(m==null)return H(s)+P('Ekri lè a: 18:00');const r=m-nowM();return H(s)+(r>0?N(hm(r),32)+P('Nou fèmen a '+(s.body||'').trim(),7):B('Nou fèmen',20))},L],
sonri:['Peryòd lekòl','debi-fen | matyè','Kou kounye a','08:00-09:30 | Matematik\n09:30-11:00 | Franse\n11:00-12:30 | Syans',s=>{const R=rows(s),i=R.findIndex(x=>inS(span(x[0]))),x=R[i];return H(s,8)+(x?B(x[1],18)+P('Rete '+hm(((span(x[0])[1]-nowM())+1440)%1440)+(R[i+1]?', apre sa '+R[i+1][1]:''),7):B('Pa gen kou kounye a',13))},L],
randevou:['Randevou jodi a','lè | non oswa inisyal','Randevou jodi a','09:00 | M. P.\n10:30 | J. L.\n14:00 | R. D.',s=>{const n=nowM(),R=rows(s).filter(x=>(mins(x[0])??0)>=n-15);return H(s)+(R.length?ul(R.slice(0,7).map(x=>[x[0],x[1]||''])):P('Pa gen lòt randevou jodi a'))},L],
pedi:['Objè pèdi','objè | kote li ye','Objè nou jwenn','Kle machin | Resepsyon\nTelefòn nwa | Sekirite',s=>H(s)+ul(rows(s))],
entreten:['An reparasyon','sa ki pa mache | lè l ap pare','N ap repare','Asansè 2 | Madi\nTwalèt etaj 1 | Jodi a',s=>H(s)+ul(rows(s))]
});
const fet=y=>{const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114,E=new Date(y,Math.floor(n/31)-1,n%31+1),p=(d,x)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+x);return[['Endepandans',new Date(y,0,1)],['Jou Zansèt yo',new Date(y,0,2)],['Kanaval',p(E,-47)],['Vandredi Sen',p(E,-2)],['Pak',E],['Fèt Agrikilti ak Travay',new Date(y,4,1)],['Fèt Drapo',new Date(y,4,18)],['Lanmò Desalin',new Date(y,9,17)],['Latousen',new Date(y,10,1)],['Jou Mò yo',new Date(y,10,2)],['Batay Vètyè',new Date(y,10,18)],['Nwèl',new Date(y,11,25)]]};
const up=()=>{const y=d0().getFullYear();return[...fet(y),...fet(y+1)].filter(x=>days(x[1])>=0)};
add('Lè',{
fetay:['Pwochen fèt an Ayiti','','Pwochen fèt','',s=>{const x=up()[0],n=days(x[1]);return H(s,8)+B(x[0],16)+P(n?'Nan '+n+' jou, '+fd(x[1]):'Se jodi a',8)},{live:1,nob:1}],
lisfet:['Lis fèt Ayiti yo','','Fèt k ap vini yo','',s=>H(s)+ul(up().slice(0,6).map(x=>[x[0],fd(x[1])])),{live:1,nob:1}],
evs:['Evènman k ap vini','dat | non. Sa ki pase yo disparèt','Sa k ap vini','2027-02-14 | Sware Sen Valanten\n2027-05-18 | Fèt Drapo\n2027-12-25 | Nwèl',s=>{const R=rows(s).map(x=>[dt(x[0]),x[1]||'']).filter(x=>x[0]&&days(x[0])>=0).sort((a,b)=>a[0]-b[0]).slice(0,6);return H(s)+(R.length?ul(R.map(x=>[x[1],fd(x[0])])):P('Pa gen evènman'))},L],
pwochev:['Dekont pwochen evènman','dat | non. Li chwazi pi pre a','Pwochen evènman','2027-05-18 | Fèt Drapo\n2027-12-25 | Nwèl',s=>{const x=rows(s).map(x=>[dt(x[0]),x[1]||'']).filter(x=>x[0]&&days(x[0])>=0).sort((a,b)=>a[0]-b[0])[0];return H(s,7)+(x?N(days(x[0])||'Jodi a',days(x[0])?44:24)+P((days(x[0])?'jou anvan ':'')+x[1],7):P('Pa gen evènman'))},L],
ane:['Pwogrè ane a','','Ane a ap avanse','',s=>{const n=new Date(),a=new Date(n.getFullYear(),0,1),b=new Date(n.getFullYear()+1,0,1),p=Math.floor((n-a)/(b-a)*100);return H(s)+N(p+'%',40)+`<div class="bar"><i style="width:${p}%"></i></div>`+P(n.getFullYear()+', '+days(b)+' jou rete',6)},{live:1,nob:1}],
semen:['Semèn nan','','Semèn nan','',s=>{const n=d0();return H(s,7)+'<div class="cal" style="font-size:7cqmin">'+DAYS.map((d,i)=>{const x=new Date(n.getFullYear(),n.getMonth(),n.getDate()-n.getDay()+i);return`<span class="${i===n.getDay()?'td':''}">${d}<br>${x.getDate()}</span>`}).join('')+'</div>'},{live:1,nob:1}],
lalin:['Faz lalin nan','','Lalin aswè a','',s=>{const p=((Date.now()/864e5-10962.76)%29.530588+29.530588)%29.530588/29.530588,k=Math.round(p*8)%8,l=(1-Math.cos(p*2*Math.PI))/2,w=40*Math.abs(1-2*l),r=p<.5;return H(s,7)+`<svg viewBox="0 0 100 100" style="width:52cqmin;height:52cqmin"><circle cx="50" cy="50" r="40" fill="currentColor" opacity=".18"/><path d="M50 10A40 40 0 0 ${r?1:0} 50 90A${w} 40 0 0 ${(l>.5)===r?1:0} 50 10" fill="currentColor"/></svg>`+P(['Nouvèl lin','Premye kwasan','Premye kartye','Lalin ap plen','Plenn lin','Lalin ap desann','Dènye kartye','Dènye kwasan'][k],7)},{live:1,nob:1}],
bonjou:['Bonjou oswa bonswa','non biznis la. Mo a chanje ak lè a','','BenPub',s=>{const h=new Date().getHours();return B(h<12?'Bonjou':'Bonswa',24)+P((s.body||'').trim(),9)},L],
minitè:['Minitè ki repete','minit travay | minit poz','Travay ak poz','25 | 5',s=>{const[a=25,b=5]=(rows(s)[0]||[]).map(num),t=Math.max(1,(a+b))*60,p=Math.floor(Date.now()/1000)%t,w=p<a*60,r=(w?a*60:t)-p;return H(s,7)+B(w?'Travay':'Poz',14)+N(Math.floor(r/60)+':'+pad(r%60),40)},L],
lansman:['Dekont chak segonn','Dat ak lè: 2027-12-31 23:59','Gran ouvèti','2027-12-31 23:59',s=>{const a=dt(s.body);if(!a)return H(s)+P('Ekri dat la: 2027-12-31 23:59');const q=Math.max(0,Math.floor((a-Date.now())/1000));return H(s)+tiles([['jou',String(Math.floor(q/86400))],['èdtan',pad(Math.floor(q/3600)%24)],['minit',pad(Math.floor(q/60)%60)],['segonn',pad(q%60)]],20)},L]
});
add('Ekip',{
anivtrav:['Anivèsè travay','non | dat li kòmanse','Anivèsè travay mwa sa a','Marie | 2020-01-15\nJean | 2018-06-03',s=>{const m=new Date(),R=rows(s).map(x=>[x[0],dt(x[1])]).filter(x=>x[1]&&x[1].getMonth()===m.getMonth()&&m.getFullYear()>x[1].getFullYear());return H(s)+(R.length?ul(R.map(x=>[x[0],(m.getFullYear()-x[1].getFullYear())+' an'])):P('Pa gen anivèsè mwa sa a',7))},L],
nouvomoun:['Nouvo nan ekip la','non | pòs','Byenveni nan ekip la','Daphnée | Sèvis kliyan',s=>{const x=rows(s)[0]||[];return H(s,7)+B(x[0],fit(x[0],20,11))+P(x[1],7)}],
felisite:['Felisitasyon','non | rezon','Felisitasyon','Ekip lavant lan | Objektif mwa a depase',s=>{const x=rows(s)[0]||[];return H(s,8)+B(x[0],fit(x[0],17,10))+P(x[1],7)}],
onè:['Tablo donè','Yon non pa liy','Tablo donè','Marie\nJean\nRose\nPaul\nDaniel\nAnne',s=>H(s)+ul(rows(s).map(x=>x),'c2')],
prezans:['Prezans','fwa pase | jodi a','Prezans','120 | 134',s=>{const[a,b]=(rows(s)[0]||[]).map(num);return H(s)+tiles([['Dènye fwa',String(a||0)],['Jodi a',String(b||0),(b-a>=0?'+':'')+((b||0)-(a||0))]],30)}],
chan:['Chan ak lekti','kalite | nimewo oswa referans','Pwogram sèvis la','Chan | 45\nChan | 112\nLekti | Sòm 23',s=>H(s)+ul(rows(s))]
});
/* Lyen QR: [non, tit, esplikasyon, egzanp, lyen] */
const U=(b,x)=>/^https?:\/\//.test(x)?x:b+encodeURIComponent(x.replace(/^@/,''));
const Q=(n,t,h,e,f)=>[n,h,t,e,s=>{const b=(s.body||'').trim();return qr(f(b)||' ',H(s),b.replace(/^https:\/\/(www\.)?/,''))}];
add('QR',{
qfb:Q('Facebook (QR)','Suiv nou sou Facebook','Non paj la oswa lyen an','benpub',b=>U('https://facebook.com/',b)),
qig:Q('Instagram (QR)','Suiv nou sou Instagram','Non kont lan','@benpub',b=>U('https://instagram.com/',b)),
qtt:Q('TikTok (QR)','Suiv nou sou TikTok','Non kont lan','@benpub',b=>/^http/.test(b)?b:'https://tiktok.com/@'+encodeURIComponent(b.replace(/^@/,''))),
qyt:Q('YouTube (QR)','Abòne sou YouTube','Non chèn lan','@benpub',b=>/^http/.test(b)?b:'https://youtube.com/@'+encodeURIComponent(b.replace(/^@/,''))),
qx:Q('X (QR)','Suiv nou sou X','Non kont lan','@benpub',b=>U('https://x.com/',b)),
qli:Q('LinkedIn (QR)','Konekte sou LinkedIn','Non konpayi a','benpub',b=>U('https://linkedin.com/company/',b)),
qsc:Q('Snapchat (QR)','Ajoute nou sou Snapchat','Non kont lan','benpub',b=>U('https://snapchat.com/add/',b)),
qtg:Q('Telegram (QR)','Antre nan gwoup Telegram nou','Non kont lan','benpub',b=>U('https://t.me/',b)),
qms:Q('Messenger (QR)','Ekri nou sou Messenger','Non paj la','benpub',b=>U('https://m.me/',b)),
qth:Q('Threads (QR)','Suiv nou sou Threads','Non kont lan','@benpub',b=>/^http/.test(b)?b:'https://threads.net/@'+encodeURIComponent(b.replace(/^@/,''))),
qpi:Q('Pinterest (QR)','Wè foto nou sou Pinterest','Non kont lan','benpub',b=>U('https://pinterest.com/',b)),
qrev:Q('Avi Google (QR)','Bay nou yon avi','Lyen avi Google ou','https://g.page/r/egzanp/review',b=>b),
qmap:Q('Kat Google (QR)','Jwenn nou sou kat la','Adrès la','Ri Lape 12, Pòtoprens',b=>'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(b)),
qwz:Q('Waze (QR)','Vini ak Waze','Adrès la','Ri Lape 12, Pòtoprens',b=>'https://waze.com/ul?q='+encodeURIComponent(b)),
qtel:Q('Rele nou (QR)','Rele nou','Nimewo a','+1 555 010 0199',b=>'tel:'+b.replace(/[^\d+]/g,'')),
qsms:Q('Voye yon tèks (QR)','Voye yon tèks ban nou','Nimewo a','+1 555 010 0199',b=>'sms:'+b.replace(/[^\d+]/g,'')),
qml:Q('Imèl (QR)','Ekri nou','Imèl la','kontak@example.com',b=>'mailto:'+b),
qca:Q('Cash App (QR)','Peye ak Cash App','$non. Teste kòd la anvan','$benpub',b=>'https://cash.app/$'+encodeURIComponent(b.replace(/^\$/,''))),
qpp:Q('PayPal (QR)','Peye ak PayPal','Non PayPal.me ou. Teste kòd la anvan','benpub',b=>U('https://paypal.me/',b)),
qvm:Q('Venmo (QR)','Peye ak Venmo','Non kont lan. Teste kòd la anvan','benpub',b=>U('https://venmo.com/u/',b)),
qres:Q('Rezèvasyon (QR)','Rezève plas ou','Lyen rezèvasyon an','https://example.com/rezeve',b=>b),
qfm:Q('Fòmilè (QR)','Ranpli fòmilè a','Lyen fòmilè a','https://example.com/fomile',b=>b),
qjob:Q('Aplike pou travay (QR)','Aplike pou yon travay','Lyen an','https://example.com/travay',b=>b),
qapp:Q('Telechaje aplikasyon (QR)','Telechaje aplikasyon nou','Lyen an','https://example.com/app',b=>b),
qev:['Ajoute nan kalandriye (QR)','non | dat ak lè | kote','Ajoute nan kalandriye ou','Gran fèt | 2027-07-10 19:00 | Gwo sal la',s=>{const[a='',b='',c='']=rows(s)[0]||[],d=dt(b),f=d=>d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'T'+pad(d.getHours())+pad(d.getMinutes())+'00';return d?qr(`BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:${a}\nDTSTART:${f(d)}\nDTEND:${f(new Date(+d+72e5))}\nLOCATION:${c}\nEND:VEVENT\nEND:VCALENDAR`,H(s),[a,b,c].filter(Boolean).join('\n')):H(s)+P('Ekri dat la: 2027-07-10 19:00')}]
});
/* Fenèt lòt sit: fonksyon an tounen adrès la oswa null */
const url=(b,...h)=>{try{const u=new URL((b||'').trim());return u.protocol==='https:'&&u.origin!==location.origin&&(!h.length||h.some(x=>u.hostname===x||u.hostname.endsWith('.'+x)))?u:null}catch{return null}};
const F=(n,h,e,f,c='')=>[n,h,'',e,(s,still)=>{const u=f((s.body||'').trim());if(still||!u)return`<b style="font-size:10cqmin">${esc(s.title||n)}</b><p style="overflow-wrap:anywhere">${u?esc((s.body||'').trim().slice(0,90)):'Lyen an pa bon. '+esc(h)}</p>`;return`<iframe class="${c}" src="${esc(u)}" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" sandbox="allow-scripts allow-same-origin allow-presentation allow-forms" title="${esc(n)}"></iframe>`},{net:1,frame:1}];
const yid=b=>{if(/^[\w-]{11}$/.test(b))return b;const u=url(b,'youtube.com','youtu.be','youtube-nocookie.com');if(!u)return null;const v=u.hostname==='youtu.be'?u.pathname.slice(1):u.searchParams.get('v')||(u.pathname.match(/\/(?:embed|live|shorts)\/([\w-]{11})/)||[])[1];return/^[\w-]{11}$/.test(v||'')?v:null};
const same=(re,...h)=>b=>{const u=url(b,...h);return u&&re.test(u.pathname)?u.href:null},E=encodeURIComponent,YP='autoplay=1&mute=1&loop=1&controls=0&playsinline=1&rel=0';
add('YouTube ak videyo',{
youtube:F('YouTube','Lyen videyo a. Li jwe san son','https://www.youtube.com/watch?v=M7lc1UVf-VE',b=>{const v=yid(b);return v&&`https://www.youtube.com/embed/${v}?${YP}&playlist=${v}`}),
ytlist:F('Lis YouTube','Lyen lis lekti a (ak list=)','https://www.youtube.com/playlist?list=PLxxxxxxxx',b=>{const l=url(b,'youtube.com')?.searchParams.get('list');return l&&/^[\w-]+$/.test(l)?`https://www.youtube.com/embed/videoseries?list=${l}&${YP}`:null}),
ytlive:F('YouTube an dirèk','Lyen videyo an dirèk la oswa ID chèn lan (UC...)','UCxxxxxxxxxxxxxxxxxxxxxx',b=>/^UC[\w-]{22}$/.test(b)?`https://www.youtube.com/embed/live_stream?channel=${b}&${YP}`:yid(b)&&`https://www.youtube.com/embed/${yid(b)}?${YP}`),
vimeo:F('Vimeo','Lyen videyo a','https://vimeo.com/76979871',b=>{const m=url(b,'vimeo.com')?.pathname.match(/(\d{6,})/);return m&&`https://player.vimeo.com/video/${m[1]}?autoplay=1&muted=1&loop=1&background=1`}),
daily:F('Dailymotion','Lyen videyo a','https://www.dailymotion.com/video/x8abcde',b=>{const m=url(b,'dailymotion.com')?.pathname.match(/video\/(\w+)/);return m&&`https://geo.dailymotion.com/player.html?video=${m[1]}&mute=true`}),
twitch:F('Twitch an dirèk','Non chèn lan','benpub',b=>/^\w{3,30}$/.test(b)?`https://player.twitch.tv/?channel=${b}&parent=${E(location.hostname)}&muted=true&autoplay=true`:null),
kick:F('Kick an dirèk','Non chèn lan','benpub',b=>/^[\w-]{3,30}$/.test(b)?`https://player.kick.com/${b}?muted=true&autoplay=true`:null)
});
add('Rezo sosyal',{
fbpaj:F('Paj Facebook an dirèk','Lyen yon paj piblik','https://www.facebook.com/facebook',b=>url(b,'facebook.com')&&`https://www.facebook.com/plugins/page.php?href=${E(b)}&tabs=timeline&width=500&height=900&small_header=false&adapt_container_width=true&hide_cover=false&show_facepile=false`,'mid'),
fbev:F('Evènman Facebook','Lyen yon paj piblik','https://www.facebook.com/facebook',b=>url(b,'facebook.com')&&`https://www.facebook.com/plugins/page.php?href=${E(b)}&tabs=events&width=500&height=900&adapt_container_width=true&show_facepile=false`,'mid'),
fbpost:F('Piblikasyon Facebook','Lyen yon piblikasyon piblik','https://www.facebook.com/facebook/posts/1',b=>url(b,'facebook.com')&&`https://www.facebook.com/plugins/post.php?href=${E(b)}&show_text=true&width=500`,'mid'),
fbvid:F('Videyo Facebook','Lyen yon videyo piblik','https://www.facebook.com/facebook/videos/1',b=>url(b,'facebook.com')&&`https://www.facebook.com/plugins/video.php?href=${E(b)}&show_text=false&autoplay=true&mute=true`),
insta:F('Piblikasyon Instagram','Lyen yon foto oswa reel piblik','https://www.instagram.com/p/ABC123/',b=>{const m=url(b,'instagram.com')?.pathname.match(/\/(p|reel|tv)\/([\w-]+)/);return m&&`https://www.instagram.com/${m[1]}/${m[2]}/embed/`},'mid'),
tiktok:F('Videyo TikTok','Lyen konplè videyo a (ak /video/)','https://www.tiktok.com/@scout2015/video/6718335390845095173',b=>{const m=url(b,'tiktok.com')?.pathname.match(/(?:video|v1|photo)\/(\d+)/);return m&&`https://www.tiktok.com/player/v1/${m[1]}?autoplay=1&loop=1&muted=1&rel=0`},'mid'),
xpost:F('Piblikasyon X','Lyen yon piblikasyon','https://x.com/jack/status/20',b=>{const m=url(b,'x.com','twitter.com')?.pathname.match(/status\/(\d+)/);return m&&`https://platform.twitter.com/embed/Tweet.html?id=${m[1]}`},'mid'),
thpost:F('Piblikasyon Threads','Lyen yon piblikasyon','https://www.threads.net/@zuck/post/ABC',b=>{const u=url(b,'threads.net','threads.com');return u&&/\/post\//.test(u.pathname)?u.origin+u.pathname.replace(/\/$/,'')+'/embed':null},'mid'),
tgpost:F('Piblikasyon Telegram','Lyen yon piblikasyon nan yon chanèl piblik','https://t.me/telegram/83',b=>{const u=url(b,'t.me');return u&&/^\/\w+\/\d+/.test(u.pathname)?u.origin+u.pathname+'?embed=1':null},'mid'),
lipost:F('Piblikasyon LinkedIn','Lyen “embed” LinkedIn bay la','https://www.linkedin.com/embed/feed/update/urn:li:share:1',same(/^\/embed\//,'linkedin.com'),'mid')
});
add('Dokiman ak sit',{
paj:F('Paj entènèt','Adrès https. Gen sit ki refize parèt','https://example.com',b=>url(b)?.href),
gslides:F('Google Slides','File > Share > Publish to web, epi kole lyen an','https://docs.google.com/presentation/d/e/ID/pub',b=>{const u=url(b,'docs.google.com');return u&&/^\/presentation\/d\/e\//.test(u.pathname)?'https://docs.google.com'+u.pathname.replace(/\/(pub|embed|pubembed).*$/,'')+'/embed?start=true&loop=true&delayms=8000&rm=minimal':null}),
gdocs:F('Google Docs','Lyen “Publish to web” la','https://docs.google.com/document/d/e/ID/pub',b=>{const u=url(b,'docs.google.com');return u&&/^\/document\/d\/e\//.test(u.pathname)?'https://docs.google.com'+u.pathname+'?embedded=true':null}),
gsheets:F('Google Sheets','Lyen “Publish to web” la','https://docs.google.com/spreadsheets/d/e/ID/pubhtml',b=>{const u=url(b,'docs.google.com');return u&&/^\/spreadsheets\/d\/e\//.test(u.pathname)?'https://docs.google.com'+u.pathname+'?widget=false&headers=false&chrome=false':null}),
gcal:F('Google Calendar','Lyen “embed” kalandriye piblik la','https://calendar.google.com/calendar/embed?src=egzanp',same(/^\/calendar\/(u\/\d+\/)?embed/,'calendar.google.com')),
gmap:F('Google Maps','Share > Embed a map, kole adrès src la','https://www.google.com/maps/embed?pb=egzanp',same(/^\/maps\/(embed|d\/embed|d\/u\/\d+\/embed)/,'google.com')),
looker:F('Looker Studio','Lyen “embed” rapò a','https://lookerstudio.google.com/embed/reporting/ID',same(/^\/embed\//,'lookerstudio.google.com')),
powerbi:F('Power BI','Lyen “Publish to web” la','https://app.powerbi.com/view?r=egzanp',same(/^\/(view|reportEmbed)/,'app.powerbi.com')),
tableau:F('Tableau Public','Lyen rapò a','https://public.tableau.com/views/Egzanp/Paj',b=>{const u=url(b,'public.tableau.com');return u&&/^\/views\//.test(u.pathname)?u.origin+u.pathname+'?:embed=y&:showVizHome=no&:toolbar=no':null}),
canva:F('Canva','Share > Embed, kole lyen an','https://www.canva.com/design/ID/view?embed',b=>{const u=url(b,'canva.com');return u&&/^\/design\/.+\/(view|watch)/.test(u.pathname)?u.origin+u.pathname+'?embed':null}),
figma:F('Figma','Lyen fichye piblik la','https://www.figma.com/proto/ID/non',b=>url(b,'figma.com')&&`https://www.figma.com/embed?embed_host=benpub&url=${E(b)}`),
prezi:F('Prezi','Lyen prezantasyon piblik la','https://prezi.com/p/embed/ID/',same(/\/(embed|p\/embed)/,'prezi.com')),
genially:F('Genially','Lyen prezantasyon piblik la','https://view.genially.com/ID',same(/./,'genially.com','genial.ly')),
padlet:F('Padlet','Lyen “embed” la','https://padlet.com/embed/ID',same(/^\/embed\//,'padlet.com')),
airtable:F('Airtable','Lyen “embed” la','https://airtable.com/embed/ID',same(/^\/embed\//,'airtable.com')),
miro:F('Miro','Lyen “live-embed” la','https://miro.com/app/live-embed/ID/',same(/^\/app\/(live-)?embed\//,'miro.com')),
grafana:F('Grafana','Lyen piblik tablo a','https://egzanp.grafana.net/public-dashboards/ID',same(/public-dashboards|d-solo|\/d\//))
});
/* Done an dirèk ki pase pa sèvè BenPub la */
const wait=(s,c)=>H(s)+P(c?.e||'Ap chaje...',7),nx={net:1,live:1},src=t=>`<p style="font-size:max(3cqmin,9px);opacity:.75">${t}</p>`;
const WN={clearsky:'Syèl klè',fair:'Bèl tan',partlycloudy:'Kèk nyaj',cloudy:'Nyaj',fog:'Bouya',lightrain:'Ti lapli',rain:'Lapli',heavyrain:'Gwo lapli',snow:'Nèj',sleet:'Lapli ak nèj',thunder:'Loraj'};
const cond=y=>{y=String(y||'').split('_')[0];return/thunder/.test(y)?'thunder':/snow/.test(y)?'snow':/sleet/.test(y)?'sleet':/heavyrain/.test(y)?'heavyrain':/lightrain/.test(y)?'lightrain':/rain/.test(y)?'rain':WN[y]?y:'cloudy'};
const ic=(y,z)=>{const c=cond(y),sun=`<circle cx="50" cy="50" r="19" fill="currentColor"/>${[...Array(8)].map((_,i)=>`<line x1="50" y1="14" x2="50" y2="23" stroke="currentColor" stroke-width="6" stroke-linecap="round" transform="rotate(${i*45} 50 50)"/>`).join('')}`,cl=`<path d="M28 68a15 15 0 0 1 2-30 21 21 0 0 1 40-3 17 17 0 0 1 2 33z" fill="currentColor"/>`,dr=n=>[...Array(n)].map((_,i)=>`<line x1="${34+i*32/(n-1||1)}" y1="76" x2="${30+i*32/(n-1||1)}" y2="90" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>`).join('');
 return`<svg viewBox="0 0 100 100" style="width:${z}cqmin;height:${z}cqmin;flex:none">${c==='clearsky'?sun:c==='fair'||c==='partlycloudy'?`<g transform="translate(18 -14) scale(.75)" opacity=".6">${sun}</g>${cl}`:c==='fog'?[38,52,66].map(y=>`<line x1="20" y1="${y}" x2="80" y2="${y}" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>`).join(''):c==='thunder'?cl+'<path d="M52 66 40 84h11l-5 14 17-20H52l6-12z" fill="currentColor"/>':c==='snow'||c==='sleet'?cl+[34,50,66].map(x=>`<circle cx="${x}" cy="83" r="4.5" fill="currentColor"/>`).join(''):c==='cloudy'?cl:cl+dr(c==='lightrain'?2:c==='rain'?3:5)}</svg>`};
const T=(c,f)=>Math.round(f?c*9/5+32:c)+'°',far=x=>/f/i.test(x||''),WS=src('Meteyo: MET Norway, CC BY 4.0'),wx=(c,st)=>net('weather?q='+E(c),st);
add('Meteyo ak nouvèl',{
meteo:['Meteyo kounye a','vil | F oswa C. Oswa latitid,lonjitid | C','Meteyo','Pòtoprens | C',(s,st)=>{const[c='',u]=rows(s)[0]||[],d=wx(c,st);if(!d?.now)return wait(s,d);return H(s,7)+`<div style="display:flex;align-items:center;gap:6cqmin">${ic(d.now.y,38)}<div>${N(T(d.now.t,far(u)),36)}${P(WN[cond(d.now.y)],7)}</div></div>`+P(`${d.name}, imidite ${Math.round(d.now.h)}%, van ${Math.round(d.now.w*3.6)} km/è`,5)+WS},nx],
meteo5:['Meteyo 5 jou','vil | F oswa C','Meteyo semèn nan','Miami | F',(s,st)=>{const[c='',u]=rows(s)[0]||[],d=wx(c,st);if(!d?.days)return wait(s,d);return B((s.title?s.title+', ':'')+d.name,8)+`<div style="display:grid;grid-template-columns:repeat(${d.days.length},1fr);gap:2cqmin;text-align:center;width:100%">${d.days.map(x=>`<div><p style="font-size:5.5cqmin">${DAYS[new Date(x.d+'T12:00').getDay()]}</p>${ic(x.y,16)}<p style="font-size:8cqmin;font-weight:600;line-height:1.1">${T(x.max,far(u))}</p><p style="font-size:5.5cqmin">${T(x.min,far(u))}</p></div>`).join('')}</div>`+WS},nx],
meteov:['Meteyo plizyè vil','Yon vil pa liy (jiska 6): vil | F oswa C','Meteyo','Pòtoprens | C\nKap Ayisyen | C\nMiami | F\nNew York | F',(s,st)=>H(s,8)+`<div class="wc">${rows(s).slice(0,6).map(([c,u])=>{const d=wx(c,st);return`<div style="display:flex;gap:2cqmin;align-items:center">${d?.now?ic(d.now.y,16):''}<div><strong style="font-size:11cqmin">${d?.now?T(d.now.t,far(u)):'...'}</strong><span>${esc(c)}</span></div></div>`}).join('')}</div>`+WS,nx],
rss:['Nouvèl, youn apre lòt','Lyen fil RSS la. Verifye ou gen dwa montre l','Nouvèl','https://www.rfi.fr/fr/rss',(s,st)=>{const d=net('rss?url='+E((s.body||'').trim()),st);if(!d?.items?.length)return wait(s,d);const x=d.items[Math.floor(Date.now()/10000)%d.items.length];return H(s,6)+B(x.t,x.t.length<50?12:x.t.length<100?9:7)+src('Sous: '+esc(d.title))},nx],
rsslis:['Nouvèl, lis','Lyen fil RSS la. Verifye ou gen dwa montre l','Dènye nouvèl','https://www.rfi.fr/fr/rss',(s,st)=>{const d=net('rss?url='+E((s.body||'').trim()),st);if(!d?.items?.length)return wait(s,d);return H(s,8)+`<ul style="font-size:4.6cqmin">${d.items.slice(0,5).map(x=>`<li style="padding:.4em 0"><span>${esc(x.t.slice(0,110))}</span></li>`).join('')}</ul>`+src('Sous: '+esc(d.title))},nx],
fx:['To chanj an dirèk','lajan baz | lòt lajan separe ak espas','To chanj','USD | HTG DOP EUR CAD',(s,st)=>{const[a='USD',b='']=rows(s)[0]||[],d=net('fx?base='+E(a),st);if(!d?.rates)return wait(s,d);return H(s,8)+P('1 '+a.toUpperCase()+' =',6)+ul(b.toUpperCase().split(/[\s,]+/).filter(Boolean).slice(0,6).map(k=>[k,d.rates[k]?d.rates[k].toFixed(2):'?']))+src('<a href="https://www.exchangerate-api.com" style="color:inherit">Rates By Exchange Rate API</a>. To referans, yon fwa pa jou')},nx],
seyis:['Tranblemanntè ki pase','vil | distans an km. Sa pa yon sistèm alèt','Tranblemanntè nan zòn nan','Pòtoprens | 500',(s,st)=>{const[c='',k='500']=rows(s)[0]||[],d=net('quake?q='+E(c)+'&km='+num(k),st);if(!d?.list)return wait(s,d);return H(s,8)+(d.list.length?ul(d.list.map(x=>[`${x.m.toFixed(1)}, ${x.km} km`,fd(new Date(x.at))])):P('Okenn ki depase 2.5 nan 7 dènye jou yo',6.5))+src('Sous: USGS. Sa pa yon sistèm alèt')},nx]
});
window.BP_WX=(d,f)=>d.name+': '+T(d.now.t,f)+(f?'F':'C')+', '+WN[cond(d.now.y)]+' (MET Norway)';
return A};
