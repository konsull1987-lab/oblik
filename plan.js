// 📐 План приміщень: заміри стінами → схема поверху → обміри об'єкта для КП (точні стіни, вікна, двері).
// Завантажується при першому відкритті плану (як kompl.js). Один план на об'єкт: plans/{id об'єкта} (на двох — duo_plans).
// Розміри всередині плану — в сантиметрах; в обміри об'єкта (sites.rooms) ідуть у метрах, з точними стінами в полі pw.
{
const DIR=[[1,0],[0,1],[-1,0],[0,-1]];
const TYPES={win:"Вікно",door:"Двері",arch:"Арка"};
const DOOR_H=205; // стандартна висота дверей, см
const NAMES=["Кімната","Спальня","Вітальня","Дитяча","Кухня","Санвузол","Ванна","Туалет","Коридор","Балкон"];
const uid=()=>Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-5);
const clone=o=>JSON.parse(JSON.stringify(o));
const fm=cm=>cm==null||!isFinite(cm)?"—":(cm/100).toFixed(2).replace(".",",");
const f2=v=>(Math.round(v*100)/100).toFixed(2).replace(".",",");
const fin=cm=>cm==null?"":String(Math.round(cm));
// «320» — см; «3,2» або «3» (ціле до 20 у стінах і висоті) — метри
function parseLen(s,big,zero){ s=String(s??"").trim().replace(",","."); if(!s) return null; const n=parseFloat(s); if(zero&&n===0) return 0; if(!isFinite(n)||n<=0) return null; const v=Math.round(/\./.test(s)||(big&&n<20)?n*100:n); return v>0?v:null }
const eqTxt=v=>v>0?"= "+fm(v)+" м":"";
// довжина стрічки на кімнату: до 60 — метри, більше — сантиметри; зберігаємо в см
function parseM(s){ s=String(s??"").trim().replace(",","."); if(!s) return null; const n=parseFloat(s); if(!isFinite(n)||n<=0) return null; return Math.round(/\./.test(s)||n<=60?n*100:n) }

/* ---------- геометрія (см, вісь y донизу, стіни за годинниковою стрілкою) ---------- */
function polyPts(r){ let x=0,y=0,d=0; const p=[[0,0]]; (r.walls||[]).forEach(w=>{ if(!(w.len>0)) return; x+=DIR[d][0]*w.len; y+=DIR[d][1]*w.len; p.push([x,y]); d=(d+(w.turn==="L"?3:1))%4 }); return p }
function geo(r){ let P,gap=0,lens;
  if(r.shape==="rect"){ if(!(r.L>0&&r.W>0)) return null; P=[[0,0],[r.L,0],[r.L,r.W],[0,r.W]]; lens=[r.L,r.W,r.L,r.W] }
  else if(r.shape==="poly"){ const ws=r.walls||[]; if(ws.length<3||ws.some(w=>!(w.len>0))) return null; const p=polyPts(r); const e=p.pop(); gap=Math.hypot(e[0],e[1]); P=p; lens=ws.map(w=>w.len) }
  else return null;
  let a=0; P.forEach((p,i)=>{ const q=P[(i+1)%P.length]; a+=p[0]*q[1]-q[0]*p[1] });
  return {P,lens,gap,area:Math.abs(a)/2/1e4,perim:lens.reduce((s,v)=>s+v,0)/100} }
const rot=([x,y],k)=>k===1?[-y,x]:k===2?[-x,-y]:k===3?[y,-x]:[x,y];
function place(r){ const g=geo(r);
  if(!g){ const x=r.x||0,y=r.y||0; return {ph:true,bb:{x1:x,y1:y,x2:x+200,y2:y+200}} }
  let Q=g.P.map(p=>rot(p,r.rot||0)); const mx=Math.min(...Q.map(p=>p[0])), my=Math.min(...Q.map(p=>p[1]));
  Q=Q.map(p=>[p[0]-mx+(r.x||0),p[1]-my+(r.y||0)]); const xs=Q.map(p=>p[0]), ys=Q.map(p=>p[1]);
  return Object.assign({},g,{Q,segs:Q.map((p,i)=>[p,Q[(i+1)%Q.length]]),bb:{x1:Math.min(...xs),y1:Math.min(...ys),x2:Math.max(...xs),y2:Math.max(...ys)}}) }
function roomStat(r){ const g=geo(r); if(!g) return null; const h=r.H||0; let open=0,rev=0,revA=0,sill=0,win=0,door=0,arch=0; const wo=g.lens.map(()=>0);
  (r.ops||[]).forEach(o=>{ if(!(o.w>0&&o.h>0)||o.wall>=g.lens.length) return; const a=o.w*o.h/1e4; open+=a; wo[o.wall]+=a; if(o.lk) return; // спільний проєм: площа стіни менша, але укоси й кількість — у джерела
    rev+=(o.w+2*o.h)/100; revA+=(o.w+2*o.h)*(o.dep||0)/1e4; if(o.type==="win"){ win++; sill+=o.w/100 } else if(o.type==="door") door++; else arch++ });
  const gross=g.perim*h/100;
  return {g,floor:g.area,perim:g.perim,gross,open,net:Math.max(0,gross-open),rev,revA,sill,win,door,arch,wallNet:g.lens.map((l,i)=>Math.max(0,l*h/1e4-wo[i]))} }
function sumRooms(rooms){ const t={floor:0,perim:0,gross:0,open:0,net:0,rev:0,revA:0,sill:0,win:0,door:0,arch:0,draft:0,none:[],n:0};
  rooms.forEach(r=>{ const s=roomStat(r); if(!s){ t.none.push(r.name||"без назви"); return } t.n++; if(r.status!=="ok") t.draft++; for(const k of ["floor","perim","gross","open","net","rev","revA","sill","win","door","arch"]) t[k]+=s[k] }); return t }
// товщина стіни: ширина укосу проєму на ній + 7 см коробки вікна чи дверей (найбільша з проємів стіни); немає укосів — невідома
const BOX=7;
const wallTh=(r,i)=>{ let t=0; (r.ops||[]).forEach(o=>{ if(o.wall===i&&o.dep>0) t=Math.max(t,o.dep+BOX) }); return t||null };
// бік кімнати на плані (l, r, t, b — за напрямком назовні) і товщина стін з цього боку
function sideTh(r,side){ const p=place(r); if(p.ph) return 0; let t=0; p.segs.forEach(([a,b],i)=>{ const dx=b[0]-a[0], dy=b[1]-a[1], L=Math.hypot(dx,dy)||1, ox=dy/L, oy=-dx/L; // назовні = −(внутрішня нормаль)
    const sd=Math.abs(ox)>.9?(ox>0?"r":"l"):Math.abs(oy)>.9?(oy>0?"b":"t"):""; if(sd===side) t=Math.max(t,wallTh(r,i)||0) }); return t }
const gapLR=(a,b)=>Math.max(sideTh(a,"l"),sideTh(b,"r")), gapTB=(a,b)=>Math.max(sideTh(a,"t"),sideTh(b,"b"));
function overlap(a,b,c,d,T){ T=T||3;
  if(Math.abs(a[1]-b[1])<T&&Math.abs(c[1]-d[1])<T&&Math.abs(a[1]-c[1])<T) return Math.max(0,Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0]))-Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0])));
  if(Math.abs(a[0]-b[0])<T&&Math.abs(c[0]-d[0])<T&&Math.abs(a[0]-c[0])<T) return Math.max(0,Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1]))-Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1])));
  return 0 }
function neighbours(fl,r){ const A=place(r); if(A.ph) return []; const out=[]; fl.rooms.forEach(o=>{ if(o===r) return; const B=place(o); if(B.ph) return; let t=0; A.segs.forEach(([a,b])=>B.segs.forEach(([c,d])=>t+=overlap(a,b,c,d,62))); if(t>5) out.push([o.name||"без назви",t]) }); return out }
function inside(P,x,y){ let c=false; for(let i=0,j=P.length-1;i<P.length;j=i++){ const [a,b]=P[i],[d,e]=P[j]; if((b>y)!==(e>y)&&x<(d-a)*(y-b)/(e-b)+a) c=!c } return c }
function segDist(x,y,[a,b],[c,d]){ const dx=c-a,dy=d-b,l=dx*dx+dy*dy||1; let k=((x-a)*dx+(y-b)*dy)/l; k=Math.max(0,Math.min(1,k)); return Math.hypot(x-a-k*dx,y-b-k*dy) }
function labelPt(Q,bb){ let best=[(bb.x1+bb.x2)/2,(bb.y1+bb.y2)/2],bd=-1; const N=14, cx=best[0], cy=best[1];
  for(let i=1;i<N;i++) for(let j=1;j<N;j++){ const x=bb.x1+(bb.x2-bb.x1)*i/N, y=bb.y1+(bb.y2-bb.y1)*j/N; if(!inside(Q,x,y)) continue; let d=1e9; Q.forEach((p,k)=>{ d=Math.min(d,segDist(x,y,p,Q[(k+1)%Q.length])) }); d-=Math.hypot(x-cx,y-cy)*.02; if(d>bd){ bd=d; best=[x,y] } }
  return best }

/* ---------- малювання ---------- */
// відступ від лівого кута; якщо міряли від правого (fr), рахуємо від протилежного кінця стіни з урахуванням ширини
const offL=(o,L,w)=>o.fr?L-(o.off||0)-(w||0):(o.off||0);
function opsSVG(r,segs,ww,plan){ let s="";
  (r.ops||[]).forEach(o=>{ const sg=segs[o.wall]; if(!sg||!(o.w>0)) return; const [a,b]=sg, L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L], n=[-u[1],u[0]], off=Math.min(Math.max(0,offL(o,L,o.w)),Math.max(0,L-o.w));
    const p1=[a[0]+u[0]*off,a[1]+u[1]*off], p2=[a[0]+u[0]*(off+o.w),a[1]+u[1]*(off+o.w)];
    const ln=(c,w,x)=>`<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}" class="${c}" stroke-width="${w}" ${x||""}/>`;
    const th=plan?(wallTh(r,o.wall)||(o.dep>0?o.dep+BOX:0)):0; if(th) s+=`<polygon points="${p1[0]},${p1[1]} ${p2[0]},${p2[1]} ${p2[0]-n[0]*th},${p2[1]-n[1]*th} ${p1[0]-n[0]*th},${p1[1]-n[1]*th}" class="pl-cut"/>`;
    s+=ln("pl-gp",ww*1.2);
    if(plan&&o.lk&&o.type==="door") return; // спільні двері на плані малює кімната-джерело
    if(o.type==="win") s+=ln("pl-wn",ww*.5);
    else if(o.type==="door"){ const H=o.hg==="r"?p2:p1, E=o.hg==="r"?p1:p2, k=o.sw==="out"?-1:1, q=[H[0]+n[0]*o.w*k,H[1]+n[1]*o.w*k], sw=(q[0]-H[0])*(E[1]-H[1])-(q[1]-H[1])*(E[0]-H[0])>0?1:0;
      s+=`<line x1="${H[0]}" y1="${H[1]}" x2="${q[0]}" y2="${q[1]}" class="pl-dr" stroke-width="${ww*.4}"/><path d="M${q[0]} ${q[1]}A${o.w} ${o.w} 0 0 ${sw} ${E[0]} ${E[1]}" class="pl-dr" fill="none" stroke-width="${ww*.2}" stroke-dasharray="${ww} ${ww}"/>` }
    else s+=ln("pl-ar",ww*.35,`stroke-dasharray="${ww*1.5} ${ww}"`) });
  return s }
function wallLabels(segs,lens,fs,nums){ let s="";
  segs.forEach(([a,b],i)=>{ const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L], n=[-u[1],u[0]], m=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    s+=`<text x="${m[0]-n[0]*fs*.95}" y="${m[1]-n[1]*fs*.95+fs*.35}" font-size="${fs*.8}" text-anchor="middle" class="pl-tm">${fm(lens[i])}</text>`;
    if(nums) s+=`<text x="${m[0]+n[0]*fs*1.1}" y="${m[1]+n[1]*fs*1.1+fs*.35}" font-size="${fs*.85}" text-anchor="middle" class="pl-tw">${i+1}</text>` });
  return s }
/* ---------- точки: електрика, сантехніка, прилади ---------- */
// k — комплекс «точка» з довідника КП (kompl.js); o — робота по об'єкту (прилад, щиток); fx — з яких точок складається прилад [тип, висота від підлоги, см];
// inc — виводи, які вже є в роботі приладу (o), тож у КП окремими точками не йдуть
const PT={
  sock:{g:"e",n:"Розетка",s:"Р",h:30,k:"Точка розетки (прихована проводка)",cnt:1},
  sockp:{g:"e",n:"Силова розетка",s:"С",h:60,k:"Точка розетки (прихована проводка)"},
  appl:{g:"e",n:"Техніка",s:"Тх",h:50,k:"Точка розетки (прихована проводка)"},
  sw:{g:"e",n:"Вимикач",s:"В",h:90,k:"Точка вимикача",cnt:1},
  sconce:{g:"e",n:"Бра",s:"Б",h:170,k:"Точка освітлення: люстра / підвісний світильник",cnt:1},
  box:{g:"e",n:"Розподільча коробка",s:"К",h:240,k:"Розподільча коробка"},
  fan:{g:"e",n:"Витяжний вентилятор",s:"Вт",h:220,k:"Витяжний вентилятор у санвузлі",nt:"Витяжка без центральної установки — у вентканал (санвузол, кухня, комора). Якщо в кімнаті є дифузор «Витяжка» від установки, вентилятор не потрібен."},
  mot:{g:"e",n:"Датчик руху",s:"ДР",h:230,k:"Точка вимикача"},
  motc:{g:"e",n:"Датчик руху стельовий",s:"ДР",ceil:1,cnt:1,dn:1},
  panel:{g:"e",n:"Електрощиток",s:"Щ",h:160,one:1,o:"Електрощит квартирний (до 36 модулів)"},
  lamp:{g:"e",n:"Люстра / світильник",s:"Л",ceil:1,k:"Точка освітлення: люстра / підвісний світильник",cnt:1},
  spot:{g:"e",n:"Точкові світильники",s:"Т",ceil:1,k:"Точка освітлення: точковий світильник у ГКЛ",cnt:1,dn:6},
  cold:{g:"w",n:"Холодна вода",s:"Х",h:50,k:"Точка водопостачання"},
  hot:{g:"w",n:"Гаряча вода",s:"Г",h:50,k:"Точка водопостачання"},
  sew:{g:"s",n:"Каналізація",s:"К",h:40,k:"Точка каналізації"},
  riser:{g:"w",n:"Стояк води (холодна + гаряча)",s:"Ст",h:0,one:1,rk:["cold","hot"]},
  rcold:{g:"w",n:"Ввід лише холодної води",s:"ВХ",h:0,one:1,rk:["cold"]},
  rhot:{g:"w",n:"Стояк гарячої води",s:"СГ",h:0,one:1,rk:["hot"]},
  rsew:{g:"s",n:"Стояк каналізації",s:"СК",h:0,one:1,rk:["sew"]},
  rheat:{g:"w",n:"Стояк опалення",s:"СО",h:0,rk:["heat"]},
  wc:{g:"f",n:"Унітаз",s:"Ун"}, bidet:{g:"f",n:"Біде",s:"Бд"}, hyg:{g:"f",n:"Гігієнічний душ",s:"Гд"},
  sink:{g:"f",n:"Умивальник",s:"Ум"}, bath:{g:"f",n:"Ванна",s:"Ва"}, shower:{g:"f",n:"Душ",s:"Д"},
  ksink:{g:"f",n:"Кухонна мийка",s:"М"}, wash:{g:"f",n:"Пральна машина",s:"П"}, dish:{g:"f",n:"Посудомийка",s:"Пм"},
  boiler:{g:"f",n:"Бойлер",s:"Бл"}, gcol:{g:"f",n:"Газова колонка",s:"ГК"}, kotel:{g:"f",n:"Котел",s:"Кт"}, towel:{g:"f",n:"Рушникосушка",s:"Рш"}, rad:{g:"f",n:"Радіатор",s:"Рд"},
  cab:{g:"m",n:"Шафа",s:"Ш",sz:[120,60],nofl:1}, kcab:{g:"m",n:"Кухонні тумби",s:"КТ",sz:[180,60],nofl:1}};
// прилади: різновиди (vars) — свій розмір sz [вздовж стіни, від стіни] см, fix — стандартний (не редагується), виводи fx,
// робота в КП: o — комплекс довідника, ow — роботи з прайсу [назва, к-сть, од.]; inc — виводи, що вже є в роботі o; gap — відступ від стіни
const MIX=["Установка змішувача простого",1];
Object.assign(PT.wc,{vars:{
  inst:{n:"Підвісний з інсталяцією",sz:[50,74],fix:1,fx:[["cold",100],["sew",23]],o:"Унітаз з інсталяцією",inc:["cold","sew"]},
  floor:{n:"Підлоговий з бачком",sz:[37,68],nofl:1,fix:1,sh:18,fx:[["cold",20],["sew",0]],ow:[["Установка простого унітазу, біде",1]]}}});
Object.assign(PT.bidet,{vars:{
  hung:{n:"Підвісне",sz:[36,54],fix:1,fx:[["cold",25],["hot",25],["sew",20]],ow:[["Установка простого унітазу, біде",1],MIX]},
  floor:{n:"Підлогове",sz:[36,56],nofl:1,fix:1,fx:[["cold",15],["hot",15],["sew",0]],ow:[["Установка простого унітазу, біде",1],MIX]}}});
Object.assign(PT.hyg,{sz:[14,8],fix:1,fx:[["cold",60],["hot",60]],ow:[["Монтаж гігієнічного душу",1]]});
Object.assign(PT.sink,{vars:{
  wall:{n:"Підвісний",sz:[60,45]},
  vanity:{n:"На тумбі",sz:[60,46],nofl:1},
  counter:{n:"Накладний на стільницю",sz:[80,50],nofl:1},
  corner:{n:"Кутовий",sz:[40,40]}},fx:[["cold",55],["hot",55],["sew",45]],o:"Умивальник із сифоном і змішувачем",mo:"sink"});
Object.assign(PT.bath,{vars:{
  rect:{n:"Прямокутна",sz:[170,70],nofl:1,fx:[["cold",80],["hot",80],["sew",0]],o:"Ванна",mo:"bath",ask:1,sh:12},
  corner:{n:"Кутова / асиметрична",sz:[150,150],nofl:1,fx:[["cold",80],["hot",80],["sew",0]],mo:"bath",ask:1,sh:12,ow:[["Установка ванни асиметричної",1],MIX,["Герметизація ванни силіконом",3,"м.п."]]},
  free:{n:"Окремостояча",sz:[170,80],gap:15,nofl:1,fx:[["cold",0],["hot",0],["sew",0]],mo:"bathfree",ask:1,ow:[["Установки ванни простої",1],["Установка змішувача окремостоячого(підлоговий)",1]]}}});
Object.assign(PT.shower,{vars:{
  tray:{n:"Піддон",sz:[90,90],nofl:1,sh:8,mo:"shower",ow:[["Установка та підключення душового піддону (готового)",1],MIX]},
  cabin:{n:"Душова кабіна",sz:[90,90],nofl:1,sh:10,ow:[["Установка душової кабіни простої",1]]},
  walk:{n:"Трап у рівень з підлогою",sz:[120,90],mo:"shower",o:"Душовий піддон з плитки в рівень з підлогою",ow:[MIX]}},fx:[["cold",110],["hot",110],["sew",0]]});
Object.assign(PT.ksink,{vars:{
  single:{n:"Одна чаша",sz:[50,50]},
  wing:{n:"З крилом",sz:[80,50],mxf:.34},
  double:{n:"Дві чаші",sz:[80,50]}},fx:[["cold",50],["hot",50],["sew",45]],ow:[MIX],nofl:1,mo:"ksink"});
Object.assign(PT.wash,{nofl:1,vars:{
  wash:{n:"Пральна",sz:[60,60],fx:[["cold",80],["sew",60],["sockp",100]],ow:[["Установка та підключення пральної, сушильної машини",1]]},
  column:{n:"Пральна + сушильна колоною",sz:[60,60],fx:[["cold",80],["sew",60],["sockp",100],["sockp",180]],ow:[["Установка та підключення пральної, сушильної машини",2]]}}});
Object.assign(PT.dish,{nofl:1,sz:[60,60],fx:[["cold",40],["sew",40],["sockp",40]],ow:[["Підключення посудомийної машини",1]]});
Object.assign(PT.boiler,{vars:{
  vert:{n:"Вертикальний",sz:[45,45]},
  hor:{n:"Горизонтальний",sz:[80,45]}},fx:[["cold",120],["hot",120],["sockp",170]],o:"Бойлер електричний",inc:["cold","hot"]});
Object.assign(PT.boiler,{hw:1});
const HW_NT="Гаряча вода на цьому поверсі рахується звідси, якщо немає стояка гарячої. Газ і димохід підключає газова служба — у КП їх немає.", OBV="Обв'язка котла (один котел - 4 точки) - від";
Object.assign(PT.gcol,{hw:1,vars:{
  std:{n:"Звичайна",sz:[35,25],fx:[["cold",110],["hot",110]]},
  turbo:{n:"Турбо, з розеткою",sz:[40,25],fx:[["cold",110],["hot",110],["sockp",200]]}},ow:[["Установка та підключення бойлера",1]],
  nt:HW_NT+" Окремої роботи «колонка» в прайсі немає — у КП піде «Установка та підключення бойлера»."});
Object.assign(PT.kotel,{vars:{
  dbl:{n:"Газовий двоконтурний",sz:[42,32],fx:[["cold",110],["hot",110],["sockp",150]],o:"Котел газовий двоконтурний",inc:["cold","hot"],hw:1,nt:HW_NT},
  single:{n:"Одноконтурний + бойлер непрямого нагріву",sz:[100,55],fx:[["cold",110],["hot",110],["sockp",150]],ow:[["Установка настінного одноконтурного котла з бойлером",1],[OBV,4,"точка"]],inc:["cold","hot"],hw:1,nt:HW_NT},
  el:{n:"Електричний, лише опалення",sz:[40,25],fx:[["sockp",150]],ow:[["Монтаж електричного котла",1],[OBV,2,"точка"]],nt:"Лише опалення: гарячу воду рахуємо від стояка, бойлера чи колонки."},
  solid:{n:"Твердопаливний, лише опалення",sz:[50,75],nofl:1,fx:[["sockp",100]],ow:[["Установка твердопаливного котла",1],[OBV,2,"точка"]],nt:"Лише опалення: гарячу воду рахуємо від стояка, бойлера чи колонки. Димохід — окремо."}}});
// техніка: kw — потужність, ln — лінія (ded — окрема від щитка, room — розетки приміщення), bk — бажано на резерв
Object.assign(PT.appl,{vars:{
  oven:{n:"Духова шафа",s:"Дш",h:50,kw:3.5,ln:"ded"},
  cook:{n:"Варильна поверхня",s:"Вп",h:50,kw:7.2,ln:"ded"},
  ac:{n:"Кондиціонер",s:"Кд",h:220,kw:2.5,ln:"ded"},
  fridge:{n:"Холодильник",s:"Хл",h:30,kw:0.3,ln:"room",bk:1},
  hood:{n:"Витяжка",s:"Вт",h:220,kw:0.2,ln:"room"},
  mw:{n:"Мікрохвильовка",s:"Мх",h:110,kw:1.2,ln:"room"},
  other:{n:"Інша (вкажіть потужність)",s:"Тх",h:50,kw:2,ln:"ded"}}});
// електрика приладів (для щитка): kw, ln, w — волога лінія (диф. автомат), a — свій номінал автомата
Object.assign(PT.wash.vars.wash,{el:{kw:2.2,ln:"ded",w:1,nm:"Пральна машина"}});
Object.assign(PT.wash.vars.column,{el:{kw:2.2,ln:"ded",w:1,nm:"Пральна / сушильна"}});
PT.wash.vars.dryer={n:"Сушильна окремо",sz:[60,60],fx:[["sew",60],["sockp",100]],ow:[["Установка та підключення пральної, сушильної машини",1]],el:{kw:2.5,ln:"ded",w:1,nm:"Сушильна машина"}};
Object.assign(PT.dish,{el:{kw:2,ln:"ded",w:1,nm:"Посудомийка"}});
Object.assign(PT.boiler,{el:{kw:2,ln:"ded",w:1,nm:"Бойлер"}});
Object.assign(PT.gcol.vars.turbo,{el:{kw:0.1,ln:"room"}});
Object.assign(PT.kotel.vars.dbl,{el:{kw:0.15,ln:"ded",a:10,bk:1,nm:"Котел"}});
Object.assign(PT.kotel.vars.single,{el:{kw:0.2,ln:"ded",a:10,bk:1,nm:"Котел"}});
Object.assign(PT.kotel.vars.el,{el:{kw:9,ln:"ded",nm:"Електрокотел"}});
Object.assign(PT.kotel.vars.solid,{el:{kw:0.1,ln:"ded",a:10,bk:1,nm:"Насос котла"}});
// змішувач: mo — де може стояти (питаємо для ванни), mx — частка ширини, де змішувач за замовчуванням
const MIXO={bath:[["wl","на стіні, біля лівого краю"],["wm","на стіні, посередині"],["wr","на стіні, біля правого краю"],["sl","на сусідній стіні зліва"],["sr","на сусідній стіні справа"],["rim","на борту ванни"]],
  shower:[["wm","на стіні за душем"],["sl","на сусідній стіні зліва"],["sr","на сусідній стіні справа"]],
  bathfree:[["fl","окремостоячий, з підлоги"],["wm","на стіні"]],sink:[["on","на умивальнику"],["wall","на стіні"]],ksink:[["on","на мийці"],["wall","на стіні"]]};
Object.assign(PT.towel,{vars:{
  water:{n:"Водяна",sz:[50,10],fx:[["hot",60],["hot",120]]},
  el:{n:"Електрична",sz:[50,10],fx:[["sockp",60]]}},ow:[["Установка та підключення рушникоосушки",1]]});
Object.assign(PT.rad,{vars:{
  panel:{n:"Панельний",sz:[100,10],o:"Радіатор опалення"},
  sect:{n:"Секційний",sz:[80,12],o:"Радіатор опалення"},
  vert:{n:"Вертикальний",sz:[45,10],ow:[["Установка радіатора опалення вертикального, чавунного",1]]}},fx:[]});
/* ---------- вентиляція ----------
   установка (vunit): cap — м³/год; «Підібрати» — за сумою дифузорів або площею; dec — децентралізована в стіну, без повітропроводів; exo — лише витяжка
   приплив / витяжка (vsup / vext) — дифузори на стелі; vout — вихід на фасад чи дах (забір і викид) */
const VCAP=[150,250,350,500,800], VM2=2, VOD={150:125,250:160,350:200,500:200,800:250,300:160};
const vEl=kw=>({kw,ln:"ded",a:10,nm:"Вентустановка"}), vFx=[["sockp",230],["sew",40]];
Object.assign(PT,{
  vunit:{g:"v",n:"Вентустановка",s:"ВУ",nt:"У КП — рядок «Вентиляція за планом»: установка, повітропроводи до дифузорів, вихід на фасад, шумоглушники, пусконалагодження. Живлення (окрема лінія) і дренаж конденсату — виводами самі.",vars:{
    auto:{n:"Підібрати за площею",sz:[80,55],fix:1,fx:vFx,el:vEl(.2)},
    c150:{n:"150 м³/год · до 75 м²",cap:150,sz:[60,45],fix:1,fx:vFx,el:vEl(.1)},
    c250:{n:"250 м³/год · до 125 м²",cap:250,sz:[70,50],fix:1,fx:vFx,el:vEl(.15)},
    c350:{n:"350 м³/год · до 175 м²",cap:350,sz:[80,55],fix:1,fx:vFx,el:vEl(.2)},
    c500:{n:"500 м³/год · до 250 м²",cap:500,sz:[100,60],fix:1,fx:vFx,el:vEl(.3)},
    c800:{n:"800 м³/год · до 400 м²",cap:800,sz:[120,70],fix:1,fx:vFx,el:vEl(.5)},
    dec:{n:"Децентралізована, в стіну (1 кімната)",dec:1,cap:50,sz:[25,12],fix:1,fx:[["sockp",200]],el:{kw:.02,ln:"room"},nt:"Одна кімната до ~25 м²: свердлиться отвір Ø160 у зовнішній стіні, повітропроводи й дифузори не потрібні."},
    ext:{n:"Лише витяжка (канальний вентилятор)",exo:1,cap:300,sz:[35,35],fix:1,fx:[["sockp",230]],el:{kw:.1,ln:"room"},nt:"Витягує з кухні й санвузлів через дифузори «Витяжка»; приплив — через віконні чи стінові клапани."}}},
  vout:{g:"v",n:"Вихід на фасад / дах",s:"Фс",h:250,one:1},
  vsup:{g:"v",n:"Приплив (дифузор)",s:"Пр",ceil:1,cnt:1,dn:1},
  vext:{g:"v",n:"Витяжка (дифузор)",s:"Вж",ceil:1,cnt:1,dn:1}});
// властивості конкретної точки з урахуванням різновиду (vk — ключ різновиду)
const ptDef=p=>{ const d=PT[p.t]; if(!d||!d.vars) return d; const vk=p.v&&d.vars[p.v]?p.v:Object.keys(d.vars)[0]; return {...d,...d.vars[vk],n:d.n,vk} };
const fxW=p=>{ const d=ptDef(p); return d?.sz?(!d.fix&&p.W>0?p.W:d.sz[0]):0 }, fxD=p=>{ const d=ptDef(p); return d?.sz?(!d.fix&&p.D>0?p.D:d.sz[1]):0 };
const PT_GR=[["⚡ Електрика",["sock","sockp","appl","sw","mot","sconce","box","panel"]],["🚿 Сантехніка",["wc","bidet","hyg","sink","bath","shower","ksink","wash","dish","boiler","gcol","kotel","towel","rad"]],["💧 Точки і стояки",["cold","hot","sew","riser","rcold","rsew","rheat"]],["🌀 Вентиляція",["fan","vunit","vout"]],["🪑 Меблі (без теплої підлоги)",["cab","kcab"]]];
const ptLay=t=>t==="fan"?"v":PT[t]?.g==="e"?"e":PT[t]?.g==="m"?"m":PT[t]?.g==="v"?"v":"w";
const ptHasE=d=>d.g==="e"||(d.fx||[]).some(f=>PT[f[0]].g==="e"), ptHasW=d=>d.g==="w"||d.g==="s"||(d.fx||[]).some(f=>PT[f[0]].g!=="e");
// точка на плані: на стіні — off від лівого кута, трохи всередину кімнати; на стелі — над назвою кімнати
function ptXY(p,segs,c,rad,ww,k,cl){ if(p.wall>=0&&segs[p.wall]){ const [a,b]=segs[p.wall], L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L], n=[-u[1],u[0]], W=fxW(p), o=Math.min(Math.max(0,p.off==null?L/2:offL(p,L,W)+W/2),L), d=W?ww/2+(ptDef(p).gap||0)+fxD(p)/2:ww/2+rad*1.15;
    return [a[0]+u[0]*o+n[0]*d,a[1]+u[1]*o+n[1]*d] }
  return [c[0]+((k||0)-((cl||1)-1)/2)*rad*2.5,c[1]-rad*4.2] }
// стеля: де стоять світильники й дифузори. cm — спосіб: c — по центру, w — від двох стін (ca/da, cb/db, крок sp), g — сіткою (rows, mg),
// l — уздовж стіни (ca, da від стіни, mg від кутів), p — по периметру (da від стін). Відстані — см.
const CEIL_M={c:"По центру",w:"Від стін",g:"Сіткою",l:"Уздовж стіни",p:"По периметру"};
const ceilDef=p=>p.cm&&CEIL_M[p.cm]?p.cm:(p.t==="spot"&&(p.n||1)>1?"g":"c");
function ceilGeo(segs,c){ const P=segs.map(q=>q[0]), xs=P.map(q=>q[0]), ys=P.map(q=>q[1]), bb={x1:Math.min(...xs),x2:Math.max(...xs),y1:Math.min(...ys),y2:Math.max(...ys)};
  const W=i=>{ const [a,b]=segs[i], L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L]; return {a,b,L,u,nn:[-u[1],u[0]]} };
  const off=(i,d)=>{ const w=W(i); return {p:[w.a[0]+w.nn[0]*d,w.a[1]+w.nn[1]*d],u:w.u} };
  const X=(l1,l2)=>{ const den=l1.u[0]*l2.u[1]-l1.u[1]*l2.u[0]; if(Math.abs(den)<1e-6) return null; const t=((l2.p[0]-l1.p[0])*l2.u[1]-(l2.p[1]-l1.p[1])*l2.u[0])/den; return [l1.p[0]+l1.u[0]*t,l1.p[1]+l1.u[1]*t] };
  const q=[(bb.x1+bb.x2)/2,(bb.y1+bb.y2)/2], ctr=P.length>2&&inside(P,q[0],q[1])?q:c;
  const dist=(i,pt)=>{ const w=W(i); return (pt[0]-w.a[0])*w.nn[0]+(pt[1]-w.a[1])*w.nn[1] };
  const par=(i,j)=>Math.abs(W(i).u[0]*W(j).u[1]-W(i).u[1]*W(j).u[0])<.1;
  const longest=()=>segs.reduce((b,_,i)=>W(i).L>W(b).L?i:b,0);
  return {P,bb,W,off,X,ctr,dist,par,longest,N:segs.length} }
const ceilA=(G,p)=>p.ca!=null&&p.ca<G.N?p.ca:G.longest();
const ceilB=(G,p,a)=>{ if(p.cb!=null&&p.cb<G.N&&!G.par(a,p.cb)) return p.cb; for(let k=1;k<G.N;k++){ const j=(a+k)%G.N; if(!G.par(a,j)) return j } return null };
// усі точки світильника на стелі (для n>1 — кожен окремо); k — котрий це предмет «по центру» в кімнаті (щоб не накладались)
// окремі зсуви світильників групи: io[k] = [уздовж, поперек найдовшої стіни], см — група лишається, кожен може стояти по-своєму
function ceilXY(r,p,segs,c){ const o=ceilXY0(r,p,segs,c); if(!p.io?.some(Boolean)||!segs?.length) return o; const w=ceilGeo(segs,c), W=w.W(w.longest());
  return o.map((q,k)=>{ const d=p.io[k]; return d?[q[0]+W.u[0]*d[0]+W.nn[0]*d[1],q[1]+W.u[1]*d[0]+W.nn[1]*d[1]]:q }) }
function ceilXY0(r,p,segs,c){ const n=Math.max(1,p.n||1), m=ceilDef(p); if(!segs?.length) return Array.from({length:n},()=>c);
  const G=ceilGeo(segs,c), out=[], sh=l=>{ if(!(p.gx||p.gy)) return l; const w=G.W(G.longest()); return l.map(q=>[q[0]+w.u[0]*(p.gx||0)+w.nn[0]*(p.gy||0),q[1]+w.u[1]*(p.gx||0)+w.nn[1]*(p.gy||0)]) };
  if(m==="w"){ const a=ceilA(G,p), b=ceilB(G,p,a), da=p.da??Math.round(G.dist(a,G.ctr)), db=b==null?0:p.db??Math.round(G.dist(b,G.ctr)), sp=p.sp||100;
    const o=b==null?G.ctr:G.X(G.off(a,da),G.off(b,db))||G.ctr, u=G.W(a).u; for(let k=0;k<n;k++) out.push([o[0]+u[0]*sp*k*(G.dist(b??a,[o[0]+u[0],o[1]+u[1]])>=G.dist(b??a,o)?1:-1),o[1]+u[1]*sp*k*(G.dist(b??a,[o[0]+u[0],o[1]+u[1]])>=G.dist(b??a,o)?1:-1)]); return out }
  if(m==="l"){ const a=ceilA(G,p), w=G.W(a), d=p.da??40, mg=Math.min(p.mg??40,w.L/2); for(let k=0;k<n;k++){ const t=n>1?mg+(w.L-2*mg)*k/(n-1):w.L/2; out.push([w.a[0]+w.u[0]*t+w.nn[0]*d,w.a[1]+w.u[1]*t+w.nn[1]*d]) } return out }
  if(m==="p"&&G.N>2){ const d=p.da??30, V=segs.map((_,i)=>G.X(G.off((i+G.N-1)%G.N,d),G.off(i,d))||segs[i][0]), L=V.map((v,i)=>Math.hypot(V[(i+1)%G.N][0]-v[0],V[(i+1)%G.N][1]-v[1])), T=L.reduce((x,y)=>x+y,0)||1;
    for(let k=0;k<n;k++){ let t=(k+.5)*T/n, i=0; while(i<G.N-1&&t>L[i]){ t-=L[i]; i++ } const v=V[i], w=V[(i+1)%G.N], f=L[i]?t/L[i]:0; out.push([v[0]+(w[0]-v[0])*f,v[1]+(w[1]-v[1])*f]) } return out }
  if(m==="g"){ const {x1,x2,y1,y2}=G.bb, Wd=x2-x1, Hd=y2-y1, mg=Math.max(0,Math.min(p.mg??50,Wd/2-5,Hd/2-5)), R=Math.max(1,Math.min(n,p.rows>0?p.rows:Math.round(Math.sqrt(n*Hd/(Wd||1)))||1)), C=Math.ceil(n/R);
    const sx=C>1?(Wd-2*mg)/(C-1):0, sy=R>1?(Hd-2*mg)/(R-1):0; let k=0;
    for(let i=0;i<R&&k<n;i++){ const m2=Math.min(C,n-k), x0=C>1?x1+mg+(C-m2)*sx/2:(x1+x2)/2; for(let j=0;j<m2;j++,k++) out.push([C>1?x0+j*sx:x0,R>1?y1+mg+i*sy:(y1+y2)/2]) } return sh(out) }
  // по центру: кілька — у ряд уздовж довшої стіни; інші предмети «по центру» в цій кімнаті трохи зсуваються
  const cs=(r.pts||[]).filter(q=>q.wall<0&&ceilDef(q)==="c"), k0=Math.max(0,cs.indexOf(p)), sh0=(k0?(k0%2?1:-1)*Math.ceil(k0/2)*55:0), {x1,x2,y1,y2}=G.bb, hor=x2-x1>=y2-y1;
  for(let k=0;k<n;k++){ const t=(n>1?((k+.5)/n-.5)*(hor?x2-x1:y2-y1):0)+sh0; out.push(hor?[G.ctr[0]+t,G.ctr[1]]:[G.ctr[0],G.ctr[1]+t]) } return sh(out) }
function ceilDesc(r,p){ let d0=ceilDesc0(r,p); if(d0&&(p.gx||p.gy)&&["g","c"].includes(ceilDef(p))) d0+=`, зсунуто на ${fin(Math.abs(p.gx||0))} / ${fin(Math.abs(p.gy||0))} см`;
  const n=Math.max(1,p.n||1), mv=(p.io||[]).slice(0,n).map((d,k)=>d?k:-1).filter(k=>k>=0), s=roomStat(r); if(!d0||!mv.length||!s) return d0;
  const P=s.g.P, xs=P.map(q=>q[0]), ys=P.map(q=>q[1]), segs=P.map((q,i)=>[q,P[(i+1)%P.length]]), cc=labelPt(P,{x1:Math.min(...xs),y1:Math.min(...ys),x2:Math.max(...xs),y2:Math.max(...ys)}), G=ceilGeo(segs,cc), a=ceilA(G,p), b=ceilB(G,p,a), xy=ceilXY(r,p,segs,cc);
  return d0+"; окремо: "+mv.map(k=>`№${k+1} — ${fin(Math.abs(G.dist(a,xy[k])))} см від ст.${a+1}${b!=null?`, ${fin(Math.abs(G.dist(b,xy[k])))} см від ст.${b+1}`:""}`).join("; ") }
function ceilDesc0(r,p){ const m=ceilDef(p), n=Math.max(1,p.n||1), s=roomStat(r), segs=s?s.g.P.map((q,i,P)=>[q,P[(i+1)%P.length]]):[]; if(!segs.length) return "";
  const G=ceilGeo(segs,[0,0]), a=ceilA(G,p);
  if(m==="w"){ const b=ceilB(G,p,a); return `від ст.${a+1} — ${fin(p.da??Math.round(G.dist(a,G.ctr)))} см, від ст.${b==null?"?":b+1} — ${b==null?"":fin(p.db??Math.round(G.dist(b,G.ctr)))+" см"}${n>1?`, крок ${fin(p.sp||100)} см`:""}` }
  if(m==="l") return `уздовж ст.${a+1}: ${fin(p.da??40)} см від стіни, ${fin(p.mg??40)} см від кутів`;
  if(m==="p") return `по периметру, ${fin(p.da??30)} см від стін`;
  if(m==="g"){ const {x1,x2,y1,y2}=G.bb, R=Math.max(1,Math.min(n,p.rows>0?p.rows:Math.round(Math.sqrt(n*(y2-y1)/((x2-x1)||1)))||1)); return `сітка ${R}×${Math.ceil(n/R)}, ${fin(p.mg??50)} см від стін` }
  return n>1?"по центру, у ряд":"по центру" }
// датчик руху: які світильники кімнати вмикає (ctl — список id; немає — усі)
function motEd(r,p){ const lt=(r.pts||[]).filter(q=>["lamp","spot","sconce"].includes(q.t)&&!q.ms);
  return `<div style="margin-bottom:10px"><div class="pl-sec" style="margin:0 0 6px">Вмикає світло</div>${lt.length?`<div class="pl-row">${lt.map(q=>`<button class="pl-chip${!p.ctl||p.ctl.includes(q.id)?" on":""}" data-a="motCtl" data-id="${esc(q.id)}">${esc(PT[q.t].n)}${(q.n||1)>1?" ×"+q.n:""}</button>`).join("")}</div>`:`<p class="pl-mut" style="margin:0">У кімнаті ще немає світильників без вбудованого датчика.</p>`}
   <p class="pl-hint" style="margin:6px 0 0">${p.t==="mot"?"Настінний 180° — ставлять навпроти входу на 2,2–2,5 м.":"Стельовий 360° — по центру зони проходу."} Те, що він вмикає, не потребує вимикача. У КП: датчик${p.t==="mot"?" і точка, як для вимикача":", встановлення і кабель від групи світла"}.</p></div>` }
/* ---------- групи світла: вимикач → клавіші → світильники ----------
   вимикач: kk — клавіш на кожному посту (1–3), n — постів у рамці; разом K = n·kk
   люстра, точкові, бра, LED-ділянка: sw — "<id вимикача>:<клавіша>" (вимикач будь-якої кімнати поверху), "-" — без вимикача;
   люстра на дві групи — g2, друга клавіша sw2; без sw — перша клавіша першого вимикача своєї кімнати, якщо світло не на датчику руху */
const LT=["lamp","spot","sconce"], CIRC_C=["#f59e0b","#2563eb","#dc2626","#9333ea","#0891b2","#db2777","#65a30d","#78350f"];
const swKk=p=>Math.min(3,Math.max(1,+p.kk||1)), swK=p=>Math.max(1,p.n||1)*swKk(p);
const swCab=K=>K+1<=5?[K+1]:[5,K-3], cabTxt=l=>l.map(n=>n+"×1,5").join(" + ");
const flOf=r=>P?.floors.find(f=>f.rooms.includes(r))||null;
function roomSws(r){ const lens=roomStat(r)?.g.lens||[]; return (r.pts||[]).filter(p=>p.t==="sw"&&p.wall>=0).map(p=>({p,x:lens[p.wall]?(p.off==null?lens[p.wall]/2:offL(p,lens[p.wall],0)):0})).sort((a,b)=>a.p.wall-b.p.wall||a.x-b.x).map(o=>o.p) }
const keyLab=(r,p,k)=>"В"+(roomSws(r).indexOf(p)+1)+(swK(p)>1?"·"+(k+1):"");
function lightCtl(fl,r,o,isLed,second){ if(!isLed&&o.ms&&!second) return {ms:1}; const ref=second?o.sw2:o.sw;
  if(ref==="-"&&!second) return null;
  if(ref&&ref!=="-"&&fl){ const [id,kk]=ref.split(":"); for(const q of fl.rooms){ const p=(q.pts||[]).find(x=>x.id===id&&x.t==="sw"); if(p){ const k=+kk||0; return {r:q,p,k:k<swK(p)?k:0} } } }
  if(second){ const c=lightCtl(fl,r,o,isLed); return c?.p?{...c,k:Math.min(c.k+1,swK(c.p)-1)}:null }
  const m=(r.pts||[]).find(q=>(q.t==="mot"||q.t==="motc")&&(!q.ctl||!isLed&&q.ctl.includes(o.id))); if(m) return {mot:m};
  const own=roomSws(r)[0]; return own?{r,p:own,k:0}:null }
// усі клавіші поверху з кольорами і що на них; by — світильник → клавіша (або датчик / null)
function circuits(fl){ const C=new Map(), by=new Map(); let i=0;
  fl.rooms.forEach(r=>roomSws(r).forEach(p=>{ for(let k=0;k<swK(p);k++) C.set(p.id+":"+k,{r,p,k,c:CIRC_C[i++%CIRC_C.length],L:[]}) }));
  const add=(c,key,it)=>{ const e=c?.p?C.get(c.p.id+":"+c.k):null; if(e) e.L.push(it); by.set(key,e||c) };
  fl.rooms.forEach(r=>{ (r.pts||[]).forEach(q=>{ if(!LT.includes(q.t)) return; add(lightCtl(fl,r,q,0),q.id,{r,q}); if(q.t==="lamp"&&q.g2&&!q.ms) add(lightCtl(fl,r,q,0,1),q.id+"#2",{r,q,s:1}) });
    (r.led||[]).forEach(l=>add(lightCtl(fl,r,l,1),"led:"+l.id,{r,l})) });
  return {C,by} }
function ctlTxt(CC,r,key){ const e=CC?.by.get(key); if(!e) return "без вимикача"; if(e.ms) return "вбудований датчик"; if(e.mot) return "датчик руху"; return (e.r!==r?(e.r.name||"Приміщення")+" · ":"")+keyLab(e.r,e.p,e.k) }
const cdot=c=>`<span class="pl-cdot" style="background:${c}"></span>`;
// вимикач: клавіші, яке світло на кожній, кабель
function swEd(r,p){ const fl=FL(); if(!fl) return ""; const {C}=circuits(fl), K=swK(p), lt=(r.pts||[]).filter(q=>LT.includes(q.t)&&!q.ms), ls=(r.led||[]).filter(l=>ledLen(r,l)>0);
  const nm=(q,s2)=>esc(PT[q.t].n)+((q.n||1)>1?" ×"+q.n:"")+(q.g2?(s2?" · гр. 2":" · гр. 1"):""), id=it=>it.l?"led:"+it.l.id:it.q.id;
  const items=[...lt.flatMap(q=>[{r,q},...(q.g2?[{r,q,s:1}]:[])]),...ls.map(l=>({r,l}))];
  let h=`<div style="margin-bottom:10px"><div class="pl-sec" style="margin:0 0 6px">Клавіші й що вмикають</div><div class="pl-row" style="margin-bottom:8px">${[1,2,3].map(k=>`<button class="pl-chip${swKk(p)===k?" on":""}" data-a="swKk" data-v="${k}">${k===1?"1 клавіша":k+" клавіші"}${(p.n||1)>1?" на пост":""}</button>`).join("")}</div>`;
  for(let k=0;k<K;k++){ const e=C.get(p.id+":"+k); if(!e) continue; const has=it=>e.L.some(x=>x.r===it.r&&(x.l?x.l===it.l:x.q===it.q&&!!x.s===!!it.s)), extra=e.L.filter(x=>x.r!==r);
    h+=`<div class="pl-row" style="margin-bottom:6px;align-items:center">${cdot(e.c)}<b style="min-width:46px">${keyLab(r,p,k)}</b>${items.map(it=>`<button class="pl-chip${has(it)?" on":""}" data-a="swSet" data-k="${k}" data-id="${id(it)}" data-s="${it.s?1:""}">${it.l?"LED: "+esc(ledName(r,it.l)):nm(it.q,it.s)}</button>`).join("")}${extra.map(it=>`<button class="pl-chip on" data-a="swSet" data-k="x" data-rid="${esc(it.r.id)}" data-id="${id(it)}" data-s="${it.s?1:""}">${esc(it.r.name||"Приміщення")}: ${it.l?"LED":nm(it.q,it.s)} ✕</button>`).join("")}${items.length||extra.length?"":`<span class="pl-mut">У кімнаті ще немає світла</span>`}</div>` }
  return h+`<p class="pl-hint" style="margin:4px 0 0">Кабель від розподільчої коробки до вимикача: <b>ВВГнг ${cabTxt(swCab(K))}</b> — фаза і ${K} ${K===1?"провід":K<5?"проводи":"проводів"} на клавіші. Колір клавіші — колір її світла на кресленні. Світло іншої кімнати (санвузол, гардероб) прив'язуйте в самому світильнику.</p></div>` }
// світильник чи LED: яка клавіша вмикає (своя кімната, інші кімнати, без вимикача), люстра на дві групи
let ltOther=0;
function ltSwEd(r,o,isLed){ const fl=FL(); if(!fl) return ""; const {C,by}=circuits(fl), cur=by.get(isLed?"led:"+o.id:o.id), own=roomSws(r), oth=fl.rooms.filter(x=>x!==r&&!place(x).ph).flatMap(x=>roomSws(x).map(p=>({r:x,p})));
  const kc=(rr,p,s2,cc)=>Array.from({length:swK(p)},(_,k)=>{ const e=C.get(p.id+":"+k); return e?`<button class="pl-chip${cc?.p===p&&cc.k===k?" on":""}" data-a="ltSw" data-v="${p.id}:${k}" data-s="${s2?1:""}">${cdot(e.c)}${rr!==r?esc(rr.name||"Приміщення")+" · ":""}${keyLab(rr,p,k)}</button>`:"" }).join("");
  const row=(s2,cc)=>own.map(p=>kc(r,p,s2,cc)).join("")+(ltOther||(cc?.r&&cc.r!==r)?oth.map(x=>kc(x.r,x.p,s2,cc)).join(""):oth.length?`<button class="pl-chip" data-a="ltSwO">Інші кімнати…</button>`:"");
  let h=`<div style="margin-bottom:10px"><div class="pl-sec" style="margin:0 0 6px">Вмикає</div><div class="pl-row" style="margin-bottom:6px">${row(0,cur)}<button class="pl-chip${o.sw==="-"?" on":""}" data-a="ltSw" data-v="-">Без вимикача</button></div>`;
  if(cur?.mot) h+=`<p class="pl-hint" style="margin:0 0 6px">Зараз вмикає датчик руху. Виберіть клавішу, якщо потрібен ще й вимикач.</p>`;
  else if(!cur&&o.sw!=="-") h+=`<p class="pl-hint" style="margin:0 0 6px">${own.length||oth.length?"Виберіть клавішу.":"Поставте вимикач на стіні («⚡ точка» → Вимикач) — тут з'являться його клавіші."}</p>`;
  if(!isLed&&o.t==="lamp"){ h+=`<div class="pl-row" style="margin-bottom:6px"><button class="pl-chip${o.g2?" on":""}" data-a="ltG2">Люстра на 2 групи</button></div>`; if(o.g2) h+=`<div class="pl-row" style="margin-bottom:6px"><span class="pl-mut">Група 2:</span>${row(1,by.get(o.id+"#2"))}</div>` }
  if(!isLed) h+=`<p class="pl-hint" style="margin:0">Кабель від коробки до ${o.t==="spot"?"світильників":"світильника"}: <b>ВВГнг ${o.g2?"4×1,5":"3×1,5"}</b>${o.g2?" — дві фази на дві групи, нуль і земля":""}.</p>`;
  return h+`</div>` }
// лінії від вимикача до його світла (колір клавіші); geoOf(кімната) → {segs,c} або null
function circLines(fl,r,geoOf,rad,ww){ const G=geoOf(r); if(!G) return ""; const CC=circuits(fl); let s="";
  roomSws(r).forEach(p=>{ const a=ptXY(p,G.segs,G.c,rad,ww,0,0); for(let k=0;k<swK(p);k++){ const e=CC.C.get(p.id+":"+k); if(!e?.L.length) continue; const pts=[];
    e.L.forEach(it=>{ const g=geoOf(it.r); if(!g) return; if(it.l){ const f=ledFeed(it.r,it.l); if(f&&g.segs[f.w]) pts.push({xy:wallXY(g.segs[f.w],f.x)}) } else if(it.q.wall<0) ceilXY(it.r,it.q,g.segs,g.c).forEach(xy=>pts.push({xy})); else if(g.segs[it.q.wall]) pts.push({xy:ptXY(it.q,g.segs,g.c,rad,ww,0,0)}) });
    if(!pts.length) continue; let d=`M${a[0]} ${a[1]}`; nnOrder(a,pts).forEach(x=>{ d+=`L${x.xy[0]} ${x.xy[1]}` });
    s+=`<path d="${d}" fill="none" stroke="${e.c}" stroke-width="${ww*.34}" stroke-dasharray="${ww*1.2} ${ww*.8}" stroke-linejoin="round" opacity=".9" class="pl-nop"/>` } });
  return s }
// розгортка: траси груп щитка на цій стіні — магістраль 15 см під стелею (або в підлозі) і спуски до точок; світло — жовте, розетки — зелені, окремі лінії — малинові
function nzElev(r,i,L,H,fs){ const fl=flOf(r), sp=fl?nzWall(fl,place(r).segs[i],L):[]; return sp.map(([a,b])=>`<rect x="${a}" y="0" width="${b-a}" height="${H}" class="pl-nzw"/><text x="${(a+b)/2}" y="${fs*.7}" font-size="${fs*.55}" text-anchor="middle" class="pl-nzt">🚫</text>`).join("") }
function trunkElev(r,i,L,H,Y,fs){ if(!lay.e||exp==="w") return ""; const fl=flOf(r); if(!fl) return ""; const E=elDesign(fl), pn=E.panel, sg=place(r).segs[i]; if(!pn||!sg) return "";
  const cut=nzWall(fl,sg,L), hl=(x1,x2,y,cls,w)=>{ let o="", a=x1; cut.filter(([p,q])=>q>x1&&p<x2).forEach(([p,q])=>{ if(p>a) o+=`<line x1="${a}" y1="${y}" x2="${p}" y2="${y}" class="${cls}" stroke-width="${w}"/>`; a=Math.max(a,q) }); if(a<x2) o+=`<line x1="${a}" y1="${y}" x2="${x2}" y2="${y}" class="${cls}" stroke-width="${w}"/>`; return o };
  const [A,B]=sg, end=xy=>Math.hypot(xy[0]-A[0],xy[1]-A[1])<=Math.hypot(xy[0]-B[0],xy[1]-B[1])?0:L, onW=x=>!!x&&x.r===r&&x.wi===i, pw=pn.r===r&&pn.q.wall===i, pnX=pw?Math.min(Math.max(0,pn.q.off==null?L/2:offL(pn.q,L,0)),L):0;
  let s="", lab="", n=0; const sw=fs*.1;
  E.gs.forEach(g=>{ const ord=g.ord||[]; if(!ord.length||!ord.some(onW)&&!pw) return; const ceil=g.mode==="ceil", ty=ceil?Y(H-15)+n*fs*.46:Y(0)-fs*.2-n*fs*.46, k=g.k==="L"?"L":g.k==="D"?(g.items[0]?.t==="wf"?"F":"D"):"S", xs=[]; n++;
    if(!ord.some(onW)) xs.push(pnX,end(ord[0].xy));
    ord.forEach((x,j)=>{ if(!onW(x)) return; xs.push(x.wx); const pv=ord[j-1], nx=ord[j+1];
      if(!pv) xs.push(pw?pnX:end(pn.xy)); else if(!onW(pv)) xs.push(end(pv.xy));
      if(nx&&!onW(nx)) xs.push(end(nx.xy)) });
    const x1=Math.min(...xs), x2=Math.max(...xs);
    s+=hl(x1,x2,ty,"pl-tr pl-tr-"+k,sw*1.7);
    if(pw) s+=`<line x1="${pnX}" y1="${ty}" x2="${pnX}" y2="${Y(pn.h)}" class="pl-tr pl-tr-${k}" stroke-width="${sw}"/>`;
    ord.filter(onW).forEach(x=>{ const y=Y(x.h); if(Math.abs(y-ty)>1) s+=`<line x1="${x.wx}" y1="${ty}" x2="${x.wx}" y2="${y}" class="pl-tr pl-tr-${k}" stroke-width="${sw}"/>`;
      if(x.t==="sw"&&x.q) lab+=`<text x="${x.wx+fs*.2}" y="${(ty+y)/2}" font-size="${fs*.4}" class="pl-trt pl-trt-${k}">${cabTxt(swCab(swK(x.q)))}</text>` });
    const dx=ord.filter(onW).map(x=>x.wx), lx=dx.length?Math.min(...dx)+fs*.18:x1+fs*.15;
    lab+=`<text x="${Math.max(fs*.1,Math.min(lx,L-fs*3.2))}" y="${ceil?ty+fs*.4:ty-fs*.12}" font-size="${fs*.38}" class="pl-trt pl-trt-${k}">гр.${g.n} · ${grpCab(g)}</text>` });
  return s+lab }
function ceilEd(r,p){ const s=roomStat(r); if(!s) return ""; const m=ceilDef(p), n=Math.max(1,p.n||1), segs=s.g.P.map((q,i,P)=>[q,P[(i+1)%P.length]]), G=ceilGeo(segs,[0,0]), a=ceilA(G,p), b=ceilB(G,p,a);
  const ch=(act,v,on,l)=>`<button class="pl-chip${on?" on":""}" data-a="${act}" data-v="${v}">${l}</button>`, ws=(act,cur,skip)=>Array.from({length:G.N},(_,i)=>skip&&skip(i)?"":ch(act,i,cur===i,"Ст. "+(i+1))).join("");
  const f=(lb,k,v,ph)=>`<div><label class="pl-lb" for="pl-c-${k}">${lb}</label><div class="pl-inp"><input id="pl-c-${k}" data-cf="${k}" inputmode="${k==="rows"?"numeric":"decimal"}" autocomplete="off" value="${v!=null&&v!==""?(k==="rows"?v:fin(v)):""}" placeholder="${ph}">${k==="rows"?"":`<span class="pl-eq" id="pl-eqc-${k}">${eqTxt(v)}</span>`}</div></div>`;
  let b2="";
  if(m==="w") b2=`<div class="pl-row" style="margin-bottom:6px"><span class="pl-mut">Від стіни:</span>${ws("ceilWa",a)}</div><div class="pl-row" style="margin-bottom:8px"><span class="pl-mut">і від стіни:</span>${ws("ceilWb",b,i=>i===a||G.par(a,i))}</div>
    <div class="pl-g2">${f(`До стіни ${a+1}, см`,"da",p.da,fin(Math.round(G.dist(a,G.ctr))))}${b!=null?f(`До стіни ${b+1}, см`,"db",p.db,fin(Math.round(G.dist(b,G.ctr)))):""}${n>1?f("Крок між ними, см","sp",p.sp,"100"):""}</div>`;
  else if(m==="l") b2=`<div class="pl-row" style="margin-bottom:8px"><span class="pl-mut">Уздовж стіни:</span>${ws("ceilWa",a)}</div><div class="pl-g2">${f("Від стіни, см","da",p.da,"40")}${f("Від кутів, см","mg",p.mg,"40")}</div>`;
  else if(m==="g") b2=`<div class="pl-g2">${f("Рядів","rows",p.rows,"авто")}${f("Від стін, см","mg",p.mg,"50")}</div>`;
  else if(m==="p") b2=`<div class="pl-g2">${f("Від стін, см","da",p.da,"30")}</div>`;
  return `<div style="margin-bottom:10px"><div class="pl-sec" style="margin:0 0 6px">Де на стелі</div><div class="pl-row" style="margin-bottom:8px">${Object.entries(CEIL_M).filter(([k])=>n>1||!["g","l","p"].includes(k)||k==="l").map(([k,l])=>ch("ceilM",k,m===k,l)).join("")}</div>${b2}
   ${n>1?`<div class="pl-row" style="margin-top:8px"><span class="pl-mut">Пальцем тягну:</span>${ch("grpAll",0,!grpAll,"Один світильник")}${ch("grpAll",1,grpAll,"Усю групу")}${(p.io||[]).slice(0,n).some(Boolean)?`<button class="pl-b pl-sm" data-a="ioClr">↺ Вирівняти окремі (${(p.io||[]).slice(0,n).filter(Boolean).length})</button>`:""}</div>`:""}
   <p class="pl-hint" style="margin:6px 0 0"><span id="plCeilD">${esc(ceilDesc(r,p))}</span>. Номери стін — як на схемі вгорі${n>1?"; номери світильників — біля кожного, коли точку відкрито":""}.${n===1&&p.t==="spot"?" Кількість більше 1 — з'являться «Сіткою» і «По периметру».":""}</p></div>` }
// точки: електрика, сантехніка, прилади ---------- (маркер для вставки нижче)
// примітиви для значків і приладів
const sR=(x,y,w,h,rx,c)=>`<rect x="${x}" y="${y}" width="${Math.max(0,w)}" height="${Math.max(0,h)}" rx="${rx||0}" class="${c||"pl-fo"}"/>`;
const sC=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${Math.max(0,r)}" class="${c||"pl-fo"}"/>`;
const sE=(x,y,rx,ry,c)=>`<ellipse cx="${x}" cy="${y}" rx="${Math.max(0,rx)}" ry="${Math.max(0,ry)}" class="${c||"pl-fo"}"/>`;
const sL=(x1,y1,x2,y2,c)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${c||"pl-fl2"}"/>`;
// змішувач: зверху — корпус на стіні і злив; спереду — корпус, ручка, злив
const mixT=(x,y,s)=>sR(x-s,y-s*.35,s*2,s*.7,s*.2,"pl-mix")+sL(x,y,x,y+s*1.5,"pl-mixl");
const mixF=(cx,cy)=>sR(cx-8,cy-3,16,6,2.5,"pl-mix")+`<path d="M${cx+5} ${cy+3}v5h6" class="pl-mixl"/>`+sL(cx-2,cy-3,cx+3,cy-10,"pl-mixl");
// прилади зверху: локальні координати — x уздовж стіни (0…W), y від стіни в кімнату (0…D)
const FXTOP={
  vunit:(W,D)=>sR(0,0,W,D,3,"pl-vu")+sL(0,0,W,D,"pl-vux")+sL(W,0,0,D,"pl-vux"),
  "vunit.dec":(W,D)=>sR(0,0,W,D,2,"pl-vu")+sC(W/2,D*.6,Math.min(W,D)*.32,"pl-fi"),
  "vunit.ext":(W,D)=>sR(0,0,W,D,3,"pl-vu")+sC(W/2,D/2,Math.min(W,D)*.36,"pl-fi"),
  "wc.inst":(W,D)=>sR(0,0,W,20,1,"pl-fbox")+sR(W/2-9,6,18,8,1,"pl-mix")+sE(W/2,47,17,27)+sE(W/2,49,11,18,"pl-fi"),
  "wc.floor":(W,D)=>sR(W/2-18,0,36,18,3)+sE(W/2,18+(D-18)/2,W*.47,(D-18)/2)+sE(W/2,20+(D-18)/2,W*.3,(D-18)/2-8,"pl-fi"),
  bidet:(W,D)=>sE(W/2,D/2+2,W*.47,D/2-2)+sE(W/2,D/2+4,W*.3,D/2-10,"pl-fi")+sC(W/2,9,2.5,"pl-mix"),
  hyg:(W,D)=>sR(W/2-5,0,10,4,1,"pl-mix")+sC(W/2,6,2.5,"pl-mix"),
  sink:(W,D)=>sR(0,0,W,D,4)+sE(W/2,D*.56,W*.36,D*.32,"pl-fi")+sC(W/2,D*.56,2.5,"pl-fd")+mixT(W/2,4,5),
  "sink.corner":(W,D,p)=>`<g${p?.fr?` transform="matrix(-1 0 0 1 ${W} 0)"`:""}><path d="M0 0H${W}Q${W} ${D} 0 ${D}Z" class="pl-fo"/>${sC(W*.36,D*.36,Math.min(W,D)*.22,"pl-fi")}${sC(W*.36,D*.36,2.2,"pl-fd")}${mixT(Math.max(6,W*.14),3,4)}</g>`,
  "bath.rect":(W,D,p)=>{ const m=p?mixOpt(p):"wr"; if(m==="sl"||m==="sr"){ const xe=m==="sl"?3:W-3, dr=m==="sl"?24:W-24; return sR(0,0,W,D,6)+sR(7,7,W-14,D-14,Math.max(0,Math.min(D/2-7,22)),"pl-fi")+sC(dr,D/2,3.5,"pl-fd")+sR(xe-2,D/2-7,4,14,1.5,"pl-mix")+sL(xe,D/2,m==="sl"?xe+12:xe-12,D/2,"pl-mixl") }
    const mx=m==="wl"?24:m==="wm"?W/2:W-24, dr=m==="wl"?24:W-24; return sR(0,0,W,D,6)+sR(7,7,W-14,D-14,Math.max(0,Math.min(D/2-7,22)),"pl-fi")+sC(dr,D/2,3.5,"pl-fd")+mixT(mx,m==="rim"?9:3,7) },
  "bath.corner":(W,D)=>`<path d="M0 0H${W}V${D*.42}A${W*.58} ${D*.58} 0 0 1 ${W*.42} ${D}H0Z" class="pl-fo"/><path d="M8 8H${W-8}V${D*.42}A${W*.58-8} ${D*.58-8} 0 0 1 ${W*.42} ${D-8}H8Z" class="pl-fi"/>`+sC(W*.3,D*.3,3.5,"pl-fd")+mixT(W*.3,3,7),
  "bath.free":(W,D)=>sE(W/2,D/2,W/2,D/2)+sE(W/2,D/2,W/2-8,D/2-8,"pl-fi")+sC(W-26,D/2,3.5,"pl-fd")+sC(W+9,D/2,4,"pl-mix"),
  "shower.tray":(W,D,p)=>{ const m=p?mixOpt(p):"wm", xe=m==="sl"?3:W-3; return sR(0,0,W,D,3)+sL(4,4,W-4,D-4)+sL(W-4,4,4,D-4)+sC(W/2,D/2,4,"pl-fd")+(m==="sl"||m==="sr"?sR(xe-2,D/2-7,4,14,1.5,"pl-mix")+sL(xe,D/2,m==="sl"?xe+10:xe-10,D/2,"pl-mixl"):mixT(W/2,3,6)) },
  "shower.cabin":(W,D)=>`<path d="M0 0H${W}V${D*.5}Q${W} ${D} ${W/2} ${D}Q0 ${D} 0 ${D*.5}Z" class="pl-glass2"/>`+sR(4,4,W-8,D*.55,3,"pl-fi")+sC(W/2,D*.4,4,"pl-fd")+mixT(W/2,3,6),
  "shower.walk":(W,D)=>sR(0,0,W,D,0,"pl-fi")+sR(W*.15,6,W*.7,4,1,"pl-fd")+sL(W,0,W,D*.85,"pl-glass")+mixT(W/2,3,6),
  "ksink.single":(W,D)=>sR(0,0,W,D,3)+sR(W*.14,D*.18,W*.72,D*.66,5,"pl-fi")+sC(W/2,D*.51,2.5,"pl-fd")+mixT(W/2,4,5),
  "ksink.wing":(W,D)=>sR(0,0,W,D,3)+sR(W*.08,D*.18,W*.52,D*.66,5,"pl-fi")+sC(W*.34,D*.51,2.5,"pl-fd")+[.68,.75,.82,.89].map(k=>sL(W*k,D*.22,W*k,D*.8)).join("")+mixT(W*.34,4,5),
  "ksink.double":(W,D)=>sR(0,0,W,D,3)+sR(W*.06,D*.2,W*.42,D*.62,4,"pl-fi")+sR(W*.52,D*.2,W*.42,D*.62,4,"pl-fi")+sC(W*.27,D*.51,2.5,"pl-fd")+sC(W*.73,D*.51,2.5,"pl-fd")+mixT(W/2,4,5),
  wash:(W,D)=>sR(0,0,W,D,4)+sC(W/2,D*.55,Math.min(W,D)*.33)+sC(W/2,D*.55,Math.min(W,D)*.22,"pl-fi"),
  dish:(W,D)=>sR(0,0,W,D,3)+[.32,.52,.72].map(k=>sL(W*.12,D*k,W*.88,D*k)).join(""),
  "boiler.vert":(W,D)=>sC(W/2,D/2,Math.min(W,D)/2)+sC(W/2,D/2,Math.min(W,D)/2-5,"pl-fi"),
  "boiler.hor":(W,D)=>sR(0,0,W,D,D/2.2)+sR(6,6,W-12,D-12,(D-12)/2.2,"pl-fi"),
  gcol:(W,D)=>sR(0,0,W,D,3)+sC(W/2,D/2,Math.min(W,D)*.28,"pl-fi")+sC(W/2,D/2,Math.min(W,D)*.1,"pl-fd"),
  "kotel.dbl":(W,D)=>sR(0,0,W,D,3)+sR(4,4,W-8,D-8,2,"pl-fi")+sC(W/2,D/2,Math.min(W,D)*.2,"pl-fd"),
  "kotel.single":(W,D)=>{ const k=Math.min(42,W*.45), b=Math.min(W-k-6,D); return sR(0,0,k,Math.min(32,D),3)+sR(4,4,k-8,Math.min(32,D)-8,2,"pl-fi")+sC(k/2,Math.min(32,D)/2,5,"pl-fd")+sC(W-b/2,b/2,b/2)+sC(W-b/2,b/2,b/2-5,"pl-fi") },
  "kotel.el":(W,D)=>sR(0,0,W,D,3)+sR(4,4,W-8,D-8,2,"pl-fi")+sL(W*.3,D/2,W*.7,D/2),
  "kotel.solid":(W,D)=>sR(0,0,W,D,3)+sR(W*.15,D-9,W*.7,6,1,"pl-fi")+sC(W/2,D*.35,Math.min(W,D)*.16,"pl-fd"),
  towel:(W,D)=>sR(0,0,W,D,2)+sC(4,D/2,2.5,"pl-fd")+sC(W-4,D/2,2.5,"pl-fd"),
  rad:(W,D)=>{ const nf=Math.max(2,Math.round(W/8)); return sR(0,0,W,D,2)+Array.from({length:nf-1},(_,k)=>sL((k+1)*W/nf,1.5,(k+1)*W/nf,D-1.5)).join("") },
  cab:(W,D)=>sR(0,0,W,D,1,"pl-fur")+sL(0,0,W,D,"pl-fl2")+sL(W,0,0,D,"pl-fl2"),
  kcab:(W,D)=>sR(0,0,W,D,1,"pl-fur")+sL(0,D-4,W,D-4,"pl-fl2")+Array.from({length:Math.max(0,Math.round(W/60)-1)},(_,k)=>sL((k+1)*W/Math.round(W/60),D-4,(k+1)*W/Math.round(W/60),D,"pl-fl2")).join("")};
// прилади спереду (розгортка): x — лівий край, W — ширина, Y(h) — висота від підлоги
const wcBowl=(x,W,Y,foot)=>`<path d="M${x+W*.04} ${Y(42)}H${x+W*.96}Q${x+W*.92} ${Y(18)} ${x+W*.64} ${Y(15)}${foot?`V${Y(0)}H${x+W*.36}V${Y(15)}`:`H${x+W*.36}`}Q${x+W*.08} ${Y(18)} ${x+W*.04} ${Y(42)}Z" class="pl-fo"/>`;
const finsV=(x,W,y1,y2,Y)=>{ const nf=Math.max(2,Math.round(W/8)); return Array.from({length:nf-1},(_,k)=>sL(x+(k+1)*W/nf,Y(y2-3),x+(k+1)*W/nf,Y(y1+3))).join("") };
const FXF={
  vunit:(x,W,Y)=>sR(x,Y(265),W,40,3,"pl-vu")+sL(x,Y(265),x+W,Y(225),"pl-vux")+sL(x+W,Y(265),x,Y(225),"pl-vux"),
  "vunit.dec":(x,W,Y)=>sR(x,Y(240),W,W,4,"pl-vu")+sC(x+W/2,Y(240-W/2),W*.32,"pl-fi"),
  "vunit.ext":(x,W,Y)=>sR(x,Y(265),W,35,3,"pl-vu")+sC(x+W/2,Y(247),W*.3,"pl-fi"),
  "wc.inst":(x,W,Y)=>sR(x-6,Y(120),W+12,120,1,"pl-fbox")+sR(x+W/2-12,Y(116),24,15,2,"pl-mix")+wcBowl(x+(W-36)/2,36,Y,0),
  "wc.floor":(x,W,Y)=>sR(x+W*.08,Y(82),W*.84,38,3)+sC(x+W/2,Y(86),2.5,"pl-mix")+wcBowl(x,W,Y,1),
  "bidet.hung":(x,W,Y)=>wcBowl(x,W,Y,0)+mixF(x+W/2,Y(47)),
  "bidet.floor":(x,W,Y)=>wcBowl(x,W,Y,1)+mixF(x+W/2,Y(47)),
  hyg:(x,W,Y)=>mixF(x+W/2,Y(60))+`<path d="M${x+W/2} ${Y(57)}q-10 16 4 26" class="pl-mixl"/>`+sR(x+W/2+2,Y(84),5,10,1,"pl-mix"),
  "sink.wall":(x,W,Y)=>`<path d="M${x} ${Y(85)}H${x+W}V${Y(81)}Q${x+W*.92} ${Y(64)} ${x+W/2} ${Y(64)}Q${x+W*.08} ${Y(64)} ${x} ${Y(81)}Z" class="pl-fo"/>`+sL(x+W/2,Y(64),x+W/2,Y(44))+mixF(x+W/2,Y(92)),
  "sink.corner":(x,W,Y)=>`<path d="M${x} ${Y(85)}H${x+W}V${Y(81)}Q${x+W*.9} ${Y(66)} ${x+W/2} ${Y(66)}Q${x+W*.1} ${Y(66)} ${x} ${Y(81)}Z" class="pl-fo"/>`+sL(x+W/2,Y(66),x+W/2,Y(46))+mixF(x+W/2,Y(92)),
  "sink.vanity":(x,W,Y)=>sR(x+2,Y(82),W-4,70,2)+sL(x+W/2,Y(78),x+W/2,Y(16))+sL(x+W/2-5,Y(60),x+W/2-5,Y(50),"pl-mixl")+sL(x+W/2+5,Y(60),x+W/2+5,Y(50),"pl-mixl")+sR(x,Y(87),W,5,1,"pl-fi")+mixF(x+W/2,Y(94)),
  "sink.counter":(x,W,Y)=>sR(x-5,Y(85),W+10,4,1,"pl-fi")+sR(x,Y(81),W,71,2,"pl-fbox")+`<path d="M${x+W*.2} ${Y(85)}Q${x+W*.2} ${Y(100)} ${x+W/2} ${Y(100)}Q${x+W*.8} ${Y(100)} ${x+W*.8} ${Y(85)}Z" class="pl-fo"/>`+mixF(x+W/2,Y(112)),
  "bath.rect":(x,W,Y,p)=>{ const m=p?mixOpt(p):"wr", mx=m==="wl"?24:m==="wm"?W/2:W-24; return sR(x,Y(55),W,55,4)+sL(x+5,Y(49),x+W-5,Y(49))+(m==="sl"||m==="sr"?"":mixF(x+mx,Y(m==="rim"?60:80))) },
  "bath.corner":(x,W,Y,p)=>{ const m=p?mixOpt(p):"wr", mx=m==="wl"?24:m==="wm"?W/2:W-24; return sR(x,Y(55),W,55,4)+sL(x+5,Y(49),x+W-5,Y(49))+(m==="sl"||m==="sr"?"":mixF(x+mx,Y(m==="rim"?60:80))) },
  "bath.free":(x,W,Y)=>`<path d="M${x} ${Y(62)}Q${x+W*.06} ${Y(6)} ${x+W*.22} ${Y(6)}H${x+W*.78}Q${x+W*.94} ${Y(6)} ${x+W} ${Y(62)}Z" class="pl-fo"/>`+sL(x+W*.25,Y(6),x+W*.25,Y(0),"pl-mixl")+sL(x+W*.75,Y(6),x+W*.75,Y(0),"pl-mixl")+sL(x+W+10,Y(0),x+W+10,Y(92),"pl-mixl")+`<path d="M${x+W+10} ${Y(92)}h-12v-6" class="pl-mixl"/>`,
  "shower.tray":(x,W,Y,p)=>["sl","sr"].includes(p?mixOpt(p):"")?sR(x,Y(12),W,12,2):sR(x,Y(12),W,12,2)+sL(x+W/2,Y(110),x+W/2,Y(196),"pl-mixl")+sL(x+W/2,Y(196),x+W/2+12,Y(196),"pl-mixl")+sE(x+W/2+14,Y(194),9,3.5,"pl-mix")+mixF(x+W/2,Y(110)),
  "shower.cabin":(x,W,Y)=>sR(x,Y(14),W,14,2)+sR(x,Y(205),W,191,3,"pl-glass2")+sL(x+W/2,Y(110),x+W/2,Y(190),"pl-mixl")+sE(x+W/2+10,Y(190),8,3,"pl-mix")+mixF(x+W/2,Y(110)),
  "shower.walk":(x,W,Y,p)=>["sl","sr"].includes(p?mixOpt(p):"")?sR(x+W*.15,Y(1),W*.7,1,0,"pl-fd")+sR(x+W-4,Y(200),4,200,0,"pl-glass2"):sR(x+W*.15,Y(1),W*.7,1,0,"pl-fd")+sR(x+W-4,Y(200),4,200,0,"pl-glass2")+sL(x+W/2,Y(110),x+W/2,Y(196),"pl-mixl")+sE(x+W/2+14,Y(194),9,3.5,"pl-mix")+sL(x+W/2,Y(196),x+W/2+12,Y(196),"pl-mixl")+mixF(x+W/2,Y(110)),
  ksink:(x,W,Y)=>sR(x,Y(85),W,85,2)+sR(x-3,Y(89),W+6,4,1,"pl-fi")+sL(x+W/2,Y(84),x+W/2,Y(8))+mixF(x+W*.34,Y(96)),
  "wash.wash":(x,W,Y)=>sR(x,Y(85),W,85,4)+sL(x+3,Y(74),x+W-3,Y(74))+sC(x+W/2,Y(40),W*.3)+sC(x+W/2,Y(40),W*.2,"pl-fi"),
  "wash.column":(x,W,Y)=>[0,87].map(b=>sR(x,Y(b+85),W,85,4)+sL(x+3,Y(b+74),x+W-3,Y(b+74))+sC(x+W/2,Y(b+40),W*.3)+sC(x+W/2,Y(b+40),W*.2,"pl-fi")).join(""),
  dish:(x,W,Y)=>sR(x,Y(82),W,82,3)+sL(x+3,Y(70),x+W-3,Y(70))+sR(x+W*.35,Y(77),W*.3,3,1,"pl-fi"),
  "boiler.vert":(x,W,Y)=>sR(x,Y(215),W,95,Math.min(W/2.2,20))+sL(x+W*.35,Y(120),x+W*.35,Y(108),"pl-mixl")+sL(x+W*.65,Y(120),x+W*.65,Y(108),"pl-mixl"),
  gcol:(x,W,Y)=>sR(x+W/2-6,Y(235),12,45,1,"pl-fbox")+sR(x,Y(190),W,70,4)+sC(x+W/2,Y(163),Math.min(W*.14,6),"pl-fi")+sR(x+W*.3,Y(135),W*.4,5,1,"pl-fi")+sL(x+W*.35,Y(120),x+W*.35,Y(108),"pl-mixl")+sL(x+W*.65,Y(120),x+W*.65,Y(108),"pl-mixl"),
  "kotel.dbl":(x,W,Y)=>sR(x+W/2-7,Y(240),14,45,1,"pl-fbox")+sR(x,Y(195),W,72,4)+sR(x+W*.28,Y(150),W*.44,8,1,"pl-fi")+[.2,.4,.6,.8].map(k=>sL(x+W*k,Y(123),x+W*k,Y(108),"pl-mixl")).join(""),
  "kotel.single":(x,W,Y)=>{ const k=Math.min(42,W*.45), b=W-k-6; return sR(x+k/2-7,Y(240),14,45,1,"pl-fbox")+sR(x,Y(195),k,72,4)+sR(x+k*.28,Y(150),k*.44,8,1,"pl-fi")+sR(x+k+6,Y(125),b,125,Math.min(b/2.5,16))+sL(x+k*.5,Y(123),x+k*.5,Y(100),"pl-mixl")+`<path d="M${x+k*.5} ${Y(100)}H${x+k+6}" class="pl-mixl"/>` },
  "kotel.el":(x,W,Y)=>sR(x,Y(185),W,65,4)+sR(x+W*.28,Y(140),W*.44,8,1,"pl-fi")+[.3,.7].map(k=>sL(x+W*k,Y(120),x+W*k,Y(106),"pl-mixl")).join(""),
  "kotel.solid":(x,W,Y)=>sR(x+W/2-9,Y(170),18,60,1,"pl-fbox")+sR(x,Y(110),W,110,3)+sR(x+W*.2,Y(92),W*.6,26,2,"pl-fi")+sR(x+W*.2,Y(56),W*.6,26,2,"pl-fi"),
  "boiler.hor":(x,W,Y)=>sR(x,Y(215),W,45,20)+sL(x+W*.4,Y(170),x+W*.4,Y(120),"pl-mixl")+sL(x+W*.6,Y(170),x+W*.6,Y(120),"pl-mixl"),
  towel:(x,W,Y)=>sR(x,Y(125),W,65,3)+[.2,.4,.6,.8].map(k=>sL(x+2,Y(60+65*k),x+W-2,Y(60+65*k))).join(""),
  "rad.panel":(x,W,Y)=>sR(x,Y(75),W,60,3)+finsV(x,W,15,75,Y),
  "rad.sect":(x,W,Y)=>sR(x,Y(70),W,55,6)+finsV(x,W,15,70,Y),
  "rad.vert":(x,W,Y)=>sR(x,Y(200),W,180,3)+finsV(x,W,20,200,Y),
  cab:(x,W,Y)=>sR(x,Y(220),W,215,2,"pl-fur")+sL(x+W/2,Y(218),x+W/2,Y(7))+sL(x+W/2-5,Y(120),x+W/2-5,Y(100),"pl-mixl")+sL(x+W/2+5,Y(120),x+W/2+5,Y(100),"pl-mixl"),
  kcab:(x,W,Y)=>sR(x,Y(85),W,75,2,"pl-fur")+sR(x-2,Y(89),W+4,4,1,"pl-fi")+Array.from({length:Math.max(0,Math.round(W/60)-1)},(_,k)=>sL(x+(k+1)*W/Math.round(W/60),Y(84),x+(k+1)*W/Math.round(W/60),Y(11))).join("")};
// ключ малюнка: «тип.різновид», а якщо такого немає — просто тип
const fxKey=(o,p,d)=>o[p.t+"."+d.vk]?p.t+"."+d.vk:p.t;
function fxTop(p,seg,ww,on){ const d=ptDef(p), W=fxW(p), D=fxD(p), g=ww/2+(d.gap||0), [a,b]=seg, L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L], n=[-u[1],u[0]], s=Math.min(Math.max(0,p.off==null?(L-W)/2:offL(p,L,W)),Math.max(0,L-W));
  return `<g class="pl-fx${on?" pl-on":""}" transform="matrix(${u[0]} ${u[1]} ${n[0]} ${n[1]} ${a[0]+u[0]*s+n[0]*g} ${a[1]+u[1]*s+n[1]*g})">${(FXTOP[fxKey(FXTOP,p,d)]||((W,D)=>sR(0,0,W,D,3)))(W,D,p)}</g>` }
// значки зверху (план): центр (0,0), розмір r
function icoTop(t,r){ const L=(x1,y1,x2,y2)=>sL(x1,y1,x2,y2,"pl-icx");
  switch(t){
    case "sock": return sC(0,0,r,"pl-ic")+sC(-r*.38,0,r*.16,"pl-icd")+sC(r*.38,0,r*.16,"pl-icd");
    case "sockp": case "appl": return sC(0,0,r,"pl-ic")+sC(-r*.38,0,r*.16,"pl-icd")+sC(r*.38,0,r*.16,"pl-icd")+L(0,-r,0,-r*.6)+L(0,r*.6,0,r);
    case "sw": return sC(0,0,r*.62,"pl-ic")+L(r*.44,-r*.44,r*1.05,-r*1.05)+L(r*1.05,-r*1.05,r*1.4,-r*.7);
    case "sconce": return sC(0,0,r*.72,"pl-ic")+L(-r*.5,-r*.5,r*.5,r*.5)+L(-r*.5,r*.5,r*.5,-r*.5)+L(-r,r*.95,r,r*.95);
    case "lamp": return sC(0,0,r,"pl-ic")+L(-r*.7,-r*.7,r*.7,r*.7)+L(-r*.7,r*.7,r*.7,-r*.7);
    case "spot": return sC(0,0,r*.75,"pl-ic")+sC(0,0,r*.3,"pl-icd");
    case "box": return sR(-r*.75,-r*.75,r*1.5,r*1.5,0,"pl-ic")+L(-r*.75,-r*.75,r*.75,r*.75)+L(-r*.75,r*.75,r*.75,-r*.75);
    case "fan": return sC(0,0,r,"pl-ic")+[0,120,240].map(a=>{ const q=a*Math.PI/180; return L(0,0,Math.cos(q)*r*.8,Math.sin(q)*r*.8) }).join("")+sC(0,0,r*.18,"pl-icd");
    case "panel": return sR(-r*1.1,-r*.7,r*2.2,r*1.4,0,"pl-ic")+`<path d="M${-r*1.1} ${r*.7}L${r*1.1} ${-r*.7}V${r*.7}Z" class="pl-icf"/>`;
    case "riser": case "rcold": return sC(0,0,r*.8,"pl-pipe")+sC(0,0,r*.42,"pl-pipe");
    case "rhot": return sC(0,0,r*.8,"pl-pipeh")+sC(0,0,r*.42,"pl-pipeh");
    case "rsew": return sC(0,0,r,"pl-pipes")+sC(0,0,r*.55,"pl-pipes");
    case "rheat": return sC(0,0,r*.8,"pl-pipet")+sC(0,0,r*.42,"pl-pipet");
  } return "" }
// значки спереду (розгортка): центр (0,0), розмір рамки a; n — скільки рамок у блоці
function icoFront(t,a,n){ const h=a/2, L=(x1,y1,x2,y2)=>sL(x1,y1,x2,y2,"pl-icx"), k=Math.max(1,n||1), step=a*1.02, xs=Array.from({length:k},(_,i)=>(i-(k-1)/2)*step);
  const pl=x=>sR(x-h,-h,a,a,a*.16,"pl-ic");
  switch(t){
    case "sock": case "sockp": case "appl": return xs.map(x=>pl(x)+sC(x,0,a*.32,"pl-ic2")+sC(x-a*.12,0,a*.055,"pl-icd")+sC(x+a*.12,0,a*.055,"pl-icd")+(t!=="sock"?L(x,-a*.32,x,-a*.21)+L(x,a*.21,x,a*.32):"")).join("");
    case "sw": return xs.map(x=>pl(x)+sR(x-a*.27,-a*.3,a*.54,a*.6,a*.06,"pl-ic2")+L(x-a*.27,0,x+a*.27,0)).join("");
    case "sconce": return xs.map(x=>pl(x)+`<path d="M${x-a*.62} ${-a*.2}L${x-a*.32} ${-a*.95}H${x+a*.32}L${x+a*.62} ${-a*.2}Z" class="pl-icf2"/>`).join("");
    case "box": return sC(0,0,a*.48,"pl-ic")+sC(0,0,a*.32,"pl-ic2");
    case "fan": return sR(-a*.6,-a*.6,a*1.2,a*1.2,a*.12,"pl-ic")+sC(0,0,a*.42,"pl-ic2")+[0,120,240].map(g=>{ const q=g*Math.PI/180; return L(0,0,Math.cos(q)*a*.38,Math.sin(q)*a*.38) }).join("");
    case "panel": return sR(-a*.85,-a*1.1,a*1.7,a*2.2,a*.08,"pl-ic")+[-.45,.2].map(y=>sR(-a*.65,a*y,a*1.3,a*.38,0,"pl-ic2")+[-.45,-.15,.15,.45].map(x=>L(a*x,a*(y+.04),a*x,a*(y+.34))).join("")).join("");
  } return "" }
function ptsSVG(r,segs,c,fs,ww,big){ const rad=fs*(big?.6:.42), cl=(r.pts||[]).filter(p=>p.wall<0).length, fl=lay.e&&exp!=="w"?flOf(r):null, CC=fl?circuits(fl):null; let s="",k=0;
  const s0=s; let s1=""; (r.pts||[]).forEach(p=>{ const d=PT[p.t]; if(!d) return; const ci=p.wall<0?k++:0; if(exp?!expShow(p):!lay[ptLay(p.t)]) return; const on=openPt===p.id; const dg=exp?"":` data-pt="${esc(p.id)}" data-rid="${esc(r.id)}" class="pl-ptd"`; s="";
    const hit=([x,y])=>dg?`<circle cx="${x}" cy="${y}" r="${rad*(big?1.7:2.6)}" fill="transparent"/>`:"";
    if(ptDef(p).sz&&p.wall>=0&&segs[p.wall]){ s1+=`<g${dg}>${fxTop(p,segs[p.wall],ww,on)}</g>`; return }
    const ic=icoTop(p.t,rad), one=([x,y])=>ic?`<g class="pl-ico${on?" pl-on":""}" transform="translate(${x} ${y})">${ic}</g>`
      :`<g class="pl-pt pl-pt-${d.g}${on?" pl-pton":""}"><circle cx="${x}" cy="${y}" r="${rad}"/><text x="${x}" y="${y+rad*.38}" font-size="${rad*(d.s.length>1?.85:1.1)}" text-anchor="middle">${d.s}</text></g>`;
    const msb=([x,y])=>p.ms?`<g class="pl-nop"><circle cx="${x+rad*.95}" cy="${y-rad*.95}" r="${rad*.48}" fill="#16a34a" stroke="#fff" stroke-width="${rad*.1}"/><text x="${x+rad*.95}" y="${y-rad*.78}" font-size="${rad*.5}" text-anchor="middle" fill="#fff" font-weight="700">Д</text></g>`:"";
    const ring=([x,y])=>{ if(!CC||!LT.includes(p.t)) return ""; const e=CC.by.get(p.id), e2=p.g2?CC.by.get(p.id+"#2"):null; let o="";
      if(e2?.c&&e2!==e) o+=`<circle cx="${x}" cy="${y}" r="${rad*1.62}" fill="none" stroke="${e2.c}" stroke-width="${rad*.26}" class="pl-nop"/>`;
      if(e?.c) o+=`<circle cx="${x}" cy="${y}" r="${rad*1.28}" fill="none" stroke="${e.c}" stroke-width="${rad*.3}" class="pl-nop"/>`; return o };
    const keys=([x,y])=>{ if(!CC||p.t!=="sw") return ""; const K=swK(p), d=rad*.7; let o=""; for(let j=0;j<K;j++){ const e=CC.C.get(p.id+":"+j); if(e) o+=`<circle cx="${x-(K-1)*d/2+j*d}" cy="${y-rad*1.5}" r="${rad*.32}" fill="${e.c}" stroke="#fff" stroke-width="${rad*.08}" class="pl-nop"/>` } return o };
    if(p.wall<0){ const cx=ceilXY(r,p,segs,c), nn=cx.length; cx.forEach((q,k)=>{ s+=`<g data-k="${k}">${hit(q)+ring(q)+one(q)+msb(q)}${on&&nn>1?`<text x="${q[0]+rad*1.05}" y="${q[1]-rad*.95}" font-size="${rad*.95}" class="pl-tw pl-dimt">${k+1}</text>`:""}</g>` }); s1+=`<g${dg}>${s}</g>`; return }
    const [x,y]=ptXY(p,segs,c,rad,ww,ci,cl); s+=hit([x,y])+ring([x,y])+one([x,y])+msb([x,y])+keys([x,y]);
    if(p.n>1) s+=`<text x="${x+rad*1.1}" y="${y-rad*.8}" font-size="${rad*.85}" class="pl-tx">×${p.n}</text>`; s1+=`<g${dg}>${s}</g>` });
  return s0+s1 }
/* ---------- LED-підсвітка ----------
   r.led: {k:"ceil"} по стелі (кут стелі або ГКЛ-короб, v:"box"), {k:"skirt"} у плінтусі, {k:"fx",p} навколо приладу (s — сторони: ліва, перед, права),
   {k:"wall",wall,off,fr,len,h,o:"h"|"v"} відрізок на стіні (ніша, дзеркало, полиця), {k:"free",len,nm} інше місце; w — вибрані стіни (немає = усі), L — своя довжина */
const LED_K={ceil:"По стелі",skirt:"По плінтусу",fx:"Навколо приладу",wall:"На стіні",free:"Інше місце"}, LED_PSU=500, LED_JOB="Світлодіодна стрічка в профілі", LED_BOX="Короб по периметру стелі (під підсвітку / карниз)";
const clampX=(x,L,W)=>Math.min(Math.max(0,x),Math.max(0,L-W));
const fxX=(p,L)=>{ const W=fxW(p); return clampX(p.off==null?(L-W)/2:offL(p,L,W),L,W) };
// плінтус іде там, де стіна вільна: без дверей, арок і того, що стоїть на підлозі (ванна, піддон, тумби, шафи)
function ledFree(r,i,L){ const cut=[];
  (r.ops||[]).forEach(o=>{ if(o.wall===i&&o.type!=="win"&&o.w>0){ const x=clampX(offL(o,L,o.w),L,o.w); cut.push([x,x+o.w]) } });
  (r.pts||[]).forEach(p=>{ if(p.wall===i&&ptDef(p)?.nofl){ const x=fxX(p,L); cut.push([x,x+fxW(p)]) } });
  cut.sort((a,b)=>a[0]-b[0]); const out=[]; let c=0; cut.forEach(([a,b])=>{ if(a>c) out.push([c,a]); c=Math.max(c,b) }); if(c<L) out.push([c,L]); return out.filter(([a,b])=>b-a>=1) }
const ledFxPt=(r,l)=>(r.pts||[]).find(p=>p.id===l.p&&p.wall>=0&&ptDef(p)?.sz);
// сторони приладу: бокова, що впирається в кут, не світиться
function ledSides(l,p,L){ if(l.s) return l.s; const x=fxX(p,L); return [x>2?1:0,1,L-x-fxW(p)>2?1:0] }
const ledWs=(l,n)=>(l.w||Array.from({length:n},(_,i)=>i)).filter(i=>i<n);
function ledLen(r,l,auto){ if(!auto&&l.L>0&&l.k!=="wall"&&l.k!=="free") return l.L; if(l.k==="free") return l.len>0?l.len:0;
  const s=roomStat(r); if(!s) return 0; const lens=s.g.lens;
  if(l.k==="ceil") return ledWs(l,lens.length).reduce((a,i)=>a+lens[i],0);
  if(l.k==="skirt") return ledWs(l,lens.length).reduce((a,i)=>a+ledFree(r,i,lens[i]).reduce((b,[x,y])=>b+y-x,0),0);
  if(l.k==="fx"){ const p=ledFxPt(r,l), L=p&&lens[p.wall]; if(!L) return 0; const sd=ledSides(l,p,L); return sd[0]*fxD(p)+sd[1]*fxW(p)+sd[2]*fxD(p) }
  if(l.k==="wall") return l.wall<lens.length&&l.len>0?l.len:0;
  return 0 }
const ledTot=r=>(r.led||[]).reduce((a,l)=>a+ledLen(r,l),0);
function ledName(r,l){ const n=roomStat(r)?.g.lens.length||0;
  if(l.k==="fx"){ const p=ledFxPt(r,l); return p?"Навколо: "+ptDef(p).n.toLowerCase():"Прилад видалено" }
  if(l.k==="wall") return (l.nm||"На стіні")+" · стіна "+(l.wall+1);
  if(l.k==="free") return l.nm||"Інше місце";
  return LED_K[l.k]+(l.w&&l.w.length<n?" · стіни "+l.w.map(i=>i+1).join(", "):"")+(l.k==="ceil"&&l.v==="box"?" · ГКЛ-короб":"") }
/* живлення стрічки: vt — 12 / 24 / 220 В, wm — Вт/м; точка підключення (звідки провід заходить на стрічку):
   стеля/плінтус — fw стіна, fo від лівого кута; прилад/стіна — fe кінець (0 лівий / нижній, 1 правий / верхній);
   блок живлення ps: немає — біля точки підключення, "wall" на стіні (pw, po від лівого кута, ph висота), "panel" у щитку; 220 В — без блока */
const LED_VT=["12","24","220"], LED_RUN={"12":5,"24":10,"220":50}, LED_PS=[36,60,100,150,200,250,300,350,400], LV_S=[.75,1.5,2.5,4,6,10], LV_I=[6,10,16,25,32,50], LV_VD=3;
const LED_OFF=["Установка та підключення трансформатора","Блок живлення для LED стрічки","Кабель ВВГнг 2×1,5"], LED_PWR="Живлення LED-підсвітки";
const ledVt=l=>LED_VT.includes(l.vt)?l.vt:"24", ledWm=l=>l.wm>0?l.wm:ledVt(l)==="220"?10:14.4;
function ledFeed(r,l){ const s=roomStat(r); if(!s) return null; const lens=s.g.lens, n=lens.length, H=r.H||270;
  if(l.k==="ceil"||l.k==="skirt"){ const ws=ledWs(l,n); if(!ws.length) return null; const h=l.k==="ceil"?H-5:5;
    if(l.fw!=null&&ws.includes(l.fw)) return {w:l.fw,x:Math.min(Math.max(0,l.fo??0),lens[l.fw]),h};
    if(l.k==="ceil") return {w:ws[0],x:0,h};
    for(const i of ws){ const f=ledFree(r,i,lens[i]); if(f.length) return {w:i,x:f[0][0],h} } return null }
  if(l.k==="fx"){ const p=ledFxPt(r,l), L=p&&lens[p.wall]; if(!L) return null; const x=fxX(p,L); return {w:p.wall,x:l.fe?x+fxW(p):x,h:l.h??5} }
  if(l.k==="wall"){ if(!(l.wall<n)||!(l.len>0)) return null; const L=lens[l.wall];
    if(l.o==="v"){ const x=Math.min(Math.max(0,l.off==null?L/2:offL(l,L,0)),L), h=l.h??0; return {w:l.wall,x,h:l.fe?Math.min(H,h+l.len):h} }
    const x=clampX(l.off==null?(L-l.len)/2:offL(l,L,l.len),L,l.len); return {w:l.wall,x:l.fe?Math.min(L,x+l.len):x,h:l.h??H/2} }
  return null }
function ledPsuAt(r,l,f){ const m=l.ps||"fp"; if(m==="panel") return {panel:1};
  if(m==="wall"){ const lens=roomStat(r)?.g.lens||[], w=l.pw!=null&&l.pw<lens.length?l.pw:f?.w; if(w==null) return null; const L=lens[w]; return {w,x:Math.min(Math.max(0,l.po??(f&&f.w===w?f.x:L/2)),L),h:l.ph??(r.H||270)-30} }
  return f?{...f,fp:1}:null }
// шлях стрічки від першої точки підключення: відрізки на стінах [{w,x1,x2,h,rev}] — по ньому ставимо наступні точки
function ledPath(r,l,f){ const s=roomStat(r); if(!s||!f) return []; const lens=s.g.lens, n=lens.length;
  if(l.k==="ceil"||l.k==="skirt"){ const ws=ledWs(l,n), iv=i=>l.k==="ceil"?[[0,lens[i]]]:ledFree(r,i,lens[i]), k0=Math.max(0,ws.indexOf(f.w)), ord=[...ws.slice(k0),...ws.slice(0,k0)], out=[];
    ord.forEach((i,j)=>iv(i).forEach(([a,b])=>{ if(j===0&&i===f.w){ if(b>f.x) out.push({w:i,x1:Math.max(a,f.x),x2:b,h:f.h}) } else out.push({w:i,x1:a,x2:b,h:f.h}) }));
    if(ws.includes(f.w)) iv(f.w).forEach(([a,b])=>{ if(a<f.x) out.push({w:f.w,x1:a,x2:Math.min(b,f.x),h:f.h}) });
    return out.filter(q=>q.x2-q.x1>=1) }
  if(l.k==="fx"){ const p=ledFxPt(r,l), L=p&&lens[p.wall]; if(!L) return []; const x=fxX(p,L); return [{w:p.wall,x1:x,x2:x+fxW(p),h:f.h,rev:!!l.fe}] }
  if(l.k==="wall"&&l.o!=="v"&&l.len>0&&l.wall<n){ const L=lens[l.wall], x=clampX(l.off==null?(L-l.len)/2:offL(l,L,l.len),L,l.len); return [{w:l.wall,x1:x,x2:Math.min(L,x+l.len),h:f.h,rev:!!l.fe}] }
  return [] }
const ledAt=(path,t)=>{ for(const q of path){ const L=q.x2-q.x1; if(t<=L+1e-6) return {w:q.w,x:q.rev?q.x2-t:q.x1+t,h:q.h}; t-=L } const q=path[path.length-1]; return q?{w:q.w,x:q.rev?q.x1:q.x2,h:q.h}:null };
/* потужність і живлення: довга стрічка ділиться на рівні ділянки (12 В — до 5 м, 24 В — до 10 м, 220 В — до 50 м), у кожної своя точка підключення по шляху стрічки;
   блок «біля точки» — на кожну ділянку свій (запас 25 %); «на стіні» чи «у щитку» — блоки в одному місці і провід до кожної точки; провід ПВС — за струмом і втратою до 3 % */
function ledPow(r,l,panel){ const m=ledLen(r,l)/100, vt=ledVt(l), W=Math.round(m*ledWm(l)), f=ledFeed(r,l), o={m,vt,W,f,run:LED_RUN[vt],N:0,units:[]};
  const k=Math.max(1,Math.ceil(m/o.run-.001)); o.feeds=k; o.rw=Math.round(W/k);
  const path=ledPath(r,l,f), PL=path.reduce((a,q)=>a+q.x2-q.x1,0); o.fs=f?[f]:[]; if(f&&k>1&&PL>0) for(let j=1;j<k;j++){ const q=ledAt(path,PL*j/k); if(q) o.fs.push(q) }
  if(!(m>0)||vt==="220") return o;
  o.mode=l.ps||"fp"; o.at=ledPsuAt(r,l,f); const sg=place(r).segs, xyOf=q=>sg[q.w]&&wallXY(sg[q.w],q.x), rI=o.rw/+vt;
  const size=need=>{ const n=Math.max(1,Math.ceil(need/LED_PS[LED_PS.length-1])); return {n,ps:LED_PS.find(x=>x>=need/n)||LED_PS[LED_PS.length-1]} };
  const lvFor=(L,I)=>{ I=Math.round(I*10)/10; if(L==null) return {L:null,I}; let i=LV_I.findIndex(a=>a>=I); if(i<0) i=LV_S.length-1; const vd=s=>2*L*I*.0175/s/+vt*100; while(i<LV_S.length-1&&vd(LV_S[i])>LV_VD) i++; return {L,I,sec:LV_S[i],vd:Math.round(vd(LV_S[i])*10)/10} };
  if(o.mode==="fp") for(let j=0;j<k;j++){ const z=size(o.rw*1.25); o.units.push({at:o.fs[j]||null,j,...z,lvs:[lvFor(.5,rI/z.n)]}) }
  else{ const z=size(W*1.25), pxy=o.at?.panel?panel?.xy:o.at&&xyOf(o.at), ph=o.at?.panel?panel?.h:o.at?.h;
    o.units.push({at:o.at,...z,lvs:Array.from({length:k},(_,j)=>{ const q=o.fs[j], fxy=q&&xyOf(q); return lvFor(pxy&&fxy?Math.round(((Math.hypot(pxy[0]-fxy[0],pxy[1]-fxy[1])*1.15+Math.abs((ph??0)-q.h))/100+.5)*10)/10:null,rI) })}) }
  o.units.forEach(u=>{ o.N+=u.n }); o.ps=Math.max(...o.units.map(u=>u.ps)); o.n=o.N; const lv=o.units.flatMap(u=>u.lvs); o.vd=Math.max(0,...lv.map(x=>x.vd||0)); o.lvT=Math.round(lv.reduce((a,x)=>a+(x.L||0),0)*10)/10; o.noL=lv.some(x=>x.L==null);
  return o }
const lvTxt=v=>String(v).replace(".",",");
const nTochok=n=>n+" "+(n%10===1&&n%100!==11?"точка":[2,3,4].includes(n%10)&&!(n%100>=12&&n%100<=14)?"точки":"точок");
function ledPwTxt(r,l,P){ P=P||ledPow(r,l,flItems(FL()).panel); if(!(P.m>0)) return "Внесіть довжину — порахую потужність і блок живлення.";
  let t=`≈ <b>${P.W} Вт</b> (${lvTxt(ledWm(l))} Вт/м × ${f2(P.m)} м). `;
  const part=P.feeds>1?`Стрічку поділено на ${P.feeds} ділянки по ≈ ${f2(P.m/P.feeds)} м (${P.vt} В — не довше ${P.run} м від однієї точки), у кожної своя точка підключення (○ ${P.fs.map((_,j)=>j+1).join(", ")} на кресленні). `:"";
  if(P.vt==="220") t+=part+(P.feeds>1?"Без блоків живлення: до кожної точки — кабель від групи світла і шнур із випрямлячем.":"220 В — без блока живлення: кабель від групи світла доходить до точки підключення, там шнур із випрямлячем.");
  else{ const u=P.units, lv=u.flatMap(x=>x.lvs), u0=u[0];
    if(P.mode==="fp") t+=part+(P.feeds>1?`Біля кожної точки — свій блок <b>${P.vt} В ${u0.ps} Вт</b>${u0.n>1?" × "+u0.n:""} (запас 25 %), разом <b>${P.N} шт</b> — «БЖ» на кресленні. Провід ПВС 2×${lvTxt(lv[0].sec)} ≈ 0,5 м до кожної.`:`Блок живлення <b>${P.vt} В ${u0.ps} Вт${u0.n>1?" × "+u0.n:""}</b> (запас 25 %) біля точки підключення, провід ПВС 2×${lvTxt(lv[0].sec)} ≈ 0,5 м.`);
    else{ t+=part+`Блок${P.N>1?"и":""} живлення <b>${P.vt} В ${u0.ps} Вт${u0.n>1?" × "+u0.n:""}</b> (запас 25 %) ${P.mode==="panel"?"у щитку":"на стіні"}. `;
      if(P.noL) t+=P.mode==="panel"&&!flItems(FL()).panel?"Щиток не поставлено — довжину дроту не порахувати. ":"";
      else t+=`Провід ПВС до ${P.feeds>1?"кожної точки":"стрічки"}: ${lv.map(x=>`2×${lvTxt(x.sec)} ≈ ${lvTxt(x.L)} м`).join(", ")} (струм ${lvTxt(lv[0].I)} А, втрата до ${lvTxt(P.vd)} %). ` }
    t+=` Кабель 220 В від групи світла — до ${P.mode==="fp"&&P.N>1?"кожного блока":"блока"}.` }
  if(P.vd>LV_VD) t+=`<br><b>⚠ Блок надто далеко: навіть ПВС 2×10 дає втрату ${lvTxt(P.vd)} % — перенесіть ближче або виберіть «Біля точки підключення».</b>`;
  if(P.feeds>P.fs.length) t+=`<br><b>⚠ Потрібно ${nTochok(P.feeds)} підключення — для цієї ділянки місця на кресленні не визначити, позначте їх майстру.</b>`;
  return t }
// позначки: точки підключення — кружечки на стрічці, блоки живлення — «БЖ», пунктир — провід від блока, що стоїть окремо
function ledPwTop(r,l,U,nS,ww,on){ if(!(ledLen(r,l)>0)) return ""; const P0=ledPow(r,l,null); if(!P0.fs.length) return ""; let s="";
  const P=(i,x,d)=>{ const {a,u,n}=U(i); return [a[0]+u[0]*x+n[0]*d,a[1]+u[1]*x+n[1]*d] }, box=B=>{ const w=ww*6.6, h=ww*4.2; return `<g class="pl-ledb${on}"><rect x="${B[0]-w/2}" y="${B[1]-h/2}" width="${w}" height="${h}" rx="${ww*.8}" stroke-width="${ww*.4}"/><text x="${B[0]}" y="${B[1]}" font-size="${ww*2.8}">БЖ</text></g>` };
  const F=P0.fs.filter(q=>q.w<nS).map(q=>P(q.w,q.x,ww*1.4));
  if(P0.vt!=="220"){ if(P0.mode==="fp") P0.fs.forEach(q=>{ if(q.w<nS) s+=box(P(q.w,q.x,ww*5.5)) });
    else{ const at=P0.at; if(at&&!at.panel&&at.w<nS){ const B=P(at.w,at.x,ww*3.6); F.forEach(Fq=>{ s+=`<line x1="${B[0]}" y1="${B[1]}" x2="${Fq[0]}" y2="${Fq[1]}" class="pl-ledlv" stroke-width="${ww*.35}" stroke-dasharray="${ww*.9} ${ww*.6}"/>` }); s+=box(B) } } }
  F.forEach(Fq=>{ s+=`<circle cx="${Fq[0]}" cy="${Fq[1]}" r="${ww*1.15}" class="pl-ledf${on}" stroke-width="${ww*.5}"/>` });
  return s }
function ledPwElev(r,l,i,L,H,Y,fs,on){ if(!(ledLen(r,l)>0)) return ""; const P0=ledPow(r,l,null); if(!P0.fs.length) return ""; let s="";
  const box=(x,y)=>{ const w=fs*2.1, h=fs*1.25; return `<g class="pl-ledb${on}"><rect x="${x-w/2}" y="${y-h/2}" width="${w}" height="${h}" rx="${fs*.25}" stroke-width="${fs*.12}"/><text x="${x}" y="${y}" font-size="${fs*.8}">БЖ</text></g>` };
  const here=P0.fs.map((q,j)=>({...q,j})).filter(q=>q.w===i);
  if(P0.vt!=="220"){ if(P0.mode==="fp") here.forEach(q=>{ s+=box(Math.min(Math.max(fs*1.1,q.x),L-fs*1.1),q.h>H-40?Y(q.h)+fs*1.3:Y(q.h)-fs*1.3) });
    else{ const at=P0.at; if(at&&!at.panel&&at.w===i){ const ay=Y(at.h); here.forEach(q=>{ s+=`<polyline points="${at.x},${ay} ${at.x},${Y(q.h)} ${q.x},${Y(q.h)}" class="pl-ledlv" stroke-width="${fs*.12}" stroke-dasharray="${fs*.4} ${fs*.25}"/>` }); s+=box(at.x,ay) } } }
  here.forEach(q=>{ s+=`<circle cx="${q.x}" cy="${Y(q.h)}" r="${fs*.32}" class="pl-ledf${on}" stroke-width="${fs*.14}"/>`+(P0.fs.length>1?`<text x="${q.x}" y="${q.h>H-40?Y(q.h)+fs*.75:Y(q.h)-fs*.5}" font-size="${fs*.5}" text-anchor="middle" class="pl-ledn">${q.j+1}</text>`:"") });
  return s }
// вигляд зверху: стеля — суцільна лінія трохи всередині, плінтус — пунктир біля стіни, прилад — обвідка, відрізок — лінія чи крапка
function ledTop(r,segs,ww,top){ if(!lay.l||!(r.led||[]).length) return ""; let s=""; const nS=segs.length;
  const U=i=>{ const [a,b]=segs[i], L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L]; return {a,L,u,n:[-u[1],u[0]]} };
  const ln=(x1,y1,x2,y2,on,dash)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="pl-ledg${on}" stroke-width="${ww*1.25}"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="pl-led" stroke-width="${ww*.42}"${dash?` stroke-dasharray="${ww*1.4} ${ww*1.1}"`:""}/>`;
  const along=(i,x1,x2,d,on,dash)=>{ const {a,u,n}=U(i); return ln(a[0]+u[0]*x1+n[0]*d,a[1]+u[1]*x1+n[1]*d,a[0]+u[0]*x2+n[0]*d,a[1]+u[1]*x2+n[1]*d,on,dash) };
  // точки контуру, зсунуті всередину на d (кути сходяться і внутрішні, і зовнішні)
  const inset=d=>segs.map((_,i)=>{ const n1=U((i-1+nS)%nS).n, n2=U(i).n, k=d/(1+n1[0]*n2[0]+n1[1]*n2[1]||1); return [segs[i][0][0]+(n1[0]+n2[0])*k,segs[i][0][1]+(n1[1]+n2[1])*k] });
  r.led.forEach(l=>{ const on=openLed===l.id?" on":""; if(!!top!==(l.k==="ceil")) return; // стеля — поверх приладів, решта — під ними
    if(l.k==="ceil"){ const I=inset(ww*2.7); ledWs(l,nS).forEach(i=>{ const a=I[i], b=I[(i+1)%nS]; s+=ln(a[0],a[1],b[0],b[1],on) }) }
    else if(l.k==="skirt") ledWs(l,nS).forEach(i=>{ ledFree(r,i,U(i).L).forEach(([x1,x2])=>{ s+=along(i,x1,x2,ww*1.05,on,1) }) });
    else if(l.k==="fx"){ const p=ledFxPt(r,l); if(!p||!segs[p.wall]) return; const {a,L,u,n}=U(p.wall), W=fxW(p), D=fxD(p), g=ww/2+(ptDef(p).gap||0), x=fxX(p,L), sd=ledSides(l,p,L), e=ww*.8;
      const X=(px,py)=>[a[0]+u[0]*(x+px)+n[0]*(g+py),a[1]+u[1]*(x+px)+n[1]*(g+py)], seg=(p1,p2)=>{ const A=X(...p1), B=X(...p2); return ln(A[0],A[1],B[0],B[1],on) };
      if(sd[0]) s+=seg([-e,0],[-e,D+e]); if(sd[1]) s+=seg([sd[0]?-e:0,D+e],[sd[2]?W+e:W,D+e]); if(sd[2]) s+=seg([W+e,0],[W+e,D+e]) }
    else if(l.k==="wall"&&segs[l.wall]&&l.len>0){ const {a,L,u,n}=U(l.wall), d=ww*1.4;
      if(l.o==="v"){ const x=Math.min(Math.max(0,l.off==null?L/2:offL(l,L,0)),L); s+=`<circle cx="${a[0]+u[0]*x+n[0]*d}" cy="${a[1]+u[1]*x+n[1]*d}" r="${ww*1.1}" class="pl-ledp${on}"/>` }
      else{ const x=clampX(l.off==null?(L-l.len)/2:offL(l,L,l.len),L,l.len); s+=along(l.wall,x,Math.min(L,x+l.len),d,on) } } });
  r.led.forEach(l=>{ if(!!top===(l.k==="ceil")) s+=ledPwTop(r,l,U,nS,ww,openLed===l.id?" on":"") });
  return s }
// розгортка: де саме світиться на цій стіні
function ledElev(r,i,L,H,Y,fs){ if(!lay.l||!(r.led||[]).length) return ""; let s=""; const sw=fs*.16;
  const ln=(x1,y1,x2,y2,on,dash)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="pl-ledg${on}" stroke-width="${sw*3.2}"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="pl-led" stroke-width="${sw}"${dash?` stroke-dasharray="${sw*3} ${sw*2}"`:""}/>`;
  r.led.forEach(l=>{ const on=openLed===l.id?" on":"";
    if(l.k==="ceil"&&ledWs(l,99).includes(i)) s+=ln(0,sw*1.4,L,sw*1.4,on);
    else if(l.k==="skirt"&&ledWs(l,99).includes(i)) ledFree(r,i,L).forEach(([a,b])=>{ s+=ln(a,Y(4),b,Y(4),on,1) });
    else if(l.k==="fx"){ const p=ledFxPt(r,l); if(!p||p.wall!==i) return; const sd=ledSides(l,p,L), x=fxX(p,L), W=fxW(p), h=Y(l.h??5);
      if(sd[1]) s+=ln(x,h,x+W,h,on); else{ if(sd[0]) s+=ln(x,h,x+sw,h,on); if(sd[2]) s+=ln(x+W-sw,h,x+W,h,on) } }
    else if(l.k==="wall"&&l.wall===i&&l.len>0){ if(l.o==="v"){ const x=Math.min(Math.max(0,l.off==null?L/2:offL(l,L,0)),L), h=l.h??0; s+=ln(x,Y(h),x,Y(Math.min(H,h+l.len)),on) }
      else{ const x=clampX(l.off==null?(L-l.len)/2:offL(l,L,l.len),L,l.len), h=Y(l.h??H/2); s+=ln(x,h,Math.min(L,x+l.len),h,on) } } });
  r.led.forEach(l=>{ s+=ledPwElev(r,l,i,L,H,Y,fs,openLed===l.id?" on":"") });
  return s }
/* ---------- правила розведення: що де стоїть, групи щитка, вода й каналізація, перевірки ---------- */
const isWet=r=>/ванн|санвуз|туалет|душ|с\/в/i.test(r.name||"")||(r.pts||[]).some(p=>p.t==="bath"||p.t==="shower");
const isKitchen=r=>/кухн/i.test(r.name||"")||(r.pts||[]).some(p=>p.t==="ksink"||(p.t==="appl"&&(p.v==="cook"||p.v==="oven")));
const man=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
// де змішувач (для ванни поки не відповіли — біля правого краю)
const mixOpt=p=>{ const d=ptDef(p); if(!d?.mo) return null; const o=MIXO[d.mo]; return (o.find(x=>x[0]===p.mx)||[d.mo==="bath"?"wr":o[0][0]])[0] };
// виводи приладу: гаряча ліворуч, холодна праворуч, між ними 15 см; злив — під змішувачем
// ls — довжини всіх стін кімнати: змішувач «на сусідній стіні» ставить гарячу й холодну на суміжну стіну (w — її номер), посередині глибини приладу
function fxOuts(p,L,ls){ const d=ptDef(p), W=fxW(p), x=fxX(p,L), fx=d.fx||[]; let out=fx.map(([st,h],j)=>({st,h,j,ox:x+W*(j+1)/(fx.length+1)}));
  if(!(fx.some(f=>f[0]==="hot")&&fx.some(f=>f[0]==="cold"))) return out;
  const m=mixOpt(p); let cx=x+W*(d.mxf??.5), hh=null, sx=null;
  if((m==="sl"||m==="sr")&&ls?.length>2){ const N=ls.length, w=m==="sl"?(p.wall-1+N)%N:(p.wall+1)%N, D=fxD(p)/2+(d.gap||0), c=m==="sl"?ls[w]-D:D, H=d.mo==="shower"?110:80;
    return out.map(o=>o.st==="hot"?{...o,w,ox:c-7.5,h:H}:o.st==="cold"?{...o,w,ox:c+7.5,h:H}:o.st==="sew"?{...o,ox:Math.min(Math.max(m==="sl"?x+24:x+W-24,x+2),x+W-2)}:o) }
  if(d.mo==="shower"){ cx=m==="sl"?x+20:m==="sr"?x+W-20:x+W/2; hh=110 }
  if(d.mo==="bath"){ cx=m==="wl"||m==="sl"?x+24:m==="wm"?x+W/2:x+W-24; hh=m==="rim"?20:80; sx=m==="wl"||m==="sl"?x+24:x+W-24 }
  else if(d.mo==="bathfree"){ cx=x+W/2; hh=m==="wm"?80:0 }
  else if((d.mo==="sink"||d.mo==="ksink")&&m==="wall") hh=d.mo==="sink"?100:110;
  return out.map(o=>o.st==="hot"?{...o,ox:cx-7.5,h:hh??o.h}:o.st==="cold"?{...o,ox:cx+7.5,h:hh??o.h}:o.st==="sew"?{...o,ox:sx??cx}:o).map(o=>({...o,ox:Math.min(Math.max(o.ox,x+2),x+W-2)})) }
const wallXY=(seg,x)=>{ const [a,b]=seg, L=Math.hypot(b[0]-a[0],b[1]-a[1])||1; return [a[0]+(b[0]-a[0])*x/L,a[1]+(b[1]-a[1])*x/L] };
// усе, що на поверсі: кожна точка й кожен вивід приладу з координатами на плані (см) і висотою
function flItems(fl){ const it=[], R={}, hr=[], vu=[]; let panel=null;
  fl.rooms.forEach(r=>{ const p=place(r); if(p.ph) return; const c=labelPt(p.Q,p.bb), H=r.H||270, lens=roomStat(r)?.g.lens||[], wet=isWet(r), kit=isKitchen(r);
    (r.pts||[]).forEach(q=>{ const d=ptDef(q); if(!d) return; const xy=q.wall<0?(cq=>[cq.reduce((a,v)=>a+v[0],0)/cq.length,cq.reduce((a,v)=>a+v[1],0)/cq.length])(ceilXY(r,q,p.segs,c)):ptXY(q,p.segs,c,0,0);
      if(q.t==="panel"){ if(!panel) panel={xy,h:q.h??160,H,r,q}; return }
      if(d.rk){ d.rk.forEach(k=>{ if(!R[k]) R[k]={xy,q,r} }); if(q.t==="rheat") hr.push({xy,q,r}); return }
      if(d.hw&&!R.boil) R.boil={xy,q,r};
      if(q.t==="kotel"&&!R.kot) R.kot={xy,q,r};
      if(q.t==="vunit") vu.push({xy,q,r}); if(q.t==="vout"&&!R.vo) R.vo={xy,q,r};
      if(q.t==="rad") it.push({r,q,d,t:"radf",h:20,n:1,xy,H,wet,kit});
      if(PT[q.t].g==="m") return;
      if(d.fx){ const outs=q.wall>=0&&lens[q.wall]&&p.segs[q.wall]?fxOuts(q,lens[q.wall],lens).map(o=>({...o,xy:wallXY(p.segs[o.w??q.wall],o.ox)})):d.fx.map(([st,h],j)=>({st,h,j,xy}));
        outs.forEach(o=>it.push({r,q,d,t:o.st,h:o.h,n:1,xy:o.xy,H,wet,kit,j:o.j,inc:(d.inc||[]).includes(o.st),self:!!d.hw,...(o.ox!=null?{wi:o.w??q.wall,wx:o.ox}:{})})); return }
      const wl=q.wall>=0?lens[q.wall]:0; it.push({r,q,d,t:q.t,h:q.h??d.h??0,n:Math.max(1,q.n||1),xy,H,wet,kit,...(wl?{wi:q.wall,wx:Math.min(Math.max(0,q.off==null?wl/2:offL(q,wl,0)),wl)}:{})}) }) });
  return {it,R,panel,hr,vu} }
// найближчий сусід: порядок обходу точок від початку траси, seg — відрізок до попередньої
/* ---------- заборонені зони для трас: fl.nz — клітинки 20×20 см ("i_j"), намальовані маркером на плані поверху ----------
   кабель і труби їх обходять: шлях A* по клітинках (поворот трохи дорожчий за крок); якщо інакше не пройти — через зону, з попередженням */
const NZ=20, NZC=new WeakMap();
function nzInfo(fl){ const a=fl?.nz; if(!a?.length) return null; let c=NZC.get(a); if(c) return c;
  const S=new Set(a); let i1=1e9,j1=1e9,i2=-1e9,j2=-1e9; a.forEach(k=>{ const [i,j]=k.split("_").map(Number); i1=Math.min(i1,i); i2=Math.max(i2,i); j1=Math.min(j1,j); j2=Math.max(j2,j) });
  c={S,i1,j1,i2,j2,R:new Map()}; NZC.set(a,c); return c }
function nzRoute(fl,a,b){ const Z=nzInfo(fl); if(!Z) return {len:man(a,b),pts:[a,b]}; const key=a.join(",")+"|"+b.join(","); if(Z.R.has(key)) return Z.R.get(key);
  const cf=v=>Math.floor(v/NZ), si=cf(a[0]), sj=cf(a[1]), ti=cf(b[0]), tj=cf(b[1]), S=Z.S, blk=(i,j)=>S.has(i+"_"+j)&&!(i===si&&j===sj)&&!(i===ti&&j===tj);
  // як малюється без зон — спершу вздовж x, потім уздовж y; якщо там вільно — нічого не змінюємо
  let free=true; for(let i=Math.min(si,ti);i<=Math.max(si,ti)&&free;i++) if(blk(i,sj)) free=false; for(let j=Math.min(sj,tj);j<=Math.max(sj,tj)&&free;j++) if(blk(ti,j)) free=false;
  if(free){ const r={len:man(a,b),pts:[a,b]}; Z.R.set(key,r); return r }
  // поза приміщеннями (крім смуги 25 см біля стін — там самі стіни) теж дорого: траса не йде надворі
  const QS=fl.rooms.map(r=>place(r)).filter(q=>!q.ph&&q.Q?.length>2).map(q=>q.Q), IN=new Map();
  const pip=(Q,x,y)=>{ let c=false; for(let k=0,l=Q.length-1;k<Q.length;l=k++){ const [xi,yi]=Q[k],[xj,yj]=Q[l]; if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi) c=!c } return c };
  const dseg=(x,y,[ax,ay],[bx,by])=>{ const dx=bx-ax, dy=by-ay, t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/((dx*dx+dy*dy)||1))); return Math.hypot(x-ax-t*dx,y-ay-t*dy) };
  const ins=(i,j)=>{ const k=i*100003+j; if(IN.has(k)) return IN.get(k); const x=(i+.5)*NZ, y=(j+.5)*NZ, v=!QS.length||QS.some(Q=>pip(Q,x,y)||Q.some((q,n)=>dseg(x,y,q,Q[(n+1)%Q.length])<=25)); IN.set(k,v); return v };
  const M=12, I1=Math.min(si,ti,Z.i1)-M, J1=Math.min(sj,tj,Z.j1)-M, W=Math.max(si,ti,Z.i2)+M-I1+1, Hh=Math.max(sj,tj,Z.j2)+M-J1+1, N=W*Hh*4;
  const g=new Float64Array(N).fill(Infinity), par=new Int32Array(N).fill(-1), DI=[1,-1,0,0], DJ=[0,0,1,-1], hp=[];
  const push=(f,v)=>{ hp.push([f,v]); let k=hp.length-1; while(k){ const q=(k-1)>>1; if(hp[q][0]<=hp[k][0]) break; [hp[q],hp[k]]=[hp[k],hp[q]]; k=q } };
  const pop=()=>{ const t=hp[0], e=hp.pop(); if(hp.length){ hp[0]=e; let k=0; for(;;){ const l=2*k+1, r=l+1; let m=k; if(l<hp.length&&hp[l][0]<hp[m][0]) m=l; if(r<hp.length&&hp[r][0]<hp[m][0]) m=r; if(m===k) break; [hp[m],hp[k]]=[hp[k],hp[m]]; k=m } } return t };
  const id=(i,j,d)=>((j-J1)*W+(i-I1))*4+d, hh=(i,j)=>Math.abs(i-ti)+Math.abs(j-tj);
  for(let d=0;d<4;d++){ const v=id(si,sj,d); g[v]=0; push(hh(si,sj),v) }
  let end=-1;
  while(hp.length){ const [f,v]=pop(), d=v&3, c=v>>2, i=c%W+I1, j=Math.floor(c/W)+J1; if(f-hh(i,j)>g[v]+1e-9) continue; if(i===ti&&j===tj){ end=v; break }
    for(let e=0;e<4;e++){ const ni=i+DI[e], nj=j+DJ[e]; if(ni<I1||nj<J1||ni>=I1+W||nj>=J1+Hh) continue; const w=g[v]+1+(e!==d?.6:0)+(blk(ni,nj)?40:ins(ni,nj)?0:6), u=id(ni,nj,e); if(w<g[u]){ g[u]=w; par[u]=v; push(w+hh(ni,nj),u) } } }
  if(end<0){ const r={len:man(a,b),pts:[a,b],bad:1}; Z.R.set(key,r); return r }
  const cells=[]; for(let v=end;v>=0;v=par[v]){ const c=v>>2; cells.push([c%W+I1,Math.floor(c/W)+J1,v&3]) } cells.reverse();
  let bad=0; const pts=[a]; for(let k=1;k<cells.length;k++){ if(blk(cells[k][0],cells[k][1])) bad=1; if(k<cells.length-1&&cells[k+1][2]!==cells[k][2]) pts.push([(cells[k][0]+.5)*NZ,(cells[k][1]+.5)*NZ]) } pts.push(b);
  let len=0; for(let k=1;k<pts.length;k++) len+=man(pts[k-1],pts[k]); const r={len:Math.round(len),pts,...(bad?{bad}:{})}; Z.R.set(key,r); return r }
// ланцюжок від початку через упорядковані точки: довжини відрізків (x.seg) і лінія для плану
function nzChain(fl,o,ord){ const pts=[o]; let bad=0, prev=o; ord.forEach(x=>{ const R=nzRoute(fl,prev,x.xy); x.seg=R.len; if(R.bad) bad=1; pts.push(...R.pts.slice(1)); prev=x.xy }); return {pts,bad} }
function nzRects(S){ const rows=new Map(); S.forEach(k=>{ const [i,j]=k.split("_").map(Number); if(!rows.has(j)) rows.set(j,[]); rows.get(j).push(i) }); let o="";
  rows.forEach((l,j)=>{ l.sort((x,y)=>x-y); let a=l[0], p=a; for(let k=1;k<=l.length;k++){ if(k<l.length&&l[k]===p+1){ p=l[k]; continue } o+=`<rect x="${a*NZ}" y="${j*NZ}" width="${(p-a+1)*NZ}" height="${NZ}"/>`; if(k<l.length){ a=p=l[k] } } }); return o }
// розгортка: де зона торкається стіни (до 30 см від неї) — проміжки вздовж стіни
function nzWall(fl,sg,L){ const Z=nzInfo(fl); if(!Z||!sg) return []; const [A,B]=sg, u=[(B[0]-A[0])/L,(B[1]-A[1])/L], sp=[];
  Z.S.forEach(k=>{ const [i,j]=k.split("_").map(Number), cx=(i+.5)*NZ-A[0], cy=(j+.5)*NZ-A[1], t=cx*u[0]+cy*u[1], d=Math.abs(cx*u[1]-cy*u[0]); if(d<=30&&t>-NZ/2&&t<L+NZ/2) sp.push([Math.max(0,t-NZ*.6),Math.min(L,t+NZ*.6)]) });
  sp.sort((x,y)=>x[0]-y[0]); const out=[]; sp.forEach(q=>{ const l=out[out.length-1]; if(l&&q[0]<=l[1]+1) l[1]=Math.max(l[1],q[1]); else out.push([...q]) }); return out }
function nnOrder(from,pts){ let cur=from; const left=[...pts], out=[]; while(left.length){ let bi=0,bd=1e12; left.forEach((x,i)=>{ const dd=man(x.xy,cur); if(dd<bd){ bd=dd; bi=i } }); const x=left.splice(bi,1)[0]; x.seg=bd; out.push(x); cur=x.xy } return out }

/* ---------- щиток: групи за правилами ----------
   освітлення — до 20 світлових точок і ~2 кВт на групу, B10, 3×1,5; санвузол у групі — диф. автомат
   розетки кімнат — до 8, кухні — до 6, C16, 3×2,5, через ПЗВ 30 мА (до 3 груп на ПЗВ); розетки санвузла — диф. автомат C16
   окремі лінії: пральна, сушильна, посудомийка, бойлер, тепла підлога — диф. автомат; духовка, варильна, кондиціонер, котел — свій автомат за потужністю */
const EL_A=[6,10,16,20,25,32,40,50,63], EL_SEC={6:1.5,10:1.5,16:2.5,20:4,25:4,32:6,40:10,50:10,63:16};
const elSet=()=>{ P.el=P.el||{}; const e=P.el; return {ph:e.ph===3?3:1,kw:+e.kw>0?+e.kw:0,rt:e.rt==="floor"?"floor":"ceil",mount:e.mount==="surf"?"surf":"niche",spd:!!e.spd,gen:e.gen||"",inv:!!e.inv,invKw:+e.invKw||0,bat:+e.bat||0,hrs:+e.hrs||8,pv:+e.pv||0,ups:!!e.ups,stab:!!e.stab,gl:+e.gl||10,bg:e.bg||{},go:e.go||{},cx:e.cx||[]} };
const pick=(l,v)=>l.find(x=>x>=v)||l[l.length-1];
/* переріз: за автоматом (мідь, прихована проводка), далі — перевірка падіння напруги до найдальшої точки, не більше 4 %
   1 фаза: ΔU = 2·L·I·ρ/S/230, 3 фази: ΔU = √3·L·I·ρ/S/400, ρ міді 0,0175 Ом·мм²/м */
const SECS=[1.5,2.5,4,6,10,16,25], VD_MAX=4;
const vdrop=(L,I,s,p3)=>Math.round((p3?1.732*L*I*.0175/s/400:2*L*I*.0175/s/230)*1000)/10;
const secFor=(a,L,I,p3)=>{ let s=EL_SEC[a]||pick(SECS,a/6); while(L>0&&I>0&&vdrop(L,I,s,p3)>VD_MAX&&s<25) s=SECS[SECS.indexOf(s)+1]; return s };
const sTxt=v=>String(v).replace(".",",");
// акумулятор 48 В: автомат DC і кабель (мідь, гнучкий) за струмом
const DC_A=[63,100,125,160,200,250,315,400], DC_CAB=[[110,16],[140,25],[175,35],[215,50],[270,70],[330,95],[380,120]];
function elDesign(fl,F){ F=F||flItems(fl); const S=elSet(), ph3=S.ph===3, panel=F.panel, ri=new Map(fl.rooms.map((r,i)=>[r.id,i])), Lt=[], So=[], Dd=[], gs=[];
  F.it.forEach(x=>{ const t=x.t; if(PT[t]?.g!=="e"||t==="box") return;
    if(t==="lamp"||t==="spot"||t==="sconce"||t==="fan"||t==="sw"||t==="mot"||t==="motc"){ x.cnt=t==="sw"||t==="mot"||t==="motc"?0:t==="fan"?1:x.n; x.kw=t==="lamp"?.1*x.n:t==="spot"?.007*x.n:t==="sconce"?.06*x.n:t==="fan"?.03:0; Lt.push(x); return }
    if(x.j!=null){ const el=x.d.el||{kw:.5,ln:"room"}; x.kw=+x.q.kw>0?+x.q.kw:el.kw; x.cnt=1; if(el.ln==="room") So.push(x); else{ x.el=el; x.nm=el.nm||x.d.n; Dd.push(x) } return }
    if(t==="appl"){ const v=x.d.vars[x.d.vk]; x.kw=+x.q.kw>0?+x.q.kw:x.d.kw; x.cnt=1; x.nm=v.n; x.bk=x.d.bk; if(x.d.ln==="room") So.push(x); else{ x.el={ln:"ded",sock:x.d.vk==="other"}; Dd.push(x) } return }
    if(t==="sockp"){ x.kw=+x.q.kw>0?+x.q.kw:2; x.cnt=1; x.el={ln:"ded",sock:1}; x.nm="Силова розетка"; Dd.push(x); return }
    if(t==="sock"){ x.cnt=x.n; x.kw=.3*x.n; So.push(x) } });
  fl.rooms.forEach(r=>{ const pl=place(r); if(pl.ph) return; const c=labelPt(pl.Q,pl.bb), H=r.H||270, m=ledTot(r)/100;
    if(m>0) (r.led||[]).forEach(l=>{ const P=ledPow(r,l,panel); if(!(P.m>0)) return; const at=q=>q&&pl.segs[q.w]?{xy:wallXY(pl.segs[q.w],q.x),h:q.h,wi:q.w,wx:q.x}:{xy:c,h:H};
      // 220 В і блоки біля точок — кабель групи світла до кожної точки; блоки в одному місці — до них
      if(P.vt==="220"||P.mode==="fp") for(let j=0;j<P.feeds;j++){ const u=P.units[j]; Lt.push({r,t:"led",l,P,j,u,H,n:1,cnt:u?.n||1,kw:P.rw/1000,wet:isWet(r),...at(P.fs[j])}) }
      else{ const u=P.units[0]; Lt.push({r,t:"led",l,P,j:0,u,H,n:1,cnt:u.n,kw:P.W/1000,wet:isWet(r),...(P.at?.panel?(panel?{xy:panel.xy,h:panel.h,inP:1}:{xy:c,h:H}):at(P.at))}) } });
    if(r.wf==="el"){ const a=wfArea(r).S; if(a>0) Dd.push({r,t:"wf",h:30,H,xy:c,n:1,cnt:1,kw:Math.round(a*.15*100)/100,el:{ln:"ded",w:1,wf:1},nm:"Тепла підлога",wet:true}) } });
  const byRoom=a=>{ const m=new Map(); a.forEach(x=>{ if(!m.has(x.r.id)) m.set(x.r.id,[]); m.get(x.r.id).push(x) }); return [...m.entries()].sort((a,b)=>ri.get(a[0])-ri.get(b[0])).map(e=>e[1]) };
  const newG=(k,o)=>{ const g={k,items:[],rooms:[],kw:0,cnt:0,...o}; gs.push(g); return g }, addTo=(g,x)=>{ g.items.push(x); if(!g.rooms.includes(x.r)) g.rooms.push(x.r); g.cnt+=x.cnt||0; g.kw+=x.kw||0; x.g=g; if(x.wet) g.wet=1 };
  /* ручні групи: P.el.ga — «<вид>:<id приміщення>» (світло L, розетки S / K / W) або «p:<id точки>[:вивід]» → мітка групи;
     однакова мітка — один автомат; решта розкладається автоматично */
  const GA=P.el?.ga||{}, TG=new Map(), sk=r=>isWet(r)?"W":isKitchen(r)?"K":"S";
  const tagOf=(x,k)=>{ const pk=x.q?"p:"+x.q.id+(x.j!=null?":"+x.j:""):x.t==="led"?"p:led:"+x.l.id:null; return (pk&&GA[pk])||GA[k+":"+x.r.id]||null };
  const manual=(arr,kf)=>arr.filter(x=>{ const k=kf(x), t=tagOf(x,k); if(!t) return true; let tg=TG.get(t); if(!tg){ tg=newG(k,{tag:t}); TG.set(t,tg) } addTo(tg,x); return false });
  Lt.splice(0,Lt.length,...manual(Lt,()=>"L")); So.splice(0,So.length,...manual(So,x=>sk(x.r)));
  let g=null; byRoom(Lt).forEach(list=>{ const cnt=list.reduce((a,x)=>a+x.cnt,0), kw=list.reduce((a,x)=>a+x.kw,0); if(!g||(g.cnt+cnt>20||g.kw+kw>2.2)&&g.items.length) g=newG("L"); list.forEach(x=>addTo(g,x)) });
  const pack=(lists,k,max)=>{ let g=null; lists.forEach(list=>{ const rc=list.reduce((a,x)=>a+x.cnt,0); if(!g||g.cnt+rc>max&&g.cnt>0) g=newG(k); list.forEach(x=>{ if(g.cnt+x.cnt>max&&g.cnt>0) g=newG(k); addTo(g,x) }) }) };
  const sl=byRoom(So); pack(sl.filter(l=>isWet(l[0].r)),"W",6); pack(sl.filter(l=>!isWet(l[0].r)&&isKitchen(l[0].r)),"K",6); pack(sl.filter(l=>!isWet(l[0].r)&&!isKitchen(l[0].r)),"S",8);
  Dd.forEach(x=>{ const g=newG("D",{el:x.el,nm:x.nm}); addTo(g,x) });
  // порядок: світло, санвузол, кухня, кімнати, окремі лінії; усередині — за приміщеннями
  { const RK={L:0,W:1,K:2,S:3,D:4}, mi=g=>Math.min(...g.rooms.map(r=>ri.get(r.id))); gs.sort((a,b)=>RK[a.k]-RK[b.k]||mi(a)-mi(b)) }
  // ключ групи — щоб пам'ятати ручні зміни (автомат, резерв, захист, назва)
  gs.forEach(g=>{ const x=g.items[0]; g.key=g.tag?"T:"+g.tag:g.k==="D"?"D:"+(x.t==="wf"?"wf:"+x.r.id:x.q.id+":"+(x.j??"")):g.k+":"+g.rooms.map(r=>r.id).join(",");
    if(g.k==="L"){ g.a=10; g.ch="B"; g.sec=1.5; g.pr=g.wet?"rcbo":"" }
    else if(g.k==="D"){ g.p3=ph3&&g.kw>7.4; g.a=g.el.a||pick(EL_A.filter(a=>a>=16),g.p3?g.kw/.66:g.kw/.23); g.ch="C"; g.pr=g.el.w||(g.wet&&g.el.sock)?"rcbo":g.el.sock?"rcd":"" }
    else{ g.a=16; g.ch="C"; g.pr=g.k==="W"||g.wet?"rcbo":"rcd" }
    const o=S.go[g.key]; if(o?.a&&EL_A.includes(+o.a)) g.a=+o.a; g.sec=g.k==="L"&&g.a<=10?1.5:EL_SEC[g.a]; g.sec0=g.sec; if(g.pr==="rcbo"&&g.a>32) g.pr="rcd"; g.pr0=g.pr;
    if(o?.pr) g.pr=o.pr==="none"?"":o.pr;
    g.bk=S.bg[g.key]!=null?!!S.bg[g.key]:g.k==="L"||!!g.el?.a&&!!x.el?.bk||g.items.some(i=>i.bk);
    g.nm=g.k==="L"?"Освітлення":g.k==="W"?"Розетки санвузла":g.k==="K"?"Розетки кухні":g.k==="S"?"Розетки":g.nm; g.nm0=g.nm; if(o?.nm) g.nm=o.nm;
    g.where=g.rooms.map(r=>r.name||"Приміщення").join(", ") });
  // траса: від щитка вгору під стелю (15 см від стелі) або в підлогу, далі від точки до точки, до кожної — строго вертикально
  gs.forEach(g=>{ if(!panel){ g.len=null; return } const avg=g.items.reduce((a,x)=>a+x.h,0)/g.items.length;
    g.mode=g.k==="L"||(g.k==="D"&&avg>=120)?"ceil":g.items.some(x=>x.t==="wf")?"floor":S.rt;
    const drop=x=>x.inP?0:g.mode==="ceil"?(x.t==="lamp"||x.t==="spot"||x.t==="motc"?0:Math.max(0,x.H-15-x.h)):x.h, pv=g.mode==="ceil"?Math.max(0,panel.H-15-panel.h):panel.h;
    const ord=nnOrder(panel.xy,g.items); g.ord=ord; { const C=nzChain(fl,panel.xy,ord); g.path=C.pts; g.bad=C.bad } let L=pv;
    ord.forEach((x,i)=>{ x.dv=drop(x)*(i<ord.length-1?2:1); x.share=(x.seg+x.dv+pv/ord.length)/100*1.1+.3; x.ls=drop(x)/100+.3; L+=x.seg+x.dv });
    g.len=Math.round((L/100*1.1+.3*ord.length)*10)/10; g.strobe=Math.round((pv+ord.reduce((a,x)=>a+drop(x),0))/10)/10;
    // струм: світло й окремі лінії — за потужністю, розетки — за автоматом (можуть навантажити повністю)
    const far=(pv+ord.reduce((a,x)=>a+x.seg,0)+drop(ord[ord.length-1]))/100*1.1, Ib=g.k==="L"?g.kw/.23:g.k==="D"?g.kw/(g.p3?.66:.23):g.a;
    g.far=Math.round(far*10)/10; g.Ib=Math.round(Ib*10)/10; let sc=g.sec; while(vdrop(far,Ib,sc,g.p3)>VD_MAX&&sc<25) sc=SECS[SECS.indexOf(sc)+1]; g.sec=sc; g.vd=vdrop(far,Ib,sc,g.p3) });
  // фази для трифазного вводу: розкидаємо групи, щоб навантаження було рівним
  if(ph3){ const ld=[0,0,0]; [...gs].filter(g=>!g.p3).sort((a,b)=>b.kw-a.kw).forEach(g=>{ const i=ld.indexOf(Math.min(...ld)); g.L=i+1; ld[i]+=g.kw }) }
  gs.forEach((g,i)=>g.n=i+1);
  // ПЗВ для розеток: не більше трьох груп на один
  const rg=gs.filter(g=>g.pr==="rcd"), rcds=[]; for(let i=0;i<rg.length;i+=3) rcds.push(rg.slice(i,i+3));
  // одночасність: світло ×0,9, групи розеток по 1,5 кВт ×0,35, найбільша окрема лінія ×0,65, друга ×0,4, решта ×0,25
  const Pi=gs.reduce((a,g)=>a+g.kw,0), Dk=gs.filter(g=>g.k==="D").map(g=>g.kw).sort((a,b)=>b-a);
  const Pc=Math.round((gs.filter(g=>g.k==="L").reduce((a,g)=>a+g.kw,0)*.9+gs.filter(g=>"SKW".includes(g.k)).length*1.5*.35+(Dk[0]||0)*.65+(Dk[1]||0)*.4+Dk.slice(2).reduce((a,v)=>a+v,0)*.25)*100)/100;
  const Ic=ph3?Pc/.66:Pc/.23, inA=S.kw?[...EL_A].reverse().find(a=>a<=(ph3?S.kw/.66:S.kw/.23)*1.05)||16:pick(EL_A.filter(a=>a>=(ph3?25:32)),Ic);
  const rcA=inA>40?63:40, warn=[];
  gs.filter(g=>g.tag).forEach(g=>{ const lim=g.k==="L"?20:g.k==="S"?8:6; if(g.cnt>lim) warn.push(`Група ${g.n} «${g.nm}»: ${g.cnt} ${g.k==="L"?"світлових точок":"розеток"} — рекомендовано до ${lim} на автомат. Розділіть групу.`); if(g.k==="L"&&g.kw>2.2) warn.push(`Група ${g.n} «${g.nm}»: ${f2(g.kw)} кВт світла — забагато для B10, розділіть групу.`) });
  if(gs.some(g=>g.pr==="none"||(!g.pr&&g.wet))) gs.filter(g=>!g.pr&&g.wet).forEach(g=>warn.push(`Група ${g.n} «${g.nm}»: у санвузлі без ПЗВ / диф. автомата — так не можна.`));
  gs.filter(g=>g.bad).forEach(g=>warn.push(`Група ${g.n} «${g.nm}»: трасу не вдалося обійти заборонену зону — вона проходить крізь неї. Зітріть частину зони або перенесіть точку.`));
  gs.filter(g=>g.k==="D"&&g.kw/(g.p3?.66:.23)>g.a*1.02).forEach(g=>warn.push(`Група ${g.n} «${g.nm}»: ${f2(g.kw)} кВт — це ${sTxt(Math.round(g.kw/(g.p3?.66:.23)*10)/10)} А, більше за автомат ${g.a} А. ${!g.p3&&g.kw>14?"Потрібне трифазне живлення.":"Поставте більший автомат — переріз підбереться сам."}`));
  if(S.kw&&Pc>S.kw) warn.push(`Розрахункова потужність ${f2(Pc)} кВт більша за виділену ${f2(S.kw)} кВт: не вмикайте все одночасно або збільште потужність.`);
  // резерв: що живимо від генератора / інвертора
  const bk=gs.filter(g=>g.bk), Pb=Math.round(bk.reduce((a,g)=>a+(g.k==="L"||g.k==="D"?g.kw:Math.min(g.kw,1)),0)*100)/100;
  const invS=pick([3,3.6,5,6,8,10,12,15],Math.max(Pb*1.25,2)), invKw=S.invKw||invS, batS=pick([2.5,5,7.5,10,12.5,15,20,25,30],Pb*.3*S.hrs/.9), bat=S.bat||batS, genS=pick([2,3,5,6,8,10,12,15],Math.max(Pb*1.3,1.5));
  const pvN=S.pv>0?Math.ceil(S.pv*1000/450):0;
  const genI=genS/(ph3?.66:.23), genA=pick(EL_A.filter(a=>a>=16),genI), genSec=secFor(genA,S.gl*1.1,genI,ph3);
  const invI=invKw/(ph3?.66:.23)*1.25, invA=pick(EL_A.filter(a=>a>=16),invI), invSec=EL_SEC[invA];
  const batI=Math.round(invKw*1000/48), batA=pick(DC_A,batI*1.2), batSec=(DC_CAB.find(([i])=>i>=batA)||DC_CAB[DC_CAB.length-1])[1];
  // модулі DIN: ввід, реле, ПЗВ, автомати, резерв, свої пристрої; +20% запасу
  const P2=ph3?4:2; let mod=P2+P2+(S.spd?P2:0)+rcds.length*P2+gs.reduce((a,g)=>a+(g.p3?3:g.pr==="rcbo"?2:1),0)+(S.gen==="gen3"?P2:S.gen==="ats"?(ph3?6:4):0)+(S.inv?6:0)+(S.stab?0:0)+S.cx.reduce((a,c)=>a+(+c.m||0)*(+c.q||1),0);
  const box=pick([12,18,24,36,48,54,72,96,120],mod*1.2);
  return {fl,panel,gs,rcds,S,ph3,Pi:Math.round(Pi*100)/100,Pc,Ic:Math.round(Ic*10)/10,inA,rcA,mod,box,bk,Pb,invS,invKw,batS,bat,genS,genA,genSec,invA,invSec,batI,batA,batSec,inSec:EL_SEC[inA],pvN,warn} }
const grpBr=g=>(g.p3?"3P ":"")+g.ch+g.a+(g.pr==="rcbo"?" · диф. 30 мА":g.pr==="rcd"?" · через ПЗВ":"");
const grpCab=g=>`${g.p3?"5":"3"}×${String(g.sec).replace(".",",")}`;
// що піде в КП: роботи з прайсу і матеріали з довідника цін
function elKx(E){ const S=E.S, w=new Map(), m=new Map(), W=(n,k,u)=>{ w.set(n,[n,(w.get(n)?.[1]||0)+k,u||"шт"]) }, M=(n,k,u)=>{ m.set(n,[n,Math.round(((m.get(n)?.[1]||0)+k)*100)/100,u||"шт"]) };
  const ph3=E.ph3, gs=E.gs;
  if(S.mount==="niche"){ W(E.box<=36?"Вирізка ніші під електрощит (12-36 модулів)":"Вирізка ніші під електрощит (48-60 модулів)",1); W("Монтаж електрощита в нішу",1) }
  else W(E.box<=36?"Монтаж електрощита накладного (12-36 модулів)":E.box<=60?"Монтаж електрощита накладного (48-60 модулів)":E.box<=90?"Монтаж електрощита накладного (72-90 модулів)":"Монтаж електрощита накладного (120-180 модулів)",1);
  const bn=n=>n===12?"Щиток на 12 модулів прихований":`Щиток на ${n} ${[2,3,4].includes(n%10)&&!(n%100>=12&&n%100<=14)?"модулі":"модулів"}`; M(bn(E.box),1);
  W(ph3?"Установка автомата трьохполюсного":"Установка автомата двополюсного",1); M(ph3?`Автомат 3-полюсний ${E.inA} А`:`Автомат 2-полюсний ${E.inA} А`,1);
  W(ph3?"Установка реле напруги (трифазне)":"Установка реле напруги (однофазне)",1); M(ph3?"Реле напруги 3-фазне":E.inA>40?"Реле напруги 63 А":"Реле напруги",1);
  if(S.spd){ W("Установка обмежувача перенапруги (УЗІП)",1); M("Обмежувач перенапруги (УЗІП)",1) }
  if(E.rcds.length){ W("Установка пристрою захисного відключення (ПЗВ) - двухполюсний",E.rcds.length); M(`ПЗВ 2-полюсний ${E.rcA} А 30 мА`,E.rcds.length) }
  gs.forEach(g=>{ if(g.p3){ W("Установка автомата трьохполюсного",1); M(`Автомат 3-полюсний ${g.a} А`,1) } else if(g.pr==="rcbo"){ W("Установка автомата диференційного",1); M(`Диференційний автомат ${g.a} А 30 мА`,1) } else{ W("Установка автомата однополюсного",1); M(`Автомат 1-полюсний ${g.a} А`,1) }
    // кабель не 1,5 / 2,5 і не тепла підлога — тут, а не в точках
    if(g.len&&!((g.sec===1.5||g.sec===2.5)&&g.sec===g.sec0)&&!g.el?.wf){ W("Прокладка силового кабелю (в гофрі, трубі)",g.len,"м.п."); M(`Кабель ВВГнг ${grpCab(g)}`,Math.round(g.len*1.05*10)/10,"м.п.") } });
  W("Монтаж нульової шини",2); M("Шина нульова",2); M("Шина з'єднувальна (гребінка) 1P 63 А",Math.max(1,Math.ceil(gs.length/12)));
  if(S.gen){ const cab=`Кабель ВВГнг ${ph3?5:3}×${sTxt(E.genSec)}`;
    if(S.gen==="gen3"){ W(ph3?"Установка автомата перекидного чотирьохполюсного":"Установка автомата перекидного двухполюсного",1); M("Перемикач фаз / ATS (ручний перемикач мережа-генератор)",1) }
    else{ W("Установка АВР",1); M("Блок АВР (мережа – генератор)",1) }
    W("Установка та підключення промислової розетки на фасаді",1); M("Розетка промислова (вхід генератора)",1); W("Прокладка силового кабелю (в гофрі, трубі)",S.gl,"м.п."); M(cab,Math.round(S.gl*1.05*10)/10,"м.п.") }
  if(S.inv){ W("Монтаж і підключення гібридного інвертора",1); if([3,3.6,5,6,8,10,12,15].includes(E.invKw)) M(`Гібридний інвертор ${String(E.invKw).replace(".",",")} кВт`,1); else M("Гібридний інвертор (за 1 кВт)",E.invKw,"кВт");
    W("Монтаж і підключення акумуляторної батареї",1); M("Акумулятор LiFePO4 48 В (за 1 кВт·год)",E.bat,"кВт·год");
    W(ph3?"Установка автомата трьохполюсного":"Установка автомата двополюсного",2); M(`Автомат ${ph3?3:2}-полюсний ${E.invA} А`,2); W("Прокладка силового кабелю (в гофрі, трубі)",6,"м.п."); M(`Кабель ВВГнг ${ph3?5:3}×${sTxt(E.invSec)}`,6,"м.п."); W("Установка автомата перекидного двухполюсного",1); M("Перемикач фаз / ATS (ручний перемикач мережа-генератор)",1);
    M(`Автомат DC 2P ${E.batA} А (акумулятор)`,1); M(`Кабель акумуляторний ${E.batSec} мм²`,4,"м.п.");
    if(E.pvN){ W("Монтаж сонячних панелей",E.pvN); M("Сонячна панель 450 Вт",E.pvN); M("Автомат DC 2P 1000 В (сонячні панелі)",1); M("УЗІП DC (сонячні панелі)",1); W("Прокладка кабелю (в гофрі)",20,"м.п."); M("Кабель сонячний 6 мм²",40,"м.п.") } }
  if(S.ups){ W("Підключення ДБЖ котла",1); M("ДБЖ для котла 1 кВА (чиста синусоїда)",1); M("Акумулятор 12 В 100 А·год",1) }
  if(S.stab){ W("Установка та підключення стабілізатора напруги",1); M(`Стабілізатор напруги ${pick([5,8,10,15],E.Pc)} кВт`,1) }
  S.cx.forEach(c=>{ if(c.n) M(c.n,+c.q||1) });
  return {w:[...w.values()].map(([n,k,u])=>[n,Math.round(k*100)/100,u]),m:[...m.values()]} }

/* ---------- вода й каналізація ----------
   трійникова схема: магістраль від стояка від точки до точки, до кожної — відвід униз/вгору; колекторна — кожна точка окремою трубою від колектора
   каналізація: Ø50 з ухилом 3 см на 1 м, унітаз — Ø110, 2 см на 1 м, окремо прямо до стояка */
function wtDesign(fl,F){ F=F||flItems(fl); const sch=P.wt==="col"?"col":"tee", R=F.R, warn=[], ch={cold:[],hot:[],sew:[]}, org=t=>t==="cold"?R.cold:t==="hot"?(R.hot||R.boil||R.cold):t==="sew"?(R.sew||(R.cold&&{...R.cold,ap:1})):null;
  ["cold","hot"].forEach(t=>{ const o=org(t); if(!o) return; const pts=F.it.filter(x=>x.t===t&&!(x.self&&t==="hot"));
    if(sch==="col") pts.forEach(x=>{ const R=nzRoute(fl,o.xy,x.xy); x.seg=R.len; x.lp=(x.seg+x.h)/100*1.1+.3; ch[t].push(R.pts) }); else{ const ord=nnOrder(o.xy,pts), C=nzChain(fl,o.xy,ord); ord.forEach(x=>{ x.lp=(x.seg+x.h+30)/100*1.1+.3 }); ch[t].push(C.pts) } });
  F.it.filter(x=>x.t==="hot"&&x.self).forEach(x=>{ x.lp=(x.h+30)/100*1.1+.3 });
  // опалення: від котла — двотрубна, ланцюжком від радіатора до радіатора; без котла — кожен радіатор до найближчого стояка опалення
  const rads=F.it.filter(x=>x.t==="radf"), hl=x=>(2*x.seg+2*(x.h+30))/100*1.1+.5; ch.heat=[];
  if(rads.length){ if(R.kot){ const ord=nnOrder(R.kot.xy,rads), C=nzChain(fl,R.kot.xy,ord); ord.forEach(x=>{ x.lph=hl(x) }); ch.heat.push(C.pts) }
    else if(F.hr?.length) rads.forEach(x=>{ const o=F.hr.reduce((b,y)=>man(y.xy,x.xy)<man(b.xy,x.xy)?y:b), Rt=nzRoute(fl,o.xy,x.xy); x.seg=Rt.len; x.lph=hl(x); ch.heat.push(Rt.pts) });
    else warn.push({r:rads[0].r,k:"w",t:"Є радіатори, але немає котла чи стояка опалення — труби до радіаторів не порахувати (у КП буде по 6 м на радіатор). Поставте котел або «Стояк опалення»."}) }
  const so=org("sew"), ti=so?.q?.ti;
  if(so){ const all=F.it.filter(x=>x.t==="sew");
    all.filter(x=>x.q?.t==="wc").forEach(x=>{ const Rt=nzRoute(fl,so.xy,x.xy); x.dia=110; x.seg=x.run=Rt.len; ch.sew.push(Rt.pts); x.fall=Math.round(x.run*.02); x.lp=(x.run+x.h)/100*1.1+.3; if(so.ap) x.ap=1;
      if(x.run>100) warn.push({r:x.r,k:"w",t:`Унітаз ${fm(x.run)} м від стояка каналізації: Ø110 має йти прямо до стояка з ухилом 2 см на 1 м (перепад ${x.fall} см). Краще ставити ближче 1 м.`}) });
    let cum=0; const so5=nnOrder(so.xy,all.filter(x=>x.q?.t!=="wc")); ch.sew.push(nzChain(fl,so.xy,so5).pts); so5.forEach(x=>{ cum+=x.seg; x.dia=50; x.run=cum; x.fall=Math.round(cum*.03); x.lp=(x.seg+x.h)/100*1.1+.3; if(so.ap) x.ap=1 });
    all.forEach(x=>{ const he=x.h>0?x.h:(x.d?.sh??0), nm=x.d?.n||"Злив";
      if(ti!=null&&he<ti+x.fall) warn.push({r:x.r,k:"w",t:`${nm}: злив на ${he} см, а треба не нижче ${ti+x.fall} см (врізка в стояк ${ti} + перепад ${x.fall} см на ${fm(x.run)} м). Підніміть прилад на подіум або ставте ближче до стояка.`});
      else if(ti==null&&he===0) warn.push({r:x.r,k:"w",t:`${nm}: злив у підлозі — під трубу Ø${x.dia} потрібна стяжка або подіум, перепад ${x.fall} см на ${fm(x.run)} м від стояка.`}) }) }
  return {sch,warn,ti,ch} }

/* ---------- перевірки: правила безпеки і чи все на місці ---------- */
function fxRect(p,seg,ww){ const d=ptDef(p), W=fxW(p), D=fxD(p), [a,b]=seg, L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L], n=[-u[1],u[0]], s=fxX(p,L), g=(ww||0)/2+(d.gap||0);
  return {o:[a[0]+u[0]*s+n[0]*g,a[1]+u[1]*s+n[1]*g],u,n,W,D} }
const rectDist=(R,xy)=>{ const v=[xy[0]-R.o[0],xy[1]-R.o[1]], lx=v[0]*R.u[0]+v[1]*R.u[1], ly=v[0]*R.n[0]+v[1]*R.n[1]; return Math.hypot(Math.max(0,-lx,lx-R.W),Math.max(0,-ly,ly-R.D)) };
// вентиляція: повітря по кімнатах (ДБН В.2.2-15: житлові — 3 м³/год на 1 м², кухня 60, ванна чи туалет 25, суміщений санвузол 50), підбір установки, траси й КП
const vDia=q=>q<=85?100:q<=130?125:q<=215?160:q<=340?200:q<=530?250:315, vDifD=q=>q<=50?100:q<=90?125:160;
function vRoomQ(r,k){ const s=roomStat(r)?.floor||0; if(k==="sup") return Math.max(30,Math.round(s*3));
  if(isKitchen(r)) return 60; if(isWet(r)){ const ts=new Set((r.pts||[]).map(p=>p.t)); return ts.has("wc")&&(ts.has("bath")||ts.has("shower"))?50:25 } return 30 }
// повітря на 1 дифузор за замовчуванням (м³/год)
function vAutoQ(r,p){ const n=(r.pts||[]).filter(x=>x.t===p.t).reduce((a,x)=>a+Math.max(1,x.n||1),0)||1; return Math.round(vRoomQ(r,p.t==="vsup"?"sup":"ext")/n) }
function vDesign(fl,F){ F=F||flItems(fl); const all=F.vu||[], dec=all.filter(u=>ptDef(u.q).dec), cen=all.filter(u=>!ptDef(u.q).dec), u=cen[0]||null, uv=u?ptDef(u.q):null, exo=!!uv?.exo, out=F.R.vo||null;
  const sch=P.vt==="rad"?"rad":"trunk", warn=[], lines=[];
  const pts=F.it.filter(x=>x.t==="vsup"||x.t==="vext"); pts.forEach(x=>{ x.vq=+x.q.q>0?Math.round(+x.q.q):vAutoQ(x.r,x.q); x.vqt=x.vq*x.n });
  const sup=pts.filter(x=>x.t==="vsup"), ext=pts.filter(x=>x.t==="vext"), sm=l=>l.reduce((a,x)=>a+x.vqt,0);
  // рекуператор працює збалансовано: меншу сторону збільшуємо до більшої (лише дифузори з повітрям «за нормою»)
  let bal="";
  if(!exo&&sup.length&&ext.length){ const a=sm(sup), b=sm(ext); if(a!==b){ const lo=a<b?sup:ext, tg=Math.max(a,b), au=lo.filter(x=>!(+x.q.q>0)), man0=sm(lo.filter(x=>+x.q.q>0)), as=sm(au);
    if(as>0&&tg>man0){ const f=(tg-man0)/as; au.forEach(x=>{ x.vq=Math.round(x.vq*f); x.vqt=x.vq*x.n }); bal=(a<b?"Приплив":"Витяжку")+" збільшено до "+tg+" м³/год — для балансу" } } }
  const Qs=sm(sup), Qe=sm(ext);
  const S=Math.round(fl.rooms.reduce((a,r)=>a+(place(r).ph?0:roomStat(r)?.floor||0),0)*100)/100;
  const fans=F.it.filter(x=>x.t==="fan").reduce((a,x)=>a+x.n,0);
  const any=!!(all.length||pts.length||out||fans); if(!any) return {any:false,warn,lines};
  const need=Math.max(exo?Qe:Math.max(Qs,Qe),pts.length?0:Math.round(S*VM2));
  const cap=u?(uv.cap||pick(VCAP,need*1.1)):0;
  const L=new Map(), addL=(d,v)=>{ if(v>0) L.set(d,(L.get(d)||0)+v) }, dif=new Map(); let flex=0, outl=0, coll=0, tees=0, elb=0, red=0;
  // мережа від установки: магістральна — ланцюжком, діаметр за повітрям, що йде далі; колекторна — до кожного дифузора свої гнучкі Ø75 (до 30 м³/год кожна)
  const net=(list,cls)=>{ if(!u||!list.length) return; const nodes=list.map(x=>({...x}));
    nodes.forEach(x=>{ dif.set(vDifD(x.vq),(dif.get(vDifD(x.vq))||0)+x.n) });
    if(sch==="rad"){ let o=0; nodes.forEach(x=>{ const nd=Math.ceil(x.vq/30)*x.n, l=man(u.xy,x.xy)/100*1.15+1; flex+=l*nd; o+=nd; lines.push([cls,[u.xy,x.xy]]) });
      const c=Math.ceil(o/10); coll+=c; addL(VOD[cap]||160,2); outl+=o; elb+=2; return }
    const ord=nnOrder(u.xy,nodes); let rest=sm(ord), prev=0;
    ord.forEach((x,i)=>{ const d=vDia(rest); addL(d,x.seg/100*1.15+.5); if(x.n>1) addL(vDia(x.vq),(x.n-1)*1.2); if(prev&&d!==prev) red++; prev=d; rest-=x.vqt; tees+=(i<ord.length-1?1:0)+(x.n-1); elb+=2 });
    lines.push([cls,[u.xy,...ord.map(x=>x.xy)]]) };
  if(u){ if(!exo) net(sup,"pl-rt-vs"); net(ext,"pl-rt-ve") }
  // вихід на фасад: забір і викид (для витяжної — лише викид), ізольовані
  let Lo=0, nOut=0; const dO=VOD[cap]||160;
  if(u){ nOut=exo?1:2; Lo=((out?man(u.xy,out.xy)/100:2)*1.15+1)*nOut; if(out) lines.push(["pl-rt-vo",[u.xy,out.xy]]) }
  // перевірки
  const kids=(f,t)=>[...new Set(fl.rooms.filter(r=>!place(r).ph&&roomStat(r)&&f(r)&&!(r.pts||[]).some(p=>[].concat(t).includes(p.t))).map(r=>r.name||"Приміщення"))];
  if(pts.length&&!u) warn.push({r:null,k:"v",t:"Є дифузори вентиляції, але на поверсі немає вентустановки — поставте її (коридор, комора, горище), щоб порахувати повітропроводи."});
  if(u&&!exo){ if(!pts.length) warn.push({r:u.r,k:"v",t:"Вентустановка без дифузорів: додайте «Приплив» у кімнати і «Витяжку» на кухні, у ванній і санвузлі (кнопки на стелі приміщення)."});
    else{ const ns=kids(r=>!isWet(r)&&!isKitchen(r)&&!/коридор|хол|передпок|комор|гардероб|балкон|лоджі|тамбур/i.test(r.name||""),"vsup"), ne=kids(r=>isWet(r)||isKitchen(r),["vext","fan"]);
      if(ns.length) warn.push({r:null,k:"v",t:`Без припливу: ${ns.join(", ")}.`}); if(ne.length) warn.push({r:null,k:"v",t:`Без витяжки: ${ne.join(", ")}.`});
      if(!bal&&Qs&&Qe&&Math.abs(Qs-Qe)>.25*Math.max(Qs,Qe)) warn.push({r:null,k:"v",t:`Приплив ${Qs} і витяжка ${Qe} м³/год сильно різняться — рекуператор працює збалансовано. Змініть повітря на дифузорах або додайте точки.`}) } }
  if(u&&exo&&sup.length) warn.push({r:null,k:"v",t:"Установка лише витяжна — дифузори «Приплив» не підключено. Приплив — через віконні або стінові клапани."});
  if(u&&uv.cap&&need>uv.cap) warn.push({r:u.r,k:"v",t:`Установки ${uv.cap} м³/год замало: потрібно ≈ ${need} м³/год. Виберіть більшу або «Підібрати за площею».`,fix:{a:"editPt",id:u.q.id}});
  if(u&&!out) warn.push({r:u.r,k:"v",t:"Не позначено вихід на фасад / дах — для забору й викиду взято по 2 м. «⚡ точка» → Вентиляція → «Вихід на фасад»."});
  if(cen.length>1) warn.push({r:cen[1].r,k:"v",t:"На поверсі дві центральні вентустановки — рахую від першої."});
  const Ls=[...L.values()].reduce((a,v)=>a+v,0);
  return {any,u,uv,exo,dec,out,cap,need,S,Qs,Qe,bal,sch,fans,L,dif,flex,coll,tees,elb,red,Lo,nOut,dO,Lsum:Math.round((Ls+flex)*10)/10,warn,lines,
    room:u?u.r:dec[0]?.r||pts[0]?.r||null,uName:u?(exo?"Канальний витяжний вентилятор":`Припливно-витяжна установка з рекуперацією ${cap} м³/год`)+(uv.cap?"":" (підібрано)"):""} }
// у КП: роботи з прайсу і матеріали з довідника
function vKx(V){ const w=new Map(), m=new Map(), r2=v=>Math.round(v*100)/100, W=(n,k,u)=>{ if(k>0) w.set(n,[n,r2((w.get(n)?.[1]||0)+k),u||"шт"]) }, M=(n,k,u)=>{ if(k>0) m.set(n,[n,r2((m.get(n)?.[1]||0)+k),u||"шт"]) };
  const cl=d=>d<=160?"Ø100–160":"Ø200–315", HOLE="Алмазне свердління отвору під повітропровід (Ø125–200 мм)";
  if(V.u){ if(V.exo){ W("Установка та підключення вентилятора",1); M("Вентилятор канальний 125 мм",1) }
    else{ W("Монтаж припливно-витяжної установки з рекуперацією",1); M(`Припливно-витяжна установка з рекуперацією ${V.cap} м³/год`,1); W("Монтаж шумоглушника",2); M(`Шумоглушник для повітропроводу ${cl(V.dO)}`,2); M("Сифон для відведення конденсату",1); W("Пусконалагодження системи вентиляції",1) } }
  V.dec.forEach(()=>{ W("Монтаж децентралізованого рекуператора",1); M("Рекуператор настінний",1); W(HOLE,1) });
  let rig=0; V.L.forEach((len,d)=>{ rig+=len; W("Монтаж вентиляції",len,"м.п."); M(`Повітропровід круглий оцинкований Ø${d}`,len*1.05,"м.п.") });
  if(V.flex){ W("Прокладання гнучкого повітропроводу Ø75",V.flex,"м.п."); M("Повітропровід напівгнучкий Ø75",V.flex*1.1,"м.п.") }
  if(V.coll){ W("Монтаж розподільчого колектора вентиляції",V.coll); M("Колектор розподільчий вентиляції (10 виходів Ø75)",V.coll) }
  if(V.Lo){ W("Монтаж вентиляції",V.Lo,"м.п."); M(`Повітропровід гнучкий ізольований Ø${V.dO}`,V.Lo*1.1,"м.п."); W("Монтаж вентиляційної решітки",V.nOut); M("Решітка вентиляційна зовнішня металева",V.nOut); W(HOLE,V.nOut) }
  V.dif.forEach((n,d)=>{ W("Монтаж вентиляційної решітки",n); M(`Дифузор вентиляційний ${d} мм`,n) });
  const big=[...V.L.keys()].some(d=>d>160);
  M(`Трійник для повітропроводу ${big?"Ø200–315":"Ø100–160"}`,V.tees); M(`Відвід 90° для повітропроводу ${big?"Ø200–315":"Ø100–160"}`,V.elb); M(`Перехід для повітропроводу ${big?"Ø200–315":"Ø100–160"}`,V.red);
  M("Хомут для повітропроводу",Math.ceil((rig+V.Lo)/1.5)); M("Скотч алюмінієвий",Math.ceil((rig+V.flex+V.Lo)/15));
  return {w:[...w.values()],m:[...m.values()]} }
function ventHTML(fl){ const V=vDesign(fl); if(!V.any) return ""; const ch=(k,l)=>`<button class="pl-chip${V.sch===k?" on":""}" data-a="vtSch" data-v="${k}">${l}</button>`;
  return `<div class="pl-card"><div class="pl-sec">🌀 Вентиляція</div>${V.u?`<p style="margin:0 0 8px"><b>${esc(V.uName)}</b></p>`:""}
   <dl class="pl-kv"><dt>Площа</dt><dd>${f2(V.S)} м²</dd>${V.Qs+V.Qe?`<dt>Приплив / витяжка</dt><dd>${V.Qs} / ${V.Qe} м³/год</dd>`:""}${V.u&&!V.exo?`<dt>Установка</dt><dd class="pl-big">${V.cap} м³/год${V.need?` <span class="pl-mut">(потрібно ≈ ${V.need})</span>`:""}</dd>`:""}${V.dec.length?`<dt>Децентралізовані</dt><dd>${V.dec.length} шт</dd>`:""}${V.fans?`<dt>Витяжні вентилятори</dt><dd>${V.fans} шт</dd>`:""}${V.Lsum?`<dt>Повітропроводи</dt><dd>≈ ${f2(V.Lsum)} м${V.flex?` (гнучкі Ø75 ${f2(V.flex)} м)`:""}</dd>`:""}${V.Lo?`<dt>До фасаду</dt><dd>≈ ${f2(V.Lo)} м, Ø${V.dO}</dd>`:""}</dl>${V.bal?`<p class="pl-hint" style="margin:6px 0 0">${V.bal}.</p>`:""}
   ${V.u&&!V.exo?`<div class="pl-row" style="margin-top:10px">${ch("trunk","Магістральна")}${ch("rad","Колекторна (гнучкі Ø75)")}</div>
   <p class="pl-hint">${V.sch==="rad"?"Від установки — розподільчий колектор, далі до кожного дифузора окремий гнучкий повітропровід Ø75 (до 30 м³/год кожен): тихо, легко ховається в стяжці чи стелі, але більше метрів.":"Від установки магістраль іде від дифузора до дифузора, діаметр зменшується за кількістю повітря: коротше, але потрібен простір під стелею (короб чи підвісна стеля)."}</p>`:""}
   <p class="pl-hint">Повітря: житлові кімнати — 3 м³/год на 1 м² (не менше 30), кухня 60, ванна чи туалет 25, суміщений санвузол 50 м³/год; установка — із запасом 10 %. Повітря на дифузорі можна змінити. Траси — шар «〰 Траси».</p></div>` }
function ruleWarn(fl,F,Wd){ F=F||flItems(fl); Wd=Wd||wtDesign(fl,F); const out=[...Wd.warn], eTypes=["sock","sockp","appl","sw"], CC=circuits(fl);
  fl.rooms.forEach(r=>{ const p=place(r); if(p.ph||!roomStat(r)) return; const pts=r.pts||[], c=labelPt(p.Q,p.bb), has=t=>pts.some(q=>q.t===t);
    const wetFx=pts.filter(q=>(q.t==="bath"||q.t==="shower")&&q.wall>=0&&p.segs[q.wall]).map(q=>({q,R:fxRect(q,p.segs[q.wall])})), ks=pts.filter(q=>q.t==="ksink"&&q.wall>=0&&p.segs[q.wall]).map(q=>({q,R:fxRect(q,p.segs[q.wall])}));
    pts.filter(q=>eTypes.includes(q.t)&&q.wall>=0&&p.segs[q.wall]).forEach(q=>{ const xy=ptXY(q,p.segs,c,0,0), h=q.h??ptDef(q).h??0, nm=PT[q.t].n;
      wetFx.forEach(({q:f,R})=>{ const dd=rectDist(R,xy); if(dd<60&&h<225) out.push({r,k:"e",t:`${nm} на стіні ${q.wall+1} — ${Math.round(dd)} см від ${PT[f.t].n.toLowerCase()}: у санвузлі розетки й вимикачі — не ближче 60 см від ванни й душу (зона 2). Перенесіть далі.`,fix:{a:"editPt",id:q.id}}) });
      if(q.t!=="sw") ks.forEach(({R})=>{ const dd=rectDist(R,xy); if(dd<50&&h<150) out.push({r,k:"e",t:`${nm} на стіні ${q.wall+1} — ${Math.round(dd)} см від мийки. Рекомендовано не ближче 50 см (бризки).`,fix:{a:"editPt",id:q.id}}) }) });
    const light=pts.some(q=>["lamp","spot","sconce"].includes(q.t))||(r.led||[]).length;
    if(!light) out.push({r,k:"c",t:"Немає освітлення.",fix:{a:"fixLamp"}});
    else{ const nm=[...pts.filter(q=>LT.includes(q.t)&&q.sw!=="-"&&!CC.by.get(q.id)).map(q=>PT[q.t].n.toLowerCase()),...((r.led||[]).some(l=>l.sw!=="-"&&!CC.by.get("led:"+l.id))?["LED-підсвітка"]:[])];
      if(nm.length) out.push({r,k:"c",t:has("mot")||has("motc")||pts.some(q=>q.ms)||has("sw")?`Без вимикача й датчика руху: ${nm.join(", ")}.`:"Є світло, але немає вимикача (або датчика руху).",fix:{a:"fixSw"}}) }
    roomSws(r).forEach(p=>{ for(let j=0;j<swK(p);j++){ const e=CC.C.get(p.id+":"+j); if(e&&!e.L.length) out.push({r,k:"c",t:`Вимикач ${keyLab(r,p,j)} нічого не вмикає — прив'яжіть до нього світло або зменшіть кількість клавіш.`,fix:{a:"editPt",id:p.id}}) } });
    (r.led||[]).forEach(l=>{ if(!(ledLen(r,l)>0)) return; const P=ledPow(r,l,F.panel), nm=ledName(r,l), fx={a:"editLed",id:l.id};
      if(P.feeds>P.fs.length) out.push({r,k:"e",t:`LED «${nm}»: потрібно ${nTochok(P.feeds)} підключення (${P.vt} В — до ${P.run} м від однієї), а місце на кресленні не визначити — позначте майстру.`,fix:fx});
      if(P.mode==="panel"&&!F.panel) out.push({r,k:"e",t:`LED «${nm}»: блок живлення в щитку, а щиток не поставлено.`,fix:fx});
      if(P.vd>LV_VD) out.push({r,k:"e",t:`LED «${nm}»: блок живлення надто далеко від стрічки — втрата ${lvTxt(P.vd)} % навіть на ПВС 2×10. Перенесіть ближче.`,fix:fx}) });
    if(pts.some(q=>q.t==="mot"||q.t==="motc")&&!pts.some(q=>["lamp","spot","sconce"].includes(q.t))&&!(r.led||[]).length) out.push({r,k:"c",t:"Датчик руху є, а світла немає."});
    if(!isWet(r)&&!pts.some(q=>q.t==="sock")) out.push({r,k:"c",t:"Немає жодної розетки."});
    if(isWet(r)&&(has("bath")||has("shower"))&&!has("fan")&&!has("vext")) out.push({r,k:"v",t:"Немає витяжки: поставте витяжний вентилятор або дифузор «Витяжка» від вентустановки.",fix:{a:"fixFan"}});
    if(has("fan")&&has("vext")) out.push({r,k:"v",t:"Тут і витяжний вентилятор, і дифузор витяжки від установки — зазвичай потрібне щось одне."});
    pts.filter(q=>ptDef(q)?.ask&&q.mx==null).forEach(q=>out.push({r,k:"c",tr:"w",t:`${PT[q.t].n}: де буде змішувач?`,fix:{a:"editPt",id:q.id}}));
    if(isKitchen(r)&&!pts.some(q=>q.t==="appl")) out.push({r,k:"c",t:"Кухня без техніки: додайте варильну, духовку, витяжку, холодильник («⚡ точка» → Техніка) — щиток порахує окремі лінії."}) });
  if(F.panel&&isWet(F.panel.r)) out.push({r:F.panel.r,k:"e",t:"Електрощиток у санвузлі — так не можна. Перенесіть у коридор чи іншу суху кімнату.",fix:{a:"editPt",id:F.panel.q.id}});
  if(F.it.some(x=>PT[x.t]?.g==="e")&&!F.panel) out.push({r:null,k:"c",t:"Немає електрощитка на поверсі — кабель і групи не порахувати.",fix:{a:"fixPanel"}});
  out.push(...vDesign(fl,F).warn);
  return out }

// довжини: кабель — по групах щитка, труби — за схемою розведення; кожен прилад сам додає свої виводи
function ptCalc(fl){ const res=new Map(), F=flItems(fl), E=elDesign(fl,F), Wd=wtDesign(fl,F); let wfCol=0;
  const radL=new Map(F.it.filter(x=>x.t==="radf"&&x.lph!=null).map(x=>[x.q.id,Math.round(x.lph*10)/10]));
  fl.rooms.forEach(r=>{ const p=place(r), o={tj:new Map(),oth:new Map(),fxn:new Map(),e:{sock:0,sw:0,light:0,other:0},w:{cold:0,hot:0,sew:0},cab:0,pipe:0,hp:0,noCab:0,noPipe:0,noR:new Set(),wf:null,led:0}; res.set(r.id,o); if(p.ph) return;
    if(r.wf){ o.wf={k:r.wf,...wfArea(r)}; if(r.wf==="water"&&!wfCol){ wfCol=1; o.oth.set("Монтаж колектора/гребінки",{t:"Монтаж колектора/гребінки",q:1,pw:1,u:"шт"}) } }
    const job=(t,q,u,pw)=>{ const v=o.oth.get(t)||{t,q:0,...(pw?{pw:1,u:u||"шт"}:{})}; v.q=Math.round((v.q+q)*100)/100; o.oth.set(t,v) }; o.job=job;
    (r.led||[]).forEach(l=>{ const m=Math.round(ledLen(r,l))/100; if(!(m>0)) return; o.led=Math.round((o.led+m)*100)/100; job(LED_JOB,m); o.oth.get(LED_JOB).off=LED_OFF; if(l.k==="ceil"&&l.v==="box") job(LED_BOX,m) });
    (r.pts||[]).forEach(q=>{ const d=ptDef(q); if(!d||q.t==="panel") return; const lph=radL.get(q.id);
      if(lph!=null){ o.hp+=lph; if(d.o){ const g=o.tj.get(d.o)||{t:d.o,n:0,lc:0,lp:0,ls:0,nc:0,np:0,ns:0}; g.n++; o.tj.set(d.o,g) } }
      else if(d.o) job(d.o,1);
      (d.ow||[]).forEach(([n,k,u])=>job(n,k,u,1));
      if(PT[q.t].g==="f"||PT[q.t].g==="m"){ const nm=d.n+(d.vars?" ("+d.vars[d.vk].n.toLowerCase()+")":""); o.fxn.set(nm,(o.fxn.get(nm)||0)+1) } }) });
  F.it.forEach(x=>{ const o=res.get(x.r.id), t=x.t, d=PT[t]; if(!o||!d) return; const n=x.n;
    if(t==="sock"||t==="sockp"||t==="appl") o.e.sock+=n; else if(t==="sw") o.e.sw+=n; else if(t==="mot"||t==="motc") o.e.mot=(o.e.mot||0)+n; else if(t==="lamp"||t==="spot"||t==="sconce") o.e.light+=n; else if(d.g==="e") o.e.other+=n;
    if(t in o.w) o.w[t]+=n;
    if(d.g==="e"&&x.share!=null) o.cab+=x.share;
    if(!d.k||x.inc) return; let lc=null, lp=null, ls=null;
    if(d.g==="e"&&t!=="spot"&&t!=="box"){ if(x.share!=null){ lc=x.g&&(x.g.sec===1.5||x.g.sec===2.5)&&x.g.sec===x.g.sec0?Math.round(x.share/n*10)/10:0; ls=Math.round(x.ls*10)/10 } else o.noCab+=n }
    if(d.g==="w"||d.g==="s"){ if(x.lp!=null){ lp=Math.round(x.lp*10)/10; o.pipe+=lp*n; if(x.ap) o.apSew=1; if(x.dia===110) lp=0 } else{ o.noPipe+=n; o.noR.add(t) } }
    const cb=t==="sw"?swCab(swK(x.q))[0]:t==="lamp"&&x.q.g2?4:3, mr=cb!==3||t==="sw"&&swK(x.q)>1?{...(cb!==3?{"Кабель ВВГнг 3×1,5":`Кабель ВВГнг ${cb}×1,5`}:{}),...(t==="sw"&&swK(x.q)>1?{"Вимикач (матеріал замовника)":swK(x.q)===2?"Вимикач двоклавішний":"Вимикач трьохклавішний"}:{})}:null, tk=d.k+(mr?"|"+JSON.stringify(mr):"");
    const g=o.tj.get(tk)||{t:d.k,n:0,lc:0,lp:0,ls:0,nc:0,np:0,ns:0,...(mr?{mr}:{})}; g.n+=n; if(lc!=null){ g.lc+=lc*n; g.nc+=n } if(lp!=null){ g.lp+=lp*n; g.np+=n } if(ls!=null){ g.ls+=ls*n; g.ns+=n } o.tj.set(tk,g) });
  const fsuf=P.floors.length>1?" · "+fl.name:"", wcs=F.it.filter(x=>x.t==="sew"&&x.dia===110&&x.lp!=null&&!x.inc); // підвісний з інсталяцією — Ø110 уже в комплексі
  if(wcs.length){ const L=Math.round(wcs.reduce((a,x)=>a+x.lp,0)*10)/10, t="Каналізація Ø110 до унітаза"+fsuf; res.get(wcs[0].r.id)?.oth.set(t,{t,q:1,kx:{w:[["Прокладка труб",L,"м.п."]],m:[["Труба каналізаційна 110 мм",Math.round(L*1.1*10)/10,"м.п."],["Коліно каналізаційне 110×45°",2*wcs.length,"шт"]]}}) }
  if(Wd.sch==="col"&&F.R.cold){ const nC=F.it.filter(x=>x.t==="cold").length, nH=F.it.filter(x=>x.t==="hot"&&!x.self).length, t="Колектор водопостачання за планом"+fsuf;
    if(nC+nH) res.get(F.R.cold.r.id)?.oth.set(t,{t,q:1,kx:{w:[["Монтаж колектора/гребінки",nC+nH,"контур"]],m:[["Колектор водопостачання 3 виходи",Math.ceil(nC/3)+Math.ceil(nH/3),"шт"]]}}) }
  if(E.panel){ const o=res.get(E.panel.r.id); o.pnl=1; o.el=E; if(E.gs.length){ const t="Електрощит за планом"+(P.floors.length>1?" · "+fl.name:""); o.oth.set(t,{t,q:1,kx:elKx(E)}) } }
  // датчики руху: настінний — точка вимикача + сам датчик; стельовий — встановлення, кабель від групи світла, датчик
  fl.rooms.forEach(r=>{ const o=res.get(r.id); if(!o||place(r).ph) return; const ps=r.pts||[], nw=ps.filter(q=>q.t==="mot").reduce((a,q)=>a+Math.max(1,q.n||1),0), cq=F.it.filter(x=>x.r===r&&x.t==="motc"), nc=cq.reduce((a,x)=>a+x.n,0); if(!nw&&!nc) return;
    const cab=Math.round(cq.reduce((a,x)=>a+(x.share||0),0)*10)/10, t="Датчики руху"+fsuf, w=[], m=[];
    if(nc){ w.push(["Установка датчиків руху, датчиків світла",nc,"шт"]); if(cab) w.push(["Прокладка кабелю (в гофрі)",cab,"м.п."]); m.push(["Датчик руху стельовий 360°",nc,"шт"]); if(cab) m.push(["Кабель ВВГнг 3×1,5",Math.round(cab*1.05*10)/10,"м.п."]) }
    if(nw) m.push(["Датчик руху настінний 180°",nw,"шт"]);
    o.oth.set(t,{t,q:1,kx:{w,m}}) });
  // живлення LED: блоки за потужністю, провід ПВС від блока до стрічки, кабель 220 В від групи світла, шнур для стрічки 220 В
  fl.rooms.forEach(r=>{ const o=res.get(r.id); if(!o||place(r).ph||!(r.led||[]).length) return; const w=[], m=[], r2=v=>Math.round(v*100)/100;
    const W=(n,k,u)=>{ if(!(k>0)) return; const e=w.find(x=>x[0]===n); if(e) e[1]=r2(e[1]+k); else w.push([n,r2(k),u||"шт"]) }, M=(n,k,u)=>{ if(!(k>0)) return; const e=m.find(x=>x[0]===n); if(e) e[1]=r2(e[1]+k); else m.push([n,r2(k),u||"шт"]) };
    let N=0, Wt=0;
    E.gs.forEach(g=>g.items.forEach(x=>{ if(x.t!=="led"||x.r!==r) return; const P=x.P; if(!x.j) Wt+=P.W;
      const sh=x.share!=null&&(g.sec===1.5||g.sec===2.5)&&g.sec===g.sec0?Math.round(x.share*10)/10:0;
      if(sh){ W("Прокладка кабелю (в гофрі)",sh,"м.п."); M(`Кабель ВВГнг 3×${sTxt(g.sec)}`,sh*1.05,"м.п.") }
      if(P.vt==="220"){ M("Шнур живлення для LED-стрічки 220 В",1); return }
      const u=x.u; if(!u) return; N+=u.n; W("Установка та підключення трансформатора",u.n); M(`Блок живлення LED ${P.vt} В ${u.ps} Вт`,u.n);
      u.lvs.forEach(v=>{ if(v.L){ W("Прокладка кабелю (в гофрі)",v.L,"м.п."); M(`Провід ПВС 2×${sTxt(v.sec)}`,v.L*1.05,"м.п.") } }) }));
    o.ledN=N; o.ledW=Wt; if(w.length||m.length){ const t=LED_PWR+fsuf; o.oth.set(t,{t,q:1,kx:{w,m}}) } });
  // труби опалення від котла / стояка до радіаторів — окремим рядком у приміщенні з радіаторами
  res.forEach((o,id)=>{ if(!(o.hp>0)) return; const L=Math.round(o.hp*10)/10, t="Труби опалення до радіаторів"+fsuf;
    o.oth.set(t,{t,q:1,kx:{w:[["Прокладка труб",L,"м.п."]],m:[["Труба ППР армована 25 мм",Math.round(L*1.1*10)/10,"м.п."],["Коліно ППР 25",Math.ceil(L/2.5),"шт"],["Муфта ППР 25",Math.ceil(L/4),"шт"]]}}) });
  { const V=vDesign(fl,F), o=V.room&&res.get(V.room.id); if(o&&(V.u||V.dec.length)){ const t="Вентиляція за планом"+fsuf; o.oth.set(t,{t,q:1,kx:vKx(V)}); o.vent={qs:V.Qs,qe:V.Qe,L:V.Lsum+V.Lo,cap:V.u&&!V.exo?V.cap:0} } }
  res.forEach(o=>{ delete o.job });
  return res }
// тепла підлога: площа підлоги мінус те, що стоїть на підлозі (ванна, піддон, тумби, шафи, пральна…)
function wfArea(r){ const s=roomStat(r); if(!s) return {S:0,ex:0}; const ex=(r.pts||[]).reduce((a,p)=>{ const d=ptDef(p); return a+(d?.nofl&&p.wall>=0?fxW(p)*fxD(p)/1e4:0) },0);
  return {S:Math.max(0,Math.round((s.floor-ex)*100)/100),ex:Math.round(Math.min(ex,s.floor)*100)/100} }
// у КП: роботи «точка» з кількістю і середньою довжиною кабелю (lc) чи труби (lp) на точку — якщо її пораховано для всіх точок
const ptJobs=o=>[...o.tj.values()].map(g=>{ const p={}; if(g.nc&&g.nc===g.n) p.lc=Math.round(g.lc/g.n*10)/10; if(g.np&&g.np===g.n) p.lp=Math.round(g.lp/g.n*10)/10; if(g.ns&&g.ns===g.n) p.ls=Math.round(g.ls/g.n*10)/10; return {t:g.t,n:g.n,...(Object.keys(p).length?{p}:{}),...(g.mr?{mr:g.mr}:{})} });
function ptSumHTML(list,title){ const t={sock:0,sw:0,mot:0,light:0,other:0,cold:0,hot:0,sew:0,cab:0,pipe:0,hp:0,noCab:0,noPipe:0}, fx=new Map(), noR=new Set(), wf={el:0,water:0}; let pnl=0, apS=0, led=0, ledN=0; const vt={qs:0,qe:0,L:0,cap:0};
  list.forEach(o=>{ if(!o) return; led+=o.led||0; ledN+=o.ledN||0; if(o.vent){ vt.qs+=o.vent.qs; vt.qe+=o.vent.qe; vt.L+=o.vent.L; vt.cap=Math.max(vt.cap,o.vent.cap) } if(o.wf) wf[o.wf.k]+=o.wf.S; if(o.apSew) apS=1; for(const k in o.e) t[k]+=o.e[k]; for(const k in o.w) t[k]+=o.w[k]; t.cab+=o.cab; t.pipe+=o.pipe; t.hp+=o.hp||0; t.noCab+=o.noCab; t.noPipe+=o.noPipe; o.fxn.forEach((q,n)=>fx.set(n,(fx.get(n)||0)+q)); o.noR.forEach(k=>noR.add(k)); if(o.pnl) pnl++ });
  if(pnl) fx.set("Електрощиток",pnl);
  if(!(t.sock+t.sw+t.light+t.other+t.cold+t.hot+t.sew+fx.size+wf.el+wf.water+led+vt.L)) return "";
  return `<div class="pl-card"><div class="pl-sec">${title}</div><dl class="pl-kv">
   ${t.sock?`<dt>Розетки</dt><dd>${t.sock}</dd>`:""}${t.sw?`<dt>Вимикачі</dt><dd>${t.sw}</dd>`:""}${t.mot?`<dt>Датчики руху</dt><dd>${t.mot}</dd>`:""}${t.light?`<dt>Світлові точки</dt><dd>${t.light}</dd>`:""}${t.other?`<dt>Коробки, вентилятори</dt><dd>${t.other}</dd>`:""}${t.cab?`<dt>Кабель ≈</dt><dd>${f2(t.cab)} м</dd>`:""}
   ${t.cold+t.hot?`<dt>Вода холодна / гаряча</dt><dd>${t.cold} / ${t.hot}</dd>`:""}${t.sew?`<dt>Каналізація</dt><dd>${t.sew}</dd>`:""}${t.pipe?`<dt>Труби ≈</dt><dd>${f2(t.pipe)} м</dd>`:""}${t.hp?`<dt>Труби опалення ≈</dt><dd>${f2(t.hp)} м</dd>`:""}
   ${wf.el?`<dt>Тепла підлога електрична</dt><dd>${f2(wf.el)} м²</dd>`:""}${wf.water?`<dt>Тепла підлога водяна</dt><dd>${f2(wf.water)} м²</dd>`:""}${led?`<dt>LED-підсвітка</dt><dd>${f2(led)} м</dd><dt>Блоки живлення</dt><dd>${ledN} шт</dd>`:""}
   ${vt.cap?`<dt>Вентустановка</dt><dd>${vt.cap} м³/год</dd>`:""}${vt.qs+vt.qe?`<dt>Приплив / витяжка</dt><dd>${vt.qs} / ${vt.qe} м³/год</dd>`:""}${vt.L?`<dt>Повітропроводи ≈</dt><dd>${f2(vt.L)} м</dd>`:""}
   ${[...fx].map(([n,q])=>`<dt>${esc(n)}</dt><dd>${q} шт</dd>`).join("")}</dl>${apS?`<div class="pl-msg pl-wr">Стояк каналізації не вказано: каналізацію пораховано від стояка води.</div>`:""}
   ${t.noCab?`<div class="pl-msg pl-wr">Поставте електрощиток на цьому поверсі, щоб порахувати кабель (без довжини: ${t.noCab} точ.)</div>`:""}${t.noPipe?`<div class="pl-msg pl-wr">Поставте ${[...noR].map(k=>({cold:"стояк холодної води",hot:"стояк води, бойлер, котел чи колонку",sew:"стояк каналізації або води"})[k]).join(", ")} на цьому поверсі, щоб порахувати труби (без довжини: ${t.noPipe} точ.)</div>`:""}</div>` }
const wfDefs=s=>`<defs>${["el","water"].map(k=>`<pattern id="plWF${k}${s}" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 12L6 4L18 20L24 12" class="pl-wfz pl-wf-${k}"/></pattern>`).join("")}</defs>`;
function planSVG(fl){ const it=fl.rooms.map(r=>({r,p:place(r)})); let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;
  it.forEach(({p})=>{ x1=Math.min(x1,p.bb.x1); y1=Math.min(y1,p.bb.y1); x2=Math.max(x2,p.bb.x2); y2=Math.max(y2,p.bb.y2) });
  const span=Math.max(x2-x1,y2-y1,300), pad=span*.09+50, fs=Math.max(span/24,16), ww=Math.max(span/120,5), W=x2-x1+2*pad, H=y2-y1+2*pad;
  let s=`<svg id="plPlan"${sel||nzMode?` class="pl-drag${nzMode?" pl-nzon":""}"`:""} style="aspect-ratio:${Math.round(W)}/${Math.round(H)}" viewBox="${x1-pad} ${y1-pad} ${W} ${H}" role="img" aria-label="План поверху">`+wfDefs("p");
  it.forEach(({r,p})=>{ const on=sel===r.id; s+=`<g class="pl-rm" data-id="${esc(r.id)}">`;
    const [cx,cy]=p.ph?[(p.bb.x1+p.bb.x2)/2,(p.bb.y1+p.bb.y2)/2]:labelPt(p.Q,p.bb);
    if(p.ph) s+=`<rect x="${p.bb.x1}" y="${p.bb.y1}" width="200" height="200" class="pl-ph${on?" pl-fs":""}" stroke-width="${ww*.5}"/><text x="${cx}" y="${cy-fs*.1}" font-size="${fs*.6}" text-anchor="middle" class="pl-tx">${esc(r.name||"?")}</text><text x="${cx}" y="${cy+fs*.75}" font-size="${fs*.5}" text-anchor="middle" class="pl-tm">не заміряно</text>`;
    else{ const pts=p.Q.map(q=>q.join(",")).join(" ");
      p.segs.forEach(([a,b],i)=>{ const t=wallTh(r,i); if(!t) return; const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, ox=(b[1]-a[1])/L*t, oy=-(b[0]-a[0])/L*t;
        s+=`<polygon points="${a[0]},${a[1]} ${b[0]},${b[1]} ${b[0]+ox},${b[1]+oy} ${a[0]+ox},${a[1]+oy}" class="pl-wt"/>` });
      s+=`<polygon points="${pts}" class="${on?"pl-fs":"pl-fl"}"/>${r.wf&&lay.h&&(!exp||(r.wf==="el")===(exp==="e"))?`<polygon points="${pts}" fill="url(#plWF${r.wf}p)" class="pl-wfa"/>`:""}<polygon points="${pts}" class="pl-w" stroke-width="${ww}"/>`+opsSVG(r,p.segs,ww,1);
      // назва кімнати — туди, де немає значків стелі (нижче, вище, вбік); у тісній кімнаті — дрібніше
      const lc=[cx,cy], ic=(r.pts||[]).filter(q=>q.wall<0&&PT[q.t]&&(exp?expShow(q):lay[ptLay(q.t)])).flatMap(q=>ceilXY(r,q,p.segs,lc)), ir=fs*.6;
      let L=null; for(const k of [1,.75,.6]){ const f=fs*k, hw=Math.max(2.2,String(r.name||"").length*.34)*f;
        const free=(x,y)=>!ic.some(([a,b])=>Math.abs(a-x)<hw+ir&&b>y-f*.9-ir&&b<y+f*1.2+ir), fits=(x,y)=>[[x-hw,y-f*.9],[x+hw,y-f*.9],[x-hw,y+f*1.2],[x+hw,y+f*1.2]].every(([u,v])=>inside(p.Q,u,v));
        const c=[[cx,cy],[cx,cy+f*2.2],[cx,cy-f*2.4],[cx+hw+ir*2,cy],[cx-hw-ir*2,cy],[cx+hw*2,cy],[cx-hw*2,cy]].find(([x,y])=>free(x,y)&&fits(x,y)); if(c){ L=[c[0],c[1],f]; break } }
      if(!L){ const f=fs*.6, hw=Math.max(2.2,String(r.name||"").length*.34)*f, c=[[cx,cy+ir+f*1.1],[cx,cy-ir-f*1.4]].find(([x,y])=>!ic.some(([a,b])=>Math.abs(a-x)<hw+ir&&b>y-f*.9-ir&&b<y+f*1.2+ir)); L=c?[c[0],c[1],f]:null }
      const [lx,ly,lf]=L||[cx,cy,fs*.6];
      s+=`<text x="${lx}" y="${ly-lf*.05}" font-size="${lf}" text-anchor="middle" class="pl-tx">${esc(r.name||"Без назви")}</text><text x="${lx}" y="${ly+lf*1.05}" font-size="${lf*.8}" text-anchor="middle" class="pl-tm">${f2(p.area)} м²</text>`;
      if(on) s+=wallLabels(p.segs,p.lens,fs,false) }
    s+="</g>" });
  const rad=fs*.6;
  // траси за правилами: кабель — по групах ланцюжком від щитка, вода — трійникова чи колекторна, каналізація — до стояка
  if((lay.r||nzMode)&&(fl.nz?.length||nzMode)) s+=`<g id="plNZ" class="pl-nz">${fl.nz?.length?nzRects(new Set(fl.nz)):""}</g>`;
  if(lay.r){ const F=flItems(fl), E=elDesign(fl,F), Wd=wtDesign(fl,F), sw=ww*.35, da=`stroke-dasharray="${ww*1.4} ${ww}"`;
    const poly=(pts,c)=>{ if(pts.length<2) return ""; let d=`M${pts[0][0]} ${pts[0][1]}`; for(let i=1;i<pts.length;i++) d+=`L${pts[i][0]} ${pts[i-1][1]}L${pts[i][0]} ${pts[i][1]}`; return `<path d="${d}" class="${c}" fill="none" stroke-width="${sw}" ${da}/>` };
    if(lay.e&&exp!=="w"&&E.panel) E.gs.forEach(g=>{ s+=poly(g.path||[E.panel.xy,...(g.ord||[]).map(x=>x.xy)],"pl-rt-e"+(g.k==="L"?"":g.k==="D"?" pl-rt-ed":" pl-rt-es")) });
    if(lay.e&&exp!=="w"){ const go=q=>{ const pq=place(q); return pq.ph?null:{segs:pq.segs,c:labelPt(pq.Q,pq.bb)} }; fl.rooms.forEach(q=>{ if((q.pts||[]).some(p=>p.t==="sw")) s+=circLines(fl,q,go,fs*.6,ww) }) }
    if(lay.w&&exp!=="e"){ (Wd.ch.cold||[]).forEach(l=>{ s+=poly(l,"pl-rt-w") }); (Wd.ch.hot||[]).forEach(l=>{ s+=poly(l,"pl-rt-h") }); (Wd.ch.sew||[]).forEach(l=>{ s+=poly(l,"pl-rt-s") }); (Wd.ch.heat||[]).forEach(l=>{ s+=poly(l,"pl-rt-t") }) }
    if(lay.v&&!exp) vDesign(fl,F).lines.forEach(([c,l])=>{ s+=poly(l,c) }) }
  const led=top=>it.forEach(({r,p})=>{ if(!p.ph&&(r.led||[]).length&&lay.l) s+=`<g data-for="${esc(r.id)}" class="pl-nop">${ledTop(r,p.segs,ww,top)}</g>` });
  led(0); it.forEach(({r,p})=>{ if(p.ph||!(r.pts||[]).length) return; s+=`<g data-for="${esc(r.id)}">${ptsSVG(r,p.segs,labelPt(p.Q,p.bb),fs,ww,1)}</g>` }); led(1);
  return s+"</svg>" }
function roomSVG(r){ let P,closed=false,lens=[]; const g=geo(r);
  if(g){ P=g.P; closed=true; lens=g.lens }
  else if(r.shape==="poly"){ P=polyPts(r); lens=(r.walls||[]).filter(w=>w.len>0).map(w=>w.len) }
  else if(r.shape==="rect"&&(r.L>0||r.W>0)){ const L=r.L||r.W, W=r.W||r.L; P=[[0,0],[L,0],[L,W],[0,W]]; closed=true; lens=[L,W,L,W] }
  if(!P||P.length<2) return `<div class="pl-mini pl-empty">Тут з'явиться схема</div>`;
  const xs=P.map(p=>p[0]), ys=P.map(p=>p[1]), x1=Math.min(...xs), y1=Math.min(...ys), x2=Math.max(...xs), y2=Math.max(...ys);
  const span=Math.max(x2-x1,y2-y1,200), fs=Math.max(span/13,14), ww=Math.max(span/70,4), pad=fs*2.2;
  const segs=(closed?P:P.slice(0,-1)).map((p,i)=>[p,P[(i+1)%P.length]]), pts=P.map(q=>q.join(",")).join(" ");
  let s=`<svg class="pl-mini${openPt?" pl-drag":""}" viewBox="${x1-pad} ${y1-pad} ${x2-x1+2*pad} ${y2-y1+2*pad}" role="img" aria-label="Схема приміщення">`+wfDefs("r");
  if(closed) s+=`<polygon points="${pts}" class="pl-fl"/>${r.wf&&(!exp||(r.wf==="el")===(exp==="e"))?`<polygon points="${pts}" fill="url(#plWF${r.wf}r)" class="pl-wfa"/>`:""}<polygon points="${pts}" class="pl-w" stroke-width="${ww}"/>`;
  else s+=`<polyline points="${pts}" class="pl-w" stroke-width="${ww}"/><line x1="${P[P.length-1][0]}" y1="${P[P.length-1][1]}" x2="0" y2="0" class="pl-ar" stroke-width="${ww*.4}" stroke-dasharray="${ww*2} ${ww*1.5}"/>`;
  if(actW!=null&&segs[actW]){ const [a,b]=segs[actW]; s+=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="pl-acw" stroke-width="${ww*2.2}"/>` }
  s+=opsSVG(r,segs,ww)+wallLabels(segs,lens,fs,true);
  const ao=(r.ops||[]).find(o=>o.id===openEd); if(ao&&segs[ao.wall]&&ao.w>0){ const [a,b]=segs[ao.wall], L=Math.hypot(b[0]-a[0],b[1]-a[1])||1, u=[(b[0]-a[0])/L,(b[1]-a[1])/L], o=Math.min(Math.max(0,offL(ao,L,ao.w)),Math.max(0,L-ao.w));
    s+=`<line x1="${a[0]+u[0]*o}" y1="${a[1]+u[1]*o}" x2="${a[0]+u[0]*(o+ao.w)}" y2="${a[1]+u[1]*(o+ao.w)}" class="pl-aco" stroke-width="${ww*2.6}"/>` }
  segs.forEach(([a,b],i)=>{ s+=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="pl-hit" data-a="actW" data-i="${i}" stroke-width="${fs*1.4}"><title>Стіна ${i+1}</title></line>` });
  if(closed&&(r.led||[]).length) s+=ledTop(r,segs,ww,0);
  if(closed&&lay.e&&(r.pts||[]).some(p=>p.t==="sw")){ const fl=flOf(r), c0=labelPt(P,{x1,y1,x2,y2}); if(fl) s+=circLines(fl,r,q=>q===r?{segs,c:c0}:null,fs*.42,ww) }
  if(closed&&(r.pts||[]).length) s+=ptsSVG(r,segs,labelPt(P,{x1,y1,x2,y2}),fs,ww)+ptDimTop(r,segs,labelPt(P,{x1,y1,x2,y2}),fs,ww);
  if(closed&&(r.led||[]).length) s+=`<g class="pl-nop">${ledTop(r,segs,ww,1)}</g>`;
  if(g&&r.shape==="poly"&&g.gap>3){ const e=polyPts(r).pop(); s+=`<circle cx="${e[0]}" cy="${e[1]}" r="${ww*1.6}" class="pl-bad"/>` }
  return s+"</svg>" }

// розгортка стіни: вигляд зсередини кімнати — проєми й точки на своїй висоті, з розмірами для того, що зараз редагується
function elevSVG(r,i){ const s=roomStat(r), L=s?.g.lens[i]; if(!L) return ""; const H=r.H||270, fs=Math.max(L,H)/12, pad=fs*1.4, Y=h=>H-h, short=L<fs*13;
  let g=`<svg class="pl-elev${openPt?" pl-drag":""}" viewBox="${-pad} ${-pad*1.3} ${L+2*pad} ${H+pad*2.7}" role="img" aria-label="Розгортка стіни ${i+1}"><rect x="0" y="0" width="${L}" height="${H}" class="pl-ew"/>`;
  g+=finElev(r,i,L,H,Y,fs);
  const fl0=lay.e&&exp!=="w"?flOf(r):null, CC=fl0?circuits(fl0):null;
  (r.ops||[]).filter(o=>o.wall===i&&o.w>0&&o.h>0).forEach(o=>{ const b=o.type==="win"?(o.sill??85):0, x=Math.min(Math.max(0,offL(o,L,o.w)),Math.max(0,L-o.w));
    g+=`<rect x="${x}" y="${Y(b+o.h)}" width="${o.w}" height="${o.h}" class="pl-eo pl-eo-${o.type}${openEd===o.id?" on":""}"/>`;
    if(o.type==="door"){ const hx=o.hg==="r"?x+o.w:x, fx=o.hg==="r"?x:x+o.w; g+=`<path d="M${fx} ${Y(o.h)}L${hx} ${Y(o.h/2)}L${fx} ${Y(0)}" class="pl-dsw" fill="none"${o.sw==="out"?` stroke-dasharray="6 5"`:""}/>` } });
  g+=nzElev(r,i,L,H,fs)+trunkElev(r,i,L,H,Y,fs);
  let tags=""; const tag=(x,y,key,below)=>{ const n=expNum.get(key); if(!exp||n==null) return; const rr=fs*.36, cx=x+rr*1.15, cy=below?y-rr*1.2:y-rr*1.45;
    tags+=`<circle cx="${cx}" cy="${cy}" r="${rr}" fill="#16181d" stroke="#fff" stroke-width="${rr*.15}"/><text x="${cx}" y="${cy+rr*.4}" font-size="${rr*(String(n).length>1?1:1.15)}" fill="#fff" font-weight="700" text-anchor="middle">${n}</text>` };
  (r.pts||[]).filter(p=>p.wall===i).forEach(p=>{ const d=PT[p.t]; if(!d) return; if(exp&&!expShow(p)) return; const on=openPt===p.id, rad=fs*.4, dot=(st,xx,h,rr)=>{ const dd=PT[st]; return `<g class="pl-pt pl-pt-${dd.g}${on?" pl-pton":""}"><circle cx="${xx}" cy="${Y(h)}" r="${rr}"/><text x="${xx}" y="${Y(h)+rr*.38}" font-size="${rr*1.1}" text-anchor="middle">${dd.s}</text></g>` };
    const dv=ptDef(p);
    if(dv.sz){ const W=fxW(p), x=Math.min(Math.max(0,p.off==null?(L-W)/2:offL(p,L,W)),Math.max(0,L-W));
      g+=`<g class="pl-fx${on?" pl-on":""}"${exp?"":` data-pt="${esc(p.id)}" data-rid="${esc(r.id)}"`}>${(FXF[fxKey(FXF,p,dv)]||((x,W,Y)=>sR(x,Y(60),W,60,3)))(x,W,Y,p)}</g>`;
      fxOuts(p,L,s.g.lens).forEach(o=>{ if(o.w!=null&&o.w!==i) return; if(exp&&expG(o.st)!==exp) return; g+=dot(o.st,o.ox,o.h,rad*.6); tag(o.ox,Y(o.h),p.id+":"+o.j) });
      { const hs=(dv.fx||[]).map(f=>f[1]); tag(x+W*.06,Y(hs.length?hs.reduce((a,b)=>a+b,0)/hs.length+12:45),p.id) } return }
    const x=Math.min(Math.max(0,p.off==null?L/2:offL(p,L,0)),L), h=p.h??d.h??0;
    if(d.rk){ const sw=p.t==="rsew"; g+=sR(x-(sw?9:6),0,sw?18:12,H,2,sw?"pl-pipes":p.t==="rhot"?"pl-pipeh":p.t==="rheat"?"pl-pipet":"pl-pipe"); tag(x+6,Y(H*.55),p.id); return }
    const ic=icoFront(p.t,fs*.75,p.n);
    if(CC&&LT.includes(p.t)){ const e=CC.by.get(p.id); if(e?.c) g+=`<circle cx="${x}" cy="${Y(h)}" r="${fs*.52}" fill="none" stroke="${e.c}" stroke-width="${fs*.12}"/>` }
    g+=`<g${exp?"":` data-pt="${esc(p.id)}" data-rid="${esc(r.id)}" class="pl-ptd"`}>${exp?"":`<circle cx="${x}" cy="${Y(h)}" r="${fs*.7}" fill="transparent"/>`}${ic?`<g class="pl-ico${on?" pl-on":""}" transform="translate(${x} ${Y(h)})">${ic}</g>`:dot(p.t,x,h,rad)}</g>`; tag(x,Y(h),p.id);
    if(CC&&p.t==="sw"){ const K=swK(p), d=fs*.36; for(let j=0;j<K;j++){ const e=CC.C.get(p.id+":"+j); if(e) g+=`<circle cx="${x-(K-1)*d/2+j*d}" cy="${Y(h)-fs*.72}" r="${fs*.15}" fill="${e.c}" stroke="#fff" stroke-width="${fs*.04}"/>` } } });
  // змішувач приладу з сусідньої стіни (ванна, душ) — на цій розгортці
  (r.pts||[]).filter(p=>p.wall>=0&&p.wall!==i&&ptDef(p)?.mo&&s.g.lens[p.wall]).forEach(p=>{ const os=fxOuts(p,s.g.lens[p.wall],s.g.lens).filter(o=>o.w===i&&(!exp||expG(o.st)===exp)); if(!os.length) return; const on=openPt===p.id, rad=fs*.4;
    const mx=os.reduce((a,o)=>a+o.ox,0)/os.length; g+=`<g class="pl-fx${on?" pl-on":""}">${mixF(mx,Y(os[0].h+14))}</g>`;
    os.forEach(o=>{ const dd=PT[o.st]; g+=`<g class="pl-pt pl-pt-${dd.g}${on?" pl-pton":""}"><circle cx="${o.ox}" cy="${Y(o.h)}" r="${rad*.6}"/><text x="${o.ox}" y="${Y(o.h)+rad*.6*.38}" font-size="${rad*.66}" text-anchor="middle">${dd.s}</text></g>`; tag(o.ox,Y(o.h),p.id+":"+o.j) }) });
  g+=ledElev(r,i,L,H,Y,fs)+tags;
  // розмір по горизонталі — від того кута, від якого міряли (c — від лівого кута до точки відліку, v — що показати)
  const dim=(x,h,fr,v)=>{ const c0=fr?L:0; return `<line x1="${c0}" y1="${H+fs*.55}" x2="${x}" y2="${H+fs*.55}" class="pl-dim"/><line x1="${x}" y1="${H}" x2="${x}" y2="${H+fs*.8}" class="pl-dim"/><text x="${fr?Math.min((L+x)/2,L-fs*.9):Math.max(x/2,fs*.9)}" y="${H+fs*1.35}" font-size="${fs*.6}" text-anchor="middle" class="pl-tw">${fin(v)}</text>` }
  const dimH=(x,h)=>h!=null&&h>0?`<line x1="${x}" y1="${H}" x2="${x}" y2="${Y(h)}" class="pl-dim"/><text x="${x+fs*.35}" y="${Y(h/2)+fs*.2}" font-size="${fs*.6}" class="pl-tw">${fin(h)}</text>`:"";
  const ap=(r.pts||[]).find(p=>p.id===openPt&&p.wall===i), ao=(r.ops||[]).find(o=>o.id===openEd&&o.wall===i), al=(r.led||[]).find(l=>l.id===openLed&&l.k==="wall"&&l.wall===i&&l.len>0);
  if(ap&&ptDef(ap)?.sz){ const W=fxW(ap), x=Math.min(Math.max(0,ap.off==null?(L-W)/2:offL(ap,L,W)),Math.max(0,L-W)); if(x>1) g+=dim(x,0,false,x); if(L-x-W>1) g+=dim(x+W,0,true,L-x-W) }
  else if(ap){ const x=Math.min(Math.max(0,ap.off==null?L/2:offL(ap,L,0)),L), hh=ptDef(ap)?.fx||PT[ap.t]?.rk?null:(ap.h??PT[ap.t]?.h); if(x>1) g+=dim(x,0,false,x); if(L-x>1) g+=dim(x,0,true,L-x); g+=dimH(x,hh);
    if(hh!=null&&H-hh>fs*.8) g+=`<line x1="${x}" y1="0" x2="${x}" y2="${Y(hh)-fs*.45}" class="pl-dim"/><text x="${x+fs*.35}" y="${Y((H+hh)/2)+fs*.2}" font-size="${fs*.6}" class="pl-tw">↑${fin(H-hh)}</text>` }
  else if(al){ const w=al.o==="v"?0:al.len, x=al.o==="v"?Math.min(Math.max(0,al.off==null?L/2:offL(al,L,0)),L):clampX(al.off==null?(L-w)/2:offL(al,L,w),L,w), e=al.fr?x+w:x; g+=dim(e,0,al.fr,al.fr?L-e:e)+dimH(e,al.h??(al.o==="v"?0:H/2)) }
  else if(ao&&ao.w>0){ const x=Math.min(Math.max(0,offL(ao,L,ao.w)),Math.max(0,L-ao.w)), e=ao.fr?x+ao.w:x; g+=dim(e,0,ao.fr,ao.fr?L-e:e)+dimH(e,ao.type==="win"?(ao.sill??85):null) }
  g+=`<text x="0" y="${-fs*.45}" font-size="${fs*.6}" class="pl-tm">${short?"← лів.":"← лівий кут"}</text><text x="${L}" y="${-fs*.45}" font-size="${fs*.6}" text-anchor="end" class="pl-tm">${short?"прав. →":"правий кут →"}</text>`;
  return g+"</svg>" }
// схема зверху екрана: план кімнати (+ розгортка активної стіни), закріплюється кнопкою
function sketchHTML(r){ const s=roomStat(r), L=actW!=null?(s?.g.lens[actW]??(r.shape==="poly"?r.walls?.[actW]?.len:null)):null, el=actW!=null&&s&&s.g.lens[actW]?elevSVG(r,actW):"";
  return `<div class="pl-skg${el?" two":""}"><div class="pl-box">${roomSVG(r)}</div>${el?`<div class="pl-box">${el}</div>`:""}</div>
  <div class="pl-skbar">${actW!=null?`<b>Стіна ${actW+1}</b>${L?` · ${fm(L)} м`:""}${el?` · висота ${fm(r.H||270)} м`:""}<button class="pl-b pl-gh pl-sm" data-a="actW" data-i="-1" aria-label="Зняти вибір стіни">✕</button>`:`<span class="pl-mut">Торкніться стіни на схемі, щоб перейти до неї</span>`}
  <button class="pl-b pl-sm${pin?" pl-pin":""}" data-a="pin" style="margin-left:auto">${pin?"📌 Закріплено":"📌 Закріпити"}</button></div>` }
function renderSketch(){ const r=RM(), e=$p("#plSketch"); if(!r||!e) return; e.className="pl-sketch"+(pin?" pin":""); e.innerHTML=sketchHTML(r);
  root.querySelectorAll(".pl-wall[data-w]").forEach(x=>x.classList.toggle("pl-wact",+x.dataset.w===actW));
  requestAnimationFrame(()=>{ if(root&&e.isConnected) root.style.setProperty("--plSk",(pin?e.offsetHeight:0)+"px") }) }

/* ---------- стан ---------- */
let grpAll=0, ioK=null, nzMode=0, nzBr=3, dockTo=null, dockAl="s", nudge=10, expMenu=false, expBusy=false, lastFr=0, lay={e:1,w:1,r:0,h:1,m:1,l:1,v:1}, openPt=null, openLed=null, ledPick=0, pickW=null, actW=null, pin=(()=>{ try{ return localStorage.getItem("pl.pin")!=="0" }catch(_){ return true } })();
let P=null, ctx=null, root=null, view="plan", fid=null, rid=null, sel=null, openEd=null, addFl=false, tmr=null, dirty=false, roomBk=null, undoFn=null, undoT=null;
const PH={};
const FL=()=>P&&(P.floors.find(f=>f.id===fid)||P.floors[0]);
const RM=()=>{ const f=FL(); return f?f.rooms.find(r=>r.id===rid):null };
const $p=s=>root&&root.querySelector(s);

/* ---------- вигляди ---------- */
const badge=r=>!geo(r)?`<span class="pl-badge pl-b-no">Без замірів</span>`:r.status==="ok"?`<span class="pl-badge pl-b-ok">Заміряно</span>`:`<span class="pl-badge pl-b-dr">Чернетка</span>`;
function totalsHTML(t,title){
  return `<div class="pl-card"><div class="pl-sec">${title}</div><dl class="pl-kv">
  <dt>Підлога / стеля</dt><dd class="pl-big">${f2(t.floor)} м²</dd><dt>Стіни чисто</dt><dd>${f2(t.net)} м²</dd><dt>Стіни брутто</dt><dd>${f2(t.gross)} м²</dd>
  <dt>Периметр (плінтус)</dt><dd>${f2(t.perim)} м</dd><dt>Вікна / двері / арки</dt><dd>${t.win} / ${t.door} / ${t.arch}</dd><dt>Укоси</dt><dd>${f2(t.rev)} м${t.revA?` · ${f2(t.revA)} м²`:""}</dd><dt>Підвіконня</dt><dd>${f2(t.sill)} м</dd></dl>
  ${t.none.length?`<div class="pl-msg pl-wr">Не заміряно: ${t.none.map(esc).join(", ")}</div>`:""}${t.draft?`<div class="pl-msg pl-wr">Чернеток: ${t.draft}. Позначте «Заміряно», коли перевірите.</div>`:""}</div>` }
function vPlan(){ const fl=FL(); const r=sel?fl.rooms.find(x=>x.id===sel):null, st=r?roomStat(r):null;
  return `<div class="pl-floors">${P.floors.map(f=>`<button class="pl-chip${f.id===fl.id?" on":""}" data-a="floor" data-id="${esc(f.id)}">${esc(f.name)}</button>`).join("")}<button class="pl-chip" data-a="addFl">＋ поверх</button></div>
  ${addFl?`<div class="pl-card pl-row" style="margin-top:10px"><span class="pl-mut">Новий поверх:</span><button class="pl-b" data-a="addFloor">Порожній</button><button class="pl-b" data-a="addFloor" data-copy="1">Копія контуру «${esc(fl.name)}»</button><button class="pl-b pl-gh" data-a="addFl">Скасувати</button></div>`:""}
  <div class="pl-grid"><div class="${sel&&fl.rooms.length>1?"pl-stkc":""}">
   ${fl.rooms.length?`<div class="pl-row pl-lays" style="margin-bottom:8px">${[["e","⚡ Електрика"],["w","🚿 Сантехніка"],["v","🌀 Вентиляція"],["h","🔥 Тепла підлога"],["l","💡 Підсвітка"],["r","〰 Траси"]].map(([k,l])=>`<button class="pl-chip${lay[k]?" on":""}" data-a="lay" data-v="${k}">${l}</button>`).join("")}${ctx.canWrite?`<button class="pl-chip${nzMode?" on":""}" data-a="nzMode">🖍 Заборона трас${fl.nz?.length?" ·":""}</button>`:""}</div>`:""}
   <div class="pl-box">${fl.rooms.length?planSVG(fl):`<div class="pl-empty" style="height:clamp(220px,38vh,380px)"><div><p>На цьому поверсі ще немає приміщень</p><button class="pl-b pl-pri" data-a="addRoom">＋ Приміщення</button>${ctx.canWrite&&P.floors.length===1?` <button class="pl-b" data-a="planIn">📥 План з файлу</button>`:""}</div></div>`}</div>
   ${nzMode?`<div class="pl-card" style="margin-top:8px"><div class="pl-row" style="margin-bottom:8px"><button class="pl-chip${nzMode==="paint"?" on":""}" data-a="nzTool" data-v="paint">🖍 Малювати</button><button class="pl-chip${nzMode==="erase"?" on":""}" data-a="nzTool" data-v="erase">🧽 Стерти</button><span class="pl-mut">Пензель:</span><button class="pl-chip${nzBr===1?" on":""}" data-a="nzBr" data-v="1">20 см</button><button class="pl-chip${nzBr===3?" on":""}" data-a="nzBr" data-v="3">60 см</button></div>
    <div class="pl-row" style="margin-bottom:6px">${fl.nz?.length?`<button class="pl-b pl-dang" data-a="nzClr">Очистити зони</button>`:""}<button class="pl-b pl-pri" data-a="nzMode">Готово</button></div>
    <p class="pl-hint" style="margin:0">Проведіть пальцем (мишею) по плану там, де кабель і труби вести не можна: несуча стіна, готова плитка, балка, шахта. Траси (〰) обійдуть ці місця — через сусіднє приміщення чи іншу стіну, а довжини кабелю й труб у КП перерахуються. На розгортках такі ділянки стін — червоні 🚫.</p></div>`:""}
   ${fl.rooms.length&&!nzMode?`<p class="pl-hint">${sel?"Тягніть вибране приміщення пальцем — стіни прилипають до сусідів. Або нижче: «Пристикувати до» і стрілки. Торкніться порожнього місця, щоб зняти вибір і гортати.":"Торкніться приміщення, щоб вибрати, — потім тягніть його пальцем або стикуйте кнопками нижче."}</p>`:""}
  </div><div class="pl-side">
   ${r?`<div class="pl-card"><div class="pl-row" style="justify-content:space-between"><b style="font-size:17px">${esc(r.name||"Без назви")}</b>${badge(r)}</div>
    <div class="pl-mut" style="margin:6px 0 10px">${st?`${f2(st.floor)} м² · стіни чисто ${f2(st.net)} м²`:"Розміри ще не внесені"}${(()=>{ const nb=neighbours(fl,r); return nb.length?`<br>Межує з: ${nb.map(([n,l])=>`${esc(n)} (${fm(l)} м)`).join(", ")}`:"" })()}</div>
    <div class="pl-row"><button class="pl-b pl-pri" data-a="openRoom" data-id="${esc(r.id)}">Відкрити</button><button class="pl-b" data-a="rotRoom">↻ 90°</button><button class="pl-b pl-dang" data-a="delRoom">Видалити</button></div>${dockHTML(fl,r)}</div>`:""}
   <div class="pl-card"><div class="pl-row" style="justify-content:space-between;margin-bottom:4px"><div class="pl-sec" style="margin:0">Приміщення · ${esc(fl.name)}</div><button class="pl-b pl-pri" data-a="addRoom">＋ Приміщення</button></div>
    ${fl.rooms.map(x=>{ const s=roomStat(x); return `<button class="pl-rrow" data-a="openRoom" data-id="${esc(x.id)}"><span>${esc(x.name||"Без назви")}</span><span class="pl-mut">${s?f2(s.floor)+" м²":"—"}</span>${badge(x)}</button>` }).join("")||`<p class="pl-mut">Порожньо</p>`}</div>
   ${totalsHTML(sumRooms(fl.rooms),"Разом · "+esc(fl.name))}
   ${ptSumHTML([...ptCalc(fl).values()],"Електрика і сантехніка · "+esc(fl.name))}
   ${fl.rooms.length?`<div class="pl-row"><button class="pl-b pl-pri" data-a="goPanel">⚡ Щиток: ${elDesign(fl).gs.length} груп</button></div>${chkHTML(ruleWarn(fl),"Перевірка · "+esc(fl.name),true)}
   <div class="pl-card"><div class="pl-sec">⚙️ Розведення води</div><div class="pl-row">${[["tee","Трійникова"],["col","Колекторна"]].map(([k,l])=>`<button class="pl-chip${(P.wt==="col"?"col":"tee")===k?" on":""}" data-a="wtSch" data-v="${k}">${l}</button>`).join("")}</div>
    <p class="pl-hint">${P.wt==="col"?"Кожна точка — окремою трубою від колектора біля стояка: довше труби, але кожну точку можна перекрити окремо.":"Магістраль від стояка йде від точки до точки, до кожної — відвід: коротше й дешевше."} Каналізація: Ø50 з ухилом 3 см на 1 м, унітаз — Ø110 прямо до стояка, 2 см на 1 м. Гаряча ліворуч, холодна праворуч, між виводами 15 см.</p></div>${ventHTML(fl)}`:""}
   ${P.floors.length>1?totalsHTML(sumRooms(P.floors.flatMap(f=>f.rooms)),"Разом · весь об'єкт"):""}
   ${expMenu?`<div class="pl-card" id="plExp"><div class="pl-sec">План робіт для майстра (PDF)</div><div class="pl-row"><button class="pl-b pl-pri" data-a="exp" data-v="e">⚡ Електрику</button><button class="pl-b pl-pri" data-a="exp" data-v="w">🚿 Сантехніку</button></div><p class="pl-hint">План поверху з трасами, схема кожного приміщення, розгортки стін з номерами точок і таблиця: що, на якій стіні, скільки від кута, на якій висоті. Без цін.</p></div>`:""}
   <div class="pl-row"><button class="pl-b" data-a="expMenu">📤 Для майстра</button><button class="pl-b" data-a="copySum">Копіювати підсумок</button><button class="pl-b" data-a="planOut">💾 План у файл</button>${ctx.canWrite?`<button class="pl-b" data-a="planIn">📥 План з файлу</button>`:""}${P.floors.length>1?`<button class="pl-b pl-dang" data-a="delFloor">Видалити поверх</button>`:""}</div>
  </div></div>` }
function fld(label,f,val){ return `<div><label class="pl-lb" for="pl-f-${f}">${label}</label><div class="pl-inp"><input id="pl-f-${f}" inputmode="decimal" autocomplete="off" data-f="${f}" value="${fin(val)}" placeholder="см"><span class="pl-eq" id="pl-eq-${f}">${eqTxt(val)}</span></div></div>` }
const frSw=(o,a,c)=>`<div class="pl-row" style="margin-bottom:10px"><span class="pl-mut">Відлік:</span><button class="pl-chip${o.fr?"":" on"}" data-a="${a}" data-v="0">від лівого кута</button><button class="pl-chip${o.fr?" on":""}" data-a="${a}" data-v="1">від правого кута</button>${c?`<button class="pl-chip${o.c?" on":""}" data-a="${c}">⇔ по центру стіни</button>`:""}</div>`;
// «по центру стіни»: c:1 — відступ сам перераховується, коли міняється ширина предмета чи довжина стіни; ручний відступ знімає позначку
const ctrOff=(L,W)=>Math.max(0,Math.round((L-W)/2));
function recenter(r){ const s=roomStat(r); if(!s) return; const lens=s.g.lens;
  (r.ops||[]).forEach(o=>{ if(o.c&&lens[o.wall]) o.off=ctrOff(lens[o.wall],o.w||0) });
  (r.pts||[]).forEach(p=>{ if(p.c&&p.wall>=0&&lens[p.wall]) p.off=ctrOff(lens[p.wall],fxW(p)) });
  (r.led||[]).forEach(l=>{ if(l.c&&l.k==="wall"&&lens[l.wall]) l.off=ctrOff(lens[l.wall],l.o==="v"?0:(l.len||0)) });
  (r.fin?.z||[]).forEach(z=>{ const i=(z.walls||[])[0]; if(z.c&&lens[i]&&z.w>0) z.off=ctrOff(lens[i],z.w) }) }
function syncOff(id,eq,v){ const i=$p(id); if(i&&document.activeElement!==i){ i.value=fin(v); const q=$p(eq); if(q) q.textContent=eqTxt(v) } }
function ofld(label,f,val){ return `<div><label class="pl-lb" for="pl-o-${f}">${label}</label><div class="pl-inp"><input id="pl-o-${f}" inputmode="decimal" autocomplete="off" data-of="${f}" value="${fin(val)}" placeholder="см"><span class="pl-eq" id="pl-eqo-${f}">${eqTxt(val)}</span></div></div>` }
const opDim=o=>`${o.w>0?fin(o.w):"?"}×${o.h>0?fin(o.h):"?"}${o.dep>0?", укіс "+fin(o.dep):""}`;
const cornerTxt=w=>w.turn==="L"?"зовнішній кут":"внутрішній кут";
function vRoom(){ const fl=FL(), r=RM(); if(!r) return ""; const sh=r.shape;
  return `<input class="pl-ttl" data-f="name" value="${esc(r.name)}" placeholder="Назва приміщення" aria-label="Назва приміщення" autocomplete="off">
  <div class="pl-row" style="margin-top:8px">${NAMES.map(n=>`<button class="pl-chip" data-a="nm" data-v="${n}">${n}</button>`).join("")}</div>
  <div id="plSketch" class="pl-sketch${pin?" pin":""}">${sketchHTML(r)}</div>
  <div class="pl-redit"><div class="pl-a"><div class="pl-card">
   <div class="pl-sec">Форма</div>
   <div class="pl-row" style="margin-bottom:12px">${[["rect","Прямокутна"],["poly","Складна"],["none","Без замірів"]].map(([k,t])=>`<button class="pl-chip${sh===k?" on":""}" data-a="shape" data-v="${k}">${t}</button>`).join("")}</div>
   ${sh==="rect"?`<p class="pl-hint" style="margin:0 0 10px">Стіна 1 навпроти входу, стіна 2 праворуч, далі по колу. Вводьте в см (320) або в м (3,2 чи просто 3).</p>
    <div class="pl-g2">${fld("Довжина (стіни 1, 3)","L",r.L)}${fld("Ширина (стіни 2, 4)","W",r.W)}${fld("Висота","H",r.H)}${fld("Діагональ (перевірка)","diag",r.diag)}</div>`:""}
   ${sh==="poly"?`<p class="pl-hint" style="margin:0 0 10px">Від кута біля входу йдіть уздовж стін за годинниковою стрілкою, стіна ліворуч від вас. Біля кожної стіни вкажіть кут у її кінці: <b>внутрішній</b> (звичайний, ви в нього впираєтесь) або <b>зовнішній</b> (виступає в кімнату, ви його обходите).</p>
    ${(r.walls||[]).map((w,i)=>`<div class="pl-wrow"><span class="pl-wn2">${i+1}</span><input inputmode="decimal" autocomplete="off" data-wl="${i}" value="${fin(w.len)}" placeholder="см" aria-label="Стіна ${i+1}"><button class="pl-chip${w.turn==="L"?" on":""}" data-a="turn" data-i="${i}" aria-label="Кут у кінці стіни ${i+1}">${cornerTxt(w)}</button><span class="pl-eq" id="pl-eqw-${i}">${eqTxt(w.len)}</span></div>`).join("")}
    <div class="pl-row"><button class="pl-b" data-a="addWall">＋ стіна</button>${(r.walls||[]).length>3?`<button class="pl-b" data-a="delWall">− остання</button>`:""}</div>
    <div style="margin-top:12px">${fld("Висота","H",r.H)}</div>`:""}
   ${sh==="none"?`<p class="pl-mut" style="margin:0">Приміщення буде на плані як позначка «не заміряно». Розміри внесете пізніше.</p>`:""}
   <div class="pl-sec" style="margin-top:14px">Статус</div>
   <div class="pl-row">${[["draft","Чернетка"],["ok","Заміряно"]].map(([k,t])=>`<button class="pl-chip${(r.status||"draft")===k?" on":""}" data-a="status" data-v="${k}">${t}</button>`).join("")}</div>
  </div></div>
  <div class="pl-live" id="plLive">${liveHTML(r)}</div>
  <div class="pl-bb"><div class="pl-card" id="plWalls">${wallsHTML(r)}</div>
   <div class="pl-card" id="plFin">${finHTML(r)}</div>
   <div class="pl-card" id="plWF">${wfHTML(r)}</div>
   <div class="pl-card" id="plLED">${ledHTML(r)}</div>
   <div class="pl-card"><label class="pl-lb" for="pl-f-note">Примітки</label><textarea id="pl-f-note" data-f="note" placeholder="Стан стін, що демонтувати, побажання клієнта">${esc(r.note)}</textarea></div>
   <div class="pl-row"><button class="pl-b pl-pri" data-a="nextRoom">Далі: нове приміщення</button><button class="pl-b pl-dang" data-a="delRoom">Видалити приміщення</button></div>
  </div></div>` }
function wfHTML(r){ const a=wfArea(r), s=roomStat(r);
  return `<div class="pl-sec">Тепла підлога</div><div class="pl-row">${[["","Немає"],["el","Електрична"],["water","Водяна"]].map(([k,l])=>`<button class="pl-chip${(r.wf||"")===k?" on":""}" data-a="wf" data-v="${k}">${l}</button>`).join("")}</div>
  ${r.wf?(s?`<p class="pl-mut" style="margin:8px 0 0">Обігрів ≈ <b>${f2(a.S)} м²</b>: підлога ${f2(s.floor)} м²${a.ex?` мінус ${f2(a.ex)} м² під ванною, піддоном, тумбами, шафами й приладами`:""}.${r.wf==="el"?" Терморегулятор і закладна гофра — у КП разом з підлогою.":" У КП: колектор; укладання водяної підлоги додайте в КП вручну — його немає в прайсі."}</p>`:`<p class="pl-mut" style="margin:8px 0 0">Внесіть розміри, щоб порахувати площу.</p>`)
   +`<p class="pl-hint">Шафи й тумби додавайте на стіні: «⚡ точка» → «🪑 Меблі». Під ними й під ванною підлога не гріє.</p>`:""}` }
// LED-підсвітка: список ділянок, редактор вибраної, підсумок
const ledChip=(r,l)=>`<button class="pl-b pl-opc" data-a="editLed" data-id="${esc(l.id)}"><i class="pl-ledi${l.k==="skirt"?" sk":""}"></i>${esc(ledName(r,l))} <span class="pl-num">${f2(ledLen(r,l)/100)} м</span></button>`;
function ledSum(r){ const t=ledTot(r), box=(r.led||[]).some(l=>l.k==="ceil"&&l.v==="box"&&ledLen(r,l)>0);
  if(!(r.led||[]).length) return `<p class="pl-hint" style="margin-top:0">Стрічка в кут стелі чи в ГКЛ-короб, у плінтус, навколо ванни чи тумби, у ніші — довжина рахується сама й іде в КП.</p>`;
  const ps=(r.led||[]).map(l=>ledLen(r,l)>0?ledPow(r,l):null).filter(Boolean), nb=ps.reduce((a,P)=>a+(P.N||0),0), W=ps.reduce((a,P)=>a+P.W,0), n2=ps.filter(P=>P.vt==="220").length;
  return `<p class="pl-mut" style="margin:10px 0 0">Разом ≈ <b>${f2(t/100)} м</b> стрічки, ≈ ${W} Вт · блоків живлення ${nb}${n2?` · на 220 В: ${n2}`:""}. У КП: «${LED_JOB}», «${LED_PWR}»${box?` і «Короб по периметру стелі»`:""}.</p>
  <p class="pl-hint">У кожної ділянки — напруга, точка підключення (○ на кресленні) і де стоїть блок живлення («БЖ»). Кабель 220 В іде від групи світла до блока. Вимикач — «⚡ точка» → Вимикач.</p>` }
function lfld(label,f,val,ph){ return `<div><label class="pl-lb" for="pl-l-${f}">${label}</label><div class="pl-inp"><input id="pl-l-${f}" inputmode="decimal" autocomplete="off" data-lf="${f}" value="${fin(val)}" placeholder="${ph||"см"}"><span class="pl-eq" id="pl-eql-${f}">${eqTxt(val)}</span></div></div>` }
function ledEditor(r,l){ const s=roomStat(r), n=s?s.g.lens.length:0, ch=(a,v,on,t)=>`<button class="pl-chip${on?" on":""}" data-a="${a}" data-v="${v}">${t}</button>`, row=x=>`<div class="pl-row" style="margin-bottom:10px">${x}</div>`;
  const wMulti=()=>row(ch("ledW",-1,!l.w,"Усі стіни")+Array.from({length:n},(_,i)=>ch("ledW",i,!l.w||l.w.includes(i),"Стіна "+(i+1))).join(""));
  const ovr=`<div style="max-width:380px">${lfld(`Своя довжина <span id="plLedAuto">(авто ${f2(ledLen(r,l,1)/100)} м)</span>`,"L",l.L,"авто")}</div>`;
  let b="";
  if(l.k==="ceil") b=wMulti()+row(ch("ledV","prof",l.v!=="box","У профілі, в куті стелі")+ch("ledV","box",l.v==="box","У ГКЛ-коробі"))
    +`<p class="pl-hint" style="margin:0 0 8px">${l.v==="box"?"У КП піде короб по периметру стелі і стрічка.":"Алюмінієвий профіль у кут між стелею і стіною."} Якщо стрічка обходить колону чи нішу — впишіть свою довжину.</p>`+ovr;
  else if(l.k==="skirt") b=wMulti()+`<p class="pl-hint" style="margin:0 0 8px">Двері, арки, ванну, піддон і меблі на підлозі віднято автоматично.</p>`+ovr;
  else if(l.k==="fx"){ const fxs=(r.pts||[]).filter(p=>p.wall>=0&&ptDef(p)?.sz), p=ledFxPt(r,l), L=p?s?.g.lens[p.wall]:0, sd=p&&L?ledSides(l,p,L):[0,0,0];
    b=row(fxs.map(q=>ch("ledFx",q.id,q.id===l.p,esc(ptDef(q).n)+" · ст. "+(q.wall+1))).join("")||`<span class="pl-mut">Немає приладів на стінах</span>`)
     +(p?row(`<span class="pl-mut">Сторони:</span>`+[["ліва",0],["передня",1],["права",2]].map(([t,k])=>ch("ledS",k,sd[k],t)).join(""))
     +`<p class="pl-hint" style="margin:0 0 8px">Бокова сторона, що впирається в кут, не світиться — це враховано само. Висота: 5 см — світло під ванною чи тумбою біля підлоги.</p><div class="pl-g2" style="margin-bottom:10px">${lfld("Висота від підлоги","h",l.h)}</div>`+ovr:"") }
  else if(l.k==="wall") b=row(Array.from({length:n},(_,i)=>ch("ledW",i,l.wall===i,"Стіна "+(i+1))).join(""))+row(ch("ledO","h",l.o!=="v","Горизонтально")+ch("ledO","v",l.o==="v","Вертикально"))+frSw(l,"ledFr","ledC")
    +`<div class="pl-g2">${lfld("Довжина","len",l.len)}${lfld((l.fr?"Від правого кута":"Від лівого кута")+(l.o==="v"?"":" до краю"),"off",l.off)}${lfld(l.o==="v"?"Від підлоги до низу":"Висота від підлоги","h",l.h)}<div><label class="pl-lb" for="pl-l-nm">Де саме</label><input id="pl-l-nm" data-lf="nm" value="${esc(l.nm||"")}" placeholder="ніша, дзеркало, полиця" autocomplete="off"></div></div>`;
  else b=`<div class="pl-g2"><div><label class="pl-lb" for="pl-l-nm">Де саме</label><input id="pl-l-nm" data-lf="nm" value="${esc(l.nm||"")}" placeholder="лінія на стелі, шафа, сходи" autocomplete="off"></div>${lfld("Довжина","len",l.len)}</div>`;
  return `<div class="pl-oped"><div class="pl-row" style="margin-bottom:8px"><i class="pl-ledi${l.k==="skirt"?" sk":""}"></i><b>${LED_K[l.k]}</b></div>${b}${ledPwEd(r,l,n,ch,row)}
  <div class="pl-row" style="margin-top:10px"><button class="pl-b pl-pri" data-a="closeLed">Готово</button><button class="pl-b pl-dang" data-a="delLed">Видалити</button></div></div>` }
function ledPwEd(r,l,n,ch,row){ const vt=ledVt(l), f=ledFeed(r,l), ps=l.ps||"fp";
  let h=`<div class="pl-sec" style="margin:14px 0 6px">Живлення</div>`+row(LED_VT.map(v=>ch("ledVt",v,vt===v,v+" В")).join(""))
   +`<div class="pl-g2" style="margin-bottom:10px"><div><label class="pl-lb" for="pl-l-wm">Потужність стрічки, Вт/м</label><input id="pl-l-wm" inputmode="decimal" autocomplete="off" data-lf="wm" value="${l.wm>0?lvTxt(l.wm):""}" placeholder="${vt==="220"?"10":"14,4"}"></div></div>`;
  if(l.k!=="free"){ h+=`<div class="pl-lb" style="margin-bottom:4px">Точка підключення — звідки провід заходить на стрічку (○)</div>`;
    if(l.k==="ceil"||l.k==="skirt") h+=row(ledWs(l,n).map(i=>ch("ledFw",i,f?.w===i,"Стіна "+(i+1))).join(""))+`<div class="pl-g2" style="margin-bottom:10px">${lfld("Від лівого кута","fo",l.fo??(f?Math.round(f.x):null))}</div>`;
    else h+=row(l.k==="wall"&&l.o==="v"?ch("ledFe",0,!l.fe,"Знизу")+ch("ledFe",1,!!l.fe,"Зверху"):ch("ledFe",0,!l.fe,"Лівий кінець")+ch("ledFe",1,!!l.fe,"Правий кінець")) }
  if(vt!=="220"){ h+=`<div class="pl-lb" style="margin-bottom:4px">Де блок живлення («БЖ»)</div>`+row(ch("ledPs","fp",ps==="fp","Біля точки підключення")+ch("ledPs","wall",ps==="wall","На стіні")+ch("ledPs","panel",ps==="panel","У щитку"));
    if(ps==="wall"){ const at=ledPsuAt(r,l,f); h+=row(Array.from({length:n},(_,i)=>ch("ledPw",i,at?.w===i,"Стіна "+(i+1))).join(""))+`<div class="pl-g2" style="margin-bottom:10px">${lfld("Від лівого кута","po",l.po??(at?Math.round(at.x):null))}${lfld("Висота від підлоги","ph",l.ph??(at?Math.round(at.h):null))}</div>`
      +`<p class="pl-hint" style="margin:0 0 8px">Ніша, шафа, ревізійний люк — щоб до блока був доступ.</p>` } }
  return h+`<p class="pl-mut" id="plLedPw" style="margin:4px 0 10px">${ledPwTxt(r,l)}</p>`+ltSwEd(r,l,1) }
function ledHTML(r){ const ls=r.led||[], fxs=(r.pts||[]).filter(p=>p.wall>=0&&ptDef(p)?.sz);
  return `<div class="pl-sec">💡 LED-підсвітка</div>
  ${ls.length?`<div class="pl-row" style="margin-bottom:8px" id="plLedChips">${ls.map(l=>ledChip(r,l)).join("")}</div>`:""}
  ${ls.map(l=>openLed===l.id?ledEditor(r,l):"").join("")}
  ${ledPick?`<div class="pl-oped"><div class="pl-sec" style="margin:0 0 6px">Навколо якого приладу?</div><div class="pl-row">${fxs.map(p=>`<button class="pl-chip" data-a="addLedFx" data-id="${esc(p.id)}">${esc(ptDef(p).n)} · стіна ${p.wall+1}</button>`).join("")}<button class="pl-b pl-gh" data-a="addLed" data-v="x">Скасувати</button></div></div>`
   :`<div class="pl-row">${[["ceil","＋ По стелі"],["skirt","＋ По плінтусу"],["fx","＋ Навколо приладу"],["wall","＋ На стіні"],["free","＋ Інше"]].map(([k,t])=>`<button class="pl-b" data-a="addLed" data-v="${k}">${t}</button>`).join("")}</div>`}
  <div id="plLedSum">${ledSum(r)}</div>` }
// поки друкують у полі — оновлюємо лише цифри, щоб не збити курсор
function ledRefresh(r){ const c=$p("#plLedChips"); if(c) c.innerHTML=(r.led||[]).map(l=>ledChip(r,l)).join(""); const m=$p("#plLedSum"); if(m) m.innerHTML=ledSum(r);
  const l=(r.led||[]).find(x=>x.id===openLed), a=$p("#plLedAuto"); if(l&&a) a.textContent=`(авто ${f2(ledLen(r,l,1)/100)} м)`; const pw=$p("#plLedPw"); if(l&&pw) pw.innerHTML=ledPwTxt(r,l) }
function liveHTML(r){ const s=roomStat(r); let m="";
  if(r.shape==="rect"&&r.L>0&&r.W>0&&r.diag>0){ const d=r.diag-Math.hypot(r.L,r.W); m+=Math.abs(d)<=1.5?`<div class="pl-msg pl-ok">Діагональ сходиться: кути прямі</div>`:`<div class="pl-msg pl-wr">Діагональ відрізняється на ${Math.abs(d).toFixed(1).replace(".",",")} см: кути не прямі. Якщо протилежні стіни різні, оберіть «Складна».</div>` }
  if(r.shape==="poly"&&s){ if(s.g.gap<=3) m+=`<div class="pl-msg pl-ok">Контур замкнувся</div>`;
    else{ const ws=r.walls||[], Sx=[[],[],[],[]]; let d=0; ws.forEach((w,i)=>{ Sx[d].push(i); d=(d+(w.turn==="L"?3:1))%4 });
      const sm=k=>Sx[k].reduce((a,i)=>a+(ws[i].len||0),0), ls=k=>Sx[k].map(i=>i+1).join(", ")||"—";
      const ln=(n,a,b,x,y)=>{ const df=sm(a)-sm(b); return Math.abs(df)<=3?`<br>${n}: сходяться`:`<br><b>${n}:</b> ${x} ${ls(a)} = ${fm(sm(a))} м, ${y} ${ls(b)} = ${fm(sm(b))} м. Різниця ${fm(Math.abs(df))} м` };
      m+=`<div class="pl-msg pl-wr">Контур не сходиться (червона точка). Сума стін в один бік має дорівнювати сумі в протилежний. Якщо суми рівні, а точка є, перевірте кути.${ln("Горизонтальні",0,2,"→","←")}${ln("Вертикальні",1,3,"↓","↑")}</div>` } }
  if((r.shape==="rect"?[r.L,r.W]:(r.walls||[]).map(w=>w.len)).some(v=>v>0&&v<50)) m+=`<div class="pl-msg pl-wr">Є стіна коротша за 50 см. Перевірте, чи це не помилка</div>`;
  if(r.H>0&&(r.H<200||r.H>600)) m+=`<div class="pl-msg pl-wr">Висота ${fm(r.H)} м виглядає незвично. Перевірте.</div>`;
  if(s&&!(r.H>0)) m+=`<div class="pl-msg pl-wr">Внесіть висоту, щоб порахувати стіни</div>`;
  return `<div class="pl-card"><div class="pl-sec">Розрахунок</div>${m}
  ${s?`<dl class="pl-kv" style="margin-top:12px"><dt>Підлога / стеля</dt><dd class="pl-big">${f2(s.floor)} м²</dd><dt>Периметр</dt><dd>${f2(s.perim)} м</dd><dt>Стіни брутто</dt><dd>${f2(s.gross)} м²</dd>${s.open?`<dt>Проєми</dt><dd>−${f2(s.open)} м²</dd>`:""}<dt>Стіни чисто</dt><dd class="pl-big">${f2(s.net)} м²</dd>${s.rev?`<dt>Укоси</dt><dd>${f2(s.rev)} м${s.revA?` · ${f2(s.revA)} м²`:""}</dd>`:""}${s.sill?`<dt>Підвіконня</dt><dd>${f2(s.sill)} м</dd>`:""}</dl>`:`<p class="pl-mut" style="margin:0">Внесіть розміри — тут з'являться площі.</p>`}</div>${(r.pts||[]).length||(r.led||[]).length?ptSumHTML([ptCalc(FL()).get(r.id)],"Електрика і сантехніка"):""}${s?chkHTML(ruleWarn(FL()).filter(x=>x.r===r),"Перевірка приміщення",false):""}` }
function wallsHTML(r){ const s=roomStat(r), pts=i=>(r.pts||[]).filter(p=>p.wall===i);
  if(!s) return `<div class="pl-sec">Стіни і проєми</div><p class="pl-mut" style="margin:0">Внесіть розміри, і тут з'являться стіни. На них додасте вікна, двері й фото.</p>`;
  return `<div class="pl-sec">Стіни і проєми</div>`+s.g.lens.map((len,i)=>{ const ops=(r.ops||[]).filter(o=>o.wall===i), phs=(r.ph||[]).filter(p=>p.w===i);
   return `<div class="pl-wall${actW===i?" pl-wact":""}" id="pl-wall-${i}" data-w="${i}"><div class="pl-wh" data-a="actW" data-i="${i}"><b>Стіна ${i+1}</b><span>${fm(len)} м${wallTh(r,i)?` · товщ. ${fin(wallTh(r,i))} см`:""}</span><span class="pl-mut" id="pl-wnet-${i}">чисто ${f2(s.wallNet[i])} м²</span></div>
   ${ops.length?`<div class="pl-row" style="margin-bottom:8px">${ops.map(o=>`<button class="pl-b pl-opc" data-a="editOp" data-id="${esc(o.id)}"><i class="pl-sw pl-sw-${o.type}"></i>${TYPES[o.type]}${o.lk?" 🔗":""} <span class="pl-num">${opDim(o)}</span></button>`).join("")}</div>`:""}
   ${ops.map(o=>openEd===o.id?opEditor(o,len):"").join("")}
   ${pts(i).length?`<div class="pl-row" style="margin-bottom:8px">${pts(i).map(ptChip).join("")}</div>`:""}
   ${pts(i).map(p=>openPt===p.id?ptEditor(p,len):"").join("")}${pickW===i?ptPicker(i):""}
   <div class="pl-row"><button class="pl-b" data-a="addOp" data-i="${i}">＋ проєм</button><button class="pl-b" data-a="pickPt" data-i="${i}">⚡ точка</button>${ctx.canWrite?`<label class="pl-b">📷 Фото${phs.length?` (${phs.length})`:""}<input type="file" accept="image/*" capture="environment" data-photo="${i}" hidden></label>`:""}</div>
   ${phs.length?`<div class="pl-thumbs">${phs.map(p=>`<button data-a="viewPh" data-id="${esc(p.id)}" aria-label="Фото стіни ${i+1}"><img data-ph="${esc(p.id)}" alt=""></button>`).join("")}</div>`:""}</div>` }).join("")+ceilHTML(r) }
function ceilHTML(r){ const cp=(r.pts||[]).filter(p=>p.wall<0);
  return `<div class="pl-wall"><div class="pl-wh"><b>Стеля</b><span class="pl-mut">освітлення, вентиляція</span></div>
  ${cp.length?`<div class="pl-row" style="margin-bottom:8px">${cp.map(ptChip).join("")}</div>`:""}${cp.map(p=>openPt===p.id?ptEditor(p,0):"").join("")}
  <div class="pl-row"><button class="pl-b" data-a="addCeil" data-v="lamp">＋ Люстра</button><button class="pl-b" data-a="addCeil" data-v="spot">＋ Точкові</button><button class="pl-b" data-a="addCeil" data-v="motc">＋ Датчик руху</button><button class="pl-b" data-a="addCeil" data-v="vsup">🌀 ＋ Приплив</button><button class="pl-b" data-a="addCeil" data-v="vext">🌀 ＋ Витяжка</button></div></div>` }
const ptDot=t=>`<i class="pl-dot pl-pt-${PT[t].g}">${PT[t].s}</i>`;
function ptChip(p){ const d=ptDef(p); if(!d) return ""; return `<button class="pl-b pl-opc" data-a="editPt" data-id="${esc(p.id)}">${ptDot(p.t)}${d.n}${p.ms?" 🔆":""}${d.vars?" · "+d.vars[d.vk].n.toLowerCase():""}${p.n>1?" ×"+p.n:""}${d.sz?` <span class="pl-num">${fin(fxW(p))}×${fin(fxD(p))}</span>`:d.fx||d.ceil?"":` <span class="pl-num">${p.h!=null?fin(p.h)+" см":""}</span>`}</button>` }
function pfld(label,f,val,cnt){ return `<div><label class="pl-lb" for="pl-p-${f}">${label}</label><div class="pl-inp"><input id="pl-p-${f}" inputmode="${cnt?"numeric":"decimal"}" autocomplete="off" data-pf="${f}" value="${cnt?(val||1):fin(val)}" placeholder="${cnt?"шт":"см"}">${cnt?"":`<span class="pl-eq" id="pl-eqp-${f}">${eqTxt(val)}</span>`}</div></div>` }
const ptErr=(p,len)=>p.wall>=0&&len&&p.off!=null&&p.off+fxW(p)>len+0.5?`<div class="pl-msg pl-wr">${fxW(p)?"Не вміщується":"Далі, ніж довжина стіни"}: стіна ${fm(len)} м</div>`:"";
function ptEditor(p,len){ const d=ptDef(p), kp=[...(d.o?[d.o]:[]),...(d.ow||[]).map(w=>w[0])];
  return `<div class="pl-oped"><div class="pl-row" style="margin-bottom:8px">${ptDot(p.t)}<b>${d.n}</b></div>
  ${d.vars?`<div class="pl-row" style="margin-bottom:10px">${Object.entries(d.vars).map(([k,v])=>`<button class="pl-chip${d.vk===k?" on":""}" data-a="ptVar" data-v="${k}">${v.n}</button>`).join("")}</div>`:""}
  ${d.mo?`<div class="${d.ask&&p.mx==null?"pl-msg pl-wr":""}" style="margin:0 0 10px"><div class="pl-sec" style="margin:0 0 6px;color:inherit">${d.ask&&p.mx==null?"Де буде змішувач? Від цього залежать виводи води й злив":"Змішувач"}</div><div class="pl-row">${MIXO[d.mo].map(([k,l])=>`<button class="pl-chip${mixOpt(p)===k&&(p.mx!=null||!d.ask)?" on":""}" data-a="ptMx" data-v="${k}">${l}</button>`).join("")}</div></div>`:""}
  ${d.fx?`<p class="pl-hint" style="margin:0 0 8px">${d.fx.length?"Виводи (додаються самі): "+(p.wall>=0&&len?fxOuts(p,len,roomStat(RM())?.g.lens):d.fx.map(([st,h])=>({st,h}))).map(o=>PT[o.st].n.toLowerCase()+" "+o.h+" см"+(o.w!=null?` (на стіні ${o.w+1})`:"")).join(", ")+(d.fx.some(f=>f[0]==="hot")&&d.fx.some(f=>f[0]==="cold")?". Гаряча ліворуч, холодна праворуч, між ними 15 см":""):"Без окремих виводів"}${kp.length?". У КП: "+kp.map(n=>"«"+esc(n)+"»").join(", "):""}</p>`:""}
  ${p.t==="appl"||p.t==="sockp"||d.el?`<div class="pl-g2" style="margin-bottom:10px"><div><label class="pl-lb" for="pl-p-kw">Потужність, кВт</label><input id="pl-p-kw" data-pk="kw" inputmode="decimal" autocomplete="off" value="${p.kw>0?String(p.kw).replace(".",","):""}" placeholder="${String(p.t==="appl"?d.kw:p.t==="sockp"?2:d.el.kw).replace(".",",")}"></div></div>`:""}
  ${["lamp","spot","sconce"].includes(p.t)?`<div class="pl-row" style="margin-bottom:10px"><button class="pl-chip${p.ms?" on":""}" data-a="ptMs">🔆 Вбудований датчик руху</button></div>${p.ms?`<p class="pl-hint" style="margin:-4px 0 10px">Вмикається сам, коли хтось заходить, — вимикач для нього не потрібен. Живлення — постійне, без вимикача.</p>`:""}`:""}
  ${(p.t==="mot"||p.t==="motc")&&RM()?motEd(RM(),p):""}
  ${p.t==="sw"&&RM()?swEd(RM(),p):""}${LT.includes(p.t)&&!p.ms&&RM()?ltSwEd(RM(),p,0):""}
  ${p.wall<0&&RM()?ceilEd(RM(),p):""}
  ${p.t==="vsup"||p.t==="vext"?`<div class="pl-g2" style="margin-bottom:10px"><div><label class="pl-lb" for="pl-p-q">Повітря на 1 дифузор, м³/год</label><input id="pl-p-q" data-pk="q" inputmode="numeric" autocomplete="off" value="${p.q>0?p.q:""}" placeholder="${RM()?vAutoQ(RM(),p):""}"></div></div><p class="pl-hint" style="margin:0 0 8px">Порожньо — за нормою для «${esc(RM()?.name||"приміщення")}», порівну між дифузорами.</p>`:""}
  ${d.nt?`<p class="pl-hint" style="margin:0 0 8px">${d.nt}</p>`:""}
  ${p.t==="panel"?`<p class="pl-hint" style="margin:0 0 8px">Від щитка рахується довжина кабелю до кожної точки цього поверху.</p>`:d.rk?`<p class="pl-hint" style="margin:0 0 8px">Від цього стояка рахується довжина труб до кожної точки ${p.t==="rsew"?"каналізації":p.t==="rhot"?"гарячої води":p.t==="rcold"?"холодної води (гарячої — від бойлера, котла чи газової колонки, а якщо їх немає — теж від цього вводу)":"води й каналізації"} цього поверху.</p>`:""}
  ${p.t==="panel"?`<div class="pl-row" style="margin-bottom:10px"><button class="pl-b" data-a="goPanel">⚡ Склад щитка: групи й автомати</button></div>`:""}
  ${p.t==="rsew"||p.t==="riser"?`<div class="pl-g2" style="margin-bottom:6px">${pfld("Висота врізки каналізації від підлоги","ti",p.ti)}</div><p class="pl-hint" style="margin:0 0 8px">Якщо вказати — застосунок перевірить, чи вистачає перепаду до кожного зливу (Ø50 — 3 см на 1 м, Ø110 — 2 см на 1 м).</p>`:""}
  ${p.wall>=0?frSw(p,"ptFr","ptC"):""}
  ${d.sz?(d.fix?`<p class="pl-hint" style="margin:0 0 8px">Стандартний розмір ${d.sz[0]} × ${d.sz[1]} см.</p>`:`<div class="pl-g2" style="margin-bottom:10px">${pfld("Вздовж стіни","W",fxW(p))}${pfld("Від стіни (глибина)","D",fxD(p))}</div>`):""}
  <div class="pl-g2">${p.wall>=0?pfld((p.fr?"Від правого кута":"Від лівого кута")+(d.sz?" до краю":(p.n||1)>1&&["sock","sockp","sw","appl"].includes(p.t)?" до центру блоку":" до центру"),"off",p.off):""}${p.wall>=0&&!d.fx&&!d.rk?pfld("Висота від підлоги","h",p.h):""}${d.cnt?pfld(p.t==="sock"?"Розеток у блоці":"Кількість","n",p.n,1):""}</div>
  <div id="plPtErr">${ptErr(p,len)}</div>
  <div class="pl-row" style="margin-top:10px"><button class="pl-b pl-pri" data-a="closePt">Готово</button><button class="pl-b pl-dang" data-a="delPt">Видалити</button></div></div>` }
const ptPicker=i=>`<div class="pl-oped">${PT_GR.map(([g,l])=>`<div class="pl-sec" style="margin:4px 0 6px">${g}</div><div class="pl-row" style="margin-bottom:6px">${l.map(t=>`<button class="pl-chip" data-a="newPt" data-v="${t}">${ptDot(t)} ${PT[t].n}</button>`).join("")}</div>`).join("")}<div class="pl-row" style="margin-top:6px"><button class="pl-b pl-gh" data-a="pickPt" data-i="${i}">Скасувати</button></div></div>`;
// полотно з проєму (як у КП): мінус 9 см по ширині — коробка й піна з двох боків, мінус 5 см по висоті; стандартні 40–90 × 190–210
function leafTxt(o){ if(!(o.w>0&&o.h>0)) return "Вкажіть ширину й висоту проєму — підберу полотно дверей."; const w=Math.round(o.w)-9, h=Math.round(o.h)-5, lw=[90,80,70,60,50,40].find(x=>x<=w), lh=[210,200,190].find(x=>x<=h);
  if(!lw||!lh) return `Проєм ${fin(o.w)} × ${fin(o.h)}: стандартне полотно не стане (потрібно хоча б 49 × 195 см).`;
  const rw=w-lw, rh=h-lh; return `Двері: полотно ${lw} × ${lh} см (проєм ${fin(o.w)} − 9 см на коробку й піну, ${fin(o.h)} − 5 см).${rw>=4?` Лишається ${rw} см по ширині — звужувати проєм або ширша лиштва.`:""}${rh>=4?` По висоті зайві ${rh} см.`:""} У КП — комплект ${lw}×${lh}.` }
const thkTxt=o=>o.dep>0?`Товщина стіни ≈ ${fin(o.dep+BOX)} см: укіс ${fin(o.dep)} + ${BOX} см коробки${o.type==="door"?" (у КП — добори на ширину укосу)":""}. На плані стіна малюється такої товщини, сусідні кімнати стають через неї.`:"Ширина укосу + 7 см коробки = товщина стіни — вкажіть укіс, і план врахує товщину.";
function opEditor(o,len){ if(o.lk){ const A=lkRoom(o);
    return `<div class="pl-oped"><div class="pl-row" style="margin-bottom:8px"><i class="pl-sw pl-sw-${o.type}"></i><b>${TYPES[o.type]} 🔗 спільні з «${esc(A?.name||"сусіднім приміщенням")}»</b></div>
    <p class="pl-hint" style="margin:0 0 8px">${fin(o.w)} × ${fin(o.h)} см, від лівого кута ${fin(o.off)} см. Додано автоматично: проєм стоїть на спільній стіні. Розмір, місце${o.type==="door"?" й сторону відчинення":o.type==="win"?" й висоту від підлоги":""} змінюйте в «${esc(A?.name||"приміщенні")}» — тут оновиться саме. Площа стін тут менша на цей проєм; ${o.type==="door"?"встановлення дверей":o.type==="win"?"укоси й підвіконня":"укоси"} в КП — один раз, у «${esc(A?.name||"приміщенні")}».</p>
    <div class="pl-row"><button class="pl-b pl-pri" data-a="closeOp">Готово</button>${A?`<button class="pl-b" data-a="lkGo" data-id="${esc(A.id)}">Відкрити «${esc(A.name||"приміщення")}»</button>`:""}<button class="pl-b" data-a="lkOwn">Зробити окремим</button></div></div>` }
  const bad=o.w>0&&(o.off||0)+o.w>len+0.5;
  return `<div class="pl-oped"><div class="pl-row" style="margin-bottom:10px">${Object.entries(TYPES).map(([k,t])=>`<button class="pl-chip${o.type===k?" on":""}" data-a="opType" data-v="${k}">${t}</button>`).join("")}</div>
  ${frSw(o,"opFr","opC")}
  ${o.type==="door"?`<div class="pl-row" style="margin-bottom:8px"><span class="pl-mut">Петлі:</span><button class="pl-chip${o.hg!=="r"?" on":""}" data-a="opHg" data-v="l">ліворуч</button><button class="pl-chip${o.hg==="r"?" on":""}" data-a="opHg" data-v="r">праворуч</button></div>
  <div class="pl-row" style="margin-bottom:10px"><span class="pl-mut">Відчиняються:</span><button class="pl-chip${o.sw!=="out"?" on":""}" data-a="opSw" data-v="in">у кімнату</button><button class="pl-chip${o.sw==="out"?" on":""}" data-a="opSw" data-v="out">з кімнати</button></div>`:""}
  ${o.type==="door"?(()=>{ const sh=doorKeys(FL()).get(o.id); return `${sh?`<p class="pl-hint" style="margin:0 0 6px">Спільні з «${esc(sh.r.name||"сусідньою кімнатою")}» — у КП встановлення дверей порахується один раз.</p>`:""}<div class="pl-row" style="margin-bottom:10px"><button class="pl-chip${o.nk?" on":""}" data-a="opNk">Не рахувати встановлення дверей у цій кімнаті</button></div>` })():""}
  <div class="pl-g2">${ofld("Ширина","w",o.w)}${ofld("Висота","h",o.h)}${ofld(o.fr?"Від правого кута":"Від лівого кута","off",o.off)}${o.type==="win"?ofld("Від підлоги","sill",o.sill):""}${ofld("Ширина укосу","dep",o.dep)}</div>
  ${o.type==="door"?`<p class="pl-hint" id="plLeaf" style="font-weight:600;color:var(--text)">${leafTxt(o)}</p>`:""}
  <p class="pl-hint" id="plThk">${thkTxt(o)}</p>
  <p class="pl-hint">Лівий і правий кут — стоячи в кімнаті обличчям до стіни.${o.fr?" Відстань до найближчого краю проєму.":""}${o.type==="door"?" Вносьте розмір проєму в стіні, не дверей.":""}</p>
  <div id="plOpErr">${bad?`<div class="pl-msg pl-wr">Не вміщується: стіна ${fm(len)} м</div>`:""}</div>
  <div class="pl-row" style="margin-top:10px"><button class="pl-b pl-pri" data-a="closeOp">Готово</button><button class="pl-b pl-dang" data-a="delOp">Видалити проєм</button></div></div>` }

/* ---------- оздоблення поверхонь ----------
   r.fin={w:{k,j?},c:{k,j?},f:{k,j?},p:"auto"|"tile"|"none",z:[ділянки]}; немає r.fin — стандартний набір за назвою приміщення (як шаблони КП)
   k — ключ набору з FIN або "custom" (тоді j — свій список комплексів з довідника) */
const FIN={
  w:[["paint","Фарбування",["Штукатурка стін гіпсова по маяках","Шпаклівка стін під фарбування","Фарбування стін"]],
     ["wallp","Шпалери",["Штукатурка стін гіпсова по маяках","Шпаклівка стін під шпалери","Шпалери флізелінові 1,06 м"]],
     ["tile","Плитка",["Плитка на стіни"]],
     ["tilec","Плитка на цем. штукатурку",["Штукатурка стін цементна (санвузли, вологі зони)","Плитка на стіни"]],
     ["deco","Декоративна штукатурка",["Штукатурка стін гіпсова по маяках","Шпаклівка стін під фарбування","Декоративна штукатурка («шовк», «вельвет», «бетон»)"]],
     ["glass","Склополотно + фарба",["Штукатурка стін гіпсова по маяках","Шпаклівка стін під фарбування","Склополотно під фарбування","Фарбування стін"]],
     ["gkl","ГКЛ + фарба",["Обшивка стін гіпсокартоном на клей (безкаркасна)","Шпаклівка стін під фарбування","Фарбування стін"]],
     ["plast","Лише штукатурка",["Штукатурка стін гіпсова по маяках"]],
     ["none","Без оздоблення",[]]],
  wz:[["kab","Плитка «кабанчик»",["Плитка «кабанчик»"]],["mos","Мозаїка",["Мозаїка"]],["vag","Вагонка",["Вагонка на стіну по обрешітці"]]],
  c:[["paint","Шпаклівка + фарба",["Шпаклівка стелі під фарбування","Фарбування стелі"]],["gkl","ГКЛ + фарба",["Стеля з гіпсокартону рівна","Шпаклівка стелі під фарбування","Фарбування стелі"]],
     ["str","Натяжна",[]],["arm","Армстронг",["Стеля «Армстронг»"]],["pnt","Лише фарбування",["Фарбування стелі"]],["none","Без оздоблення",[]]],
  f:[["lam","Ламінат",["Стяжка цементно-піщана / напівсуха","Ламінат"]],["tile","Плитка",["Стяжка цементно-піщана / напівсуха","Керамограніт на підлогу"]],
     ["wet","Гідроізоляція + плитка",["Гідроізоляція санвузла","Керамограніт на підлогу"]],["vin","Кварцвініл",["Стяжка цементно-піщана / напівсуха","Кварцвініл (SPC / LVT)"]],
     ["lino","Лінолеум / ковролін",["Стяжка цементно-піщана / напівсуха","Лінолеум / ковролін"]],["wood","Дерево на лагах",["Дерев'яна підлога на лагах"]],
     ["scrw","Стяжка з утепленням",["Стяжка з утепленням"]],["scr","Лише стяжка",["Стяжка цементно-піщана / напівсуха"]],["none","Без оздоблення",[]]]};
const FIN_WH={w:"стіна",c:"стеля",f:"підлога"}, FIN_T={w:"Стіни",c:"Стеля",f:"Підлога"};
// плінтус уже є в комплексах підлоги — вмикаємо / вимикаємо його там
const PLINTH={"Ламінат":["Монтаж плінтуса (пластик)","Плінтус ПВХ","Заглушка / кут для плінтуса (пара)"],"Лінолеум / ковролін":["Монтаж плінтуса (пластик)","Плінтус ПВХ","Заглушка / кут для плінтуса (пара)"],
  "Кварцвініл (SPC / LVT)":["Монтаж плінтуса шпонованого (МДФ)","Плінтус МДФ 80 мм","Кліпси для плінтуса (50 шт)"]}, PL_TILE=["Укладка плінтуса із плитки, з урахуванням порізки плитки (без затирання)","Плінтус з керамограніту"];
const finPre=(kind,k)=>(FIN[kind].concat(kind==="w"?FIN.wz:[])).find(x=>x[0]===k);
function finAuto(r){ const n=r.name||"";
  if(isWet(r)||/санвуз|ванн|туалет|душ|с\/в|уборн/i.test(n)) return {w:{k:"tile"},c:{k:"paint"},f:{k:"wet"},p:"none"};
  if(/кухн/i.test(n)) return {w:{k:"paint"},c:{k:"paint"},f:{k:"tile"},p:"none"};
  if(/коридор|передпок|хол|прихож|тамбур/i.test(n)) return {w:{k:"paint"},c:{k:"paint"},f:{k:"lam"},p:"auto"};
  if(/балкон|лоджі/i.test(n)) return {w:{k:"paint"},c:{k:"pnt"},f:{k:"scrw"},p:"none"};
  return {w:{k:"wallp"},c:{k:"paint"},f:{k:"lam"},p:"auto"} }
function finOf(r){ const a=finAuto(r), f=r.fin||{}; return {w:f.w||a.w,c:f.c||a.c,f:f.f||a.f,p:f.p||a.p,z:f.z||[],auto:!r.fin} }
const finNames=(kind,sel)=>sel?.k==="custom"?(sel.j||[]):(finPre(kind,sel?.k)?.[2]||[]);
const finLabel=(kind,sel)=>sel?.k==="custom"?"свій набір":(finPre(kind,sel?.k)?.[1]||"—");
// список робіт для КП: склополотно на стелі санвузла не клеїмо; плінтус — через склад комплексу підлоги; натяжна — набір на 1 м²
function finJobs(kind,sel,r,F){ const s=roomStat(r), wet=isWet(r);
  if(kind==="c"&&sel?.k==="str"&&s){ const k=Math.round((s.perim/Math.max(.01,s.floor))*1000)/1000;
    return [{t:"Натяжна стеля",kx:{w:[["Штукатурка під стельовий профіль по периметру (натяжна стеля)",k,"м.п."]],m:[["Натяжна стеля (м²)",1,"м²"],["Профіль для натяжної стелі",k,"м.п."],["Вставка (заглушка) для натяжної стелі",k,"м.п."]]}}] }
  return finNames(kind,sel).map(t=>{ const j={t};
    if(kind==="c"&&wet&&t==="Шпаклівка стелі під фарбування") j.p={glass:0};
    if(kind==="f"){ const p=(F||finOf(r)).p; if(p==="none"&&PLINTH[t]) j.off=[...PLINTH[t]]; if(p==="tile"&&t==="Керамограніт на підлогу") j.on=[...PL_TILE] }
    return j }) }
const plinthOf=(r,F)=>{ const n=finNames("f",F.f); if(F.p==="none") return ""; if(F.p==="tile"&&n.includes("Керамограніт на підлогу")) return "з плитки"; const k=n.find(t=>PLINTH[t]); return k?(PLINTH[k][1].includes("МДФ")?"МДФ":"ПВХ"):"" };
// ділянки: фартух, плитка до висоти, акцентна стіна, ділянка стіни, зона підлоги
const ZK={apron:"Фартух",band:"Плитка до висоти",wall:"Акцентна стіна",part:"Ділянка стіни",floor:"Зона підлоги"};
const opRect=(o,L)=>{ const x=clampX(offL(o,L,o.w),L,o.w), y=o.type==="win"?(o.sill??85):0; return [x,x+o.w,y,y+o.h] };
function zoneSpan(r,z,i){ const L=roomStat(r)?.g.lens[i]||0, H=r.H||270; let a=0,b=L; if(z.k!=="wall"&&z.k!=="band"&&z.w>0){ const w=Math.min(z.w,L); a=clampX(z.off==null?(L-w)/2:offL(z,L,w),L,w); b=a+w }
  const y0=z.k==="wall"?0:Math.max(0,z.h0||0), y1=z.k==="wall"?H:Math.min(H,z.h1>0?z.h1:H); return {a,b,y0,y1,L} }
function zoneArea(r,z,i){ const {a,b,y0,y1,L}=zoneSpan(r,z,i); if(!(b>a&&y1>y0)) return 0; let S=(b-a)*(y1-y0);
  (r.ops||[]).filter(o=>o.wall===i&&o.w>0&&o.h>0).forEach(o=>{ const [x0,x1,o0,o1]=opRect(o,L), w=Math.min(b,x1)-Math.max(a,x0), h=Math.min(y1,o1)-Math.max(y0,o0); if(w>0&&h>0) S-=w*h });
  return Math.max(0,S)/1e4 }
const zWalls=(r,z)=>{ const n=roomStat(r)?.g.lens.length||0; return z.k==="band"&&!z.walls?Array.from({length:n},(_,i)=>i):(z.walls||[]).filter(i=>i<n) };
const zTot=(r,z)=>z.k==="floor"?(+z.S||0):zWalls(r,z).reduce((a,i)=>a+zoneArea(r,z,i),0);
const isPrep=(kind,t)=>kind==="f"?/^Стяжка|^Гідроізоляція/.test(t):/^Штукатурка стін/.test(t);
// база (штукатурка, стяжка, гідроізоляція) лишається під ділянкою, якщо ділянка не має своєї іншої; під ГКЛ і вагонку штукатурка не потрібна
const prepG=t=>/^Стяжка/.test(t)?"s":/^Гідроізоляція/.test(t)?"h":/^Штукатурка стін/.test(t)?"p":"";
function zoneSwap(kind,base,zone){ const noP=kind==="w"&&zone.some(t=>/гіпсокартон|Вагонка/i.test(t));
  const keep=base.filter(t=>isPrep(kind,t)&&!(noP&&prepG(t)==="p")&&(zone.includes(t)||!zone.some(z=>isPrep(kind,z)&&prepG(z)===prepG(t))));
  return {rm:base.filter(t=>!keep.includes(t)),add:zone.filter(t=>!keep.includes(t))} }
const zName=(r,z)=>(z.nm||ZK[z.k])+(z.k==="floor"?"":" · ст. "+zWalls(r,z).map(i=>i+1).join(", "));
// що піде в КП: набори робіт приміщення і заміни на ділянках (ex)
function finExport(r){ const s=roomStat(r); if(!s) return null; const F=finOf(r), base=finNames("w",F.w), bf=finNames("f",F.f), ex=[];
  F.z.forEach(z=>{ if(z.k==="floor"){ const S=+z.S||0, zj=finNames("f",z.fin); if(!(S>0)||!zj.length) return; const {rm,add}=zoneSwap("f",bf,zj); ex.push({at:"floor",S:Math.round(S*100)/100,r:[...rm.map(f=>({f})),...add.map(t=>({to:t}))],nm:zName(r,z)}); return }
    const zj=finNames("w",z.fin); if(!zj.length) return; const {rm,add}=zoneSwap("w",base,zj);
    zWalls(r,z).forEach(i=>{ const S=z.k==="wall"?s.wallNet[i]:zoneArea(r,z,i); if(S>0.01) ex.push({wall:i,...(z.k==="wall"?{}:{S:Math.round(S*100)/100}),r:[...rm.map(f=>({f})),...add.map(t=>({to:t}))],nm:zName(r,z)}) }) });
  return {wj:finJobs("w",F.w,r,F),cj:finJobs("c",F.c,r,F),fj:finJobs("f",F.f,r,F),ex} }
// площі для картки й підсумку
function finAreas(r){ const s=roomStat(r); if(!s) return null; const F=finOf(r), z=F.z.filter(x=>x.k!=="floor").reduce((a,x)=>a+zTot(r,x),0), zf=F.z.filter(x=>x.k==="floor").reduce((a,x)=>a+(+x.S||0),0);
  const dw=(r.ops||[]).filter(o=>o.type!=="win"&&o.w>0&&o.wall<s.g.lens.length).reduce((a,o)=>a+o.w,0)/100;
  return {w:s.net,wz:z,c:s.floor,f:s.floor,fz:zf,p:Math.max(0,s.perim-dw)} }
let finPick=null, openZ=null;
function finHTML(r){ const s=roomStat(r); if(!s) return `<div class="pl-sec">🎨 Оздоблення</div><p class="pl-mut" style="margin:0">Спершу заміряйте стіни — тоді порахуються площі.</p>`;
  const F=finOf(r), A=finAreas(r), K=window.KOMPL;
  const row=(kind)=>{ const sel=F[kind], ar=kind==="w"?A.w-A.wz:kind==="f"?A.f-A.fz:A.c;
    return `<div class="pl-fr"><div class="pl-frh"><b>${FIN_T[kind]}</b><span class="pl-mut">${f2(Math.max(0,ar))} м²${kind==="w"&&A.wz?` + ділянки ${f2(A.wz)} м²`:""}${kind==="f"&&A.fz?` + зона ${f2(A.fz)} м²`:""}</span></div>
      <div class="pl-row">${FIN[kind].map(([k,l])=>`<button class="pl-chip${sel.k===k?" on":""}" data-a="finSet" data-k="${kind}" data-v="${k}">${l}</button>`).join("")}<button class="pl-chip${sel.k==="custom"?" on":""}" data-a="finCus" data-k="${kind}">Свій набір…</button></div>
      <div class="pl-hint" style="margin:4px 0 0">${esc(finJobs(kind,sel,r,F).map(j=>j.t).join(" → ")||"нічого")}</div>
      ${finPick===kind?`<div class="pl-oped" style="margin-top:8px"><div class="pl-sec" style="margin:0 0 6px">${FIN_T[kind]}: торкніться робіт по черзі</div>${K?`<div class="pl-row">${K.filter(c=>c.wh===FIN_WH[kind]&&!/^Демонтаж/.test(c.t)).map(c=>`<button class="pl-chip${finNames(kind,sel).includes(c.t)?" on":""}" data-a="finCj" data-k="${kind}" data-v="${esc(c.t)}">${esc(c.t)}</button>`).join("")}</div>`:`<p class="pl-mut">Завантажую довідник…</p>`}
        <div class="pl-row" style="margin-top:8px"><button class="pl-b pl-pri" data-a="finCus" data-k="${kind}">Готово</button></div></div>`:""}</div>` };
  const pl=plinthOf(r,F), tileF=finNames("f",F.f).includes("Керамограніт на підлогу"), hasPl=finNames("f",F.f).some(t=>PLINTH[t]);
  return `<div class="pl-sec">🎨 Оздоблення ${F.auto?`<span class="pl-mut" style="text-transform:none;letter-spacing:0">· стандартне для «${esc(r.name||"приміщення")}»</span>`:`<button class="pl-b pl-gh pl-sm" data-a="finReset" style="margin-left:6px">Стандартне</button>`}</div>
   ${row("w")}${row("c")}${row("f")}
   <div class="pl-fr"><div class="pl-frh"><b>Плінтус</b><span class="pl-mut">${pl?f2(A.p)+" м · "+pl:"немає"}</span></div><div class="pl-row">
     ${hasPl?`<button class="pl-chip${F.p==="auto"?" on":""}" data-a="finPl" data-v="auto">Як у підлозі (${plinthOf(r,{...F,p:"auto"})})</button>`:""}${tileF?`<button class="pl-chip${F.p==="tile"?" on":""}" data-a="finPl" data-v="tile">З плитки</button>`:""}<button class="pl-chip${F.p==="none"||(!hasPl&&!tileF)||(F.p==="tile"&&!tileF)||(F.p==="auto"&&!hasPl)?" on":""}" data-a="finPl" data-v="none">Без плінтуса</button></div>
     <div class="pl-hint" style="margin:4px 0 0">Довжина — периметр без дверей і арок.</div></div>
   <div class="pl-fr"><div class="pl-frh"><b>Ділянки</b><span class="pl-mut">інше оздоблення на частині стіни чи підлоги</span></div>
     ${F.z.length?`<div class="pl-row" style="margin-bottom:8px">${F.z.map(z=>`<button class="pl-b pl-opc${openZ===z.id?" on":""}" data-a="zEdit" data-id="${esc(z.id)}"><i class="pl-zi"></i>${esc(zName(r,z))} · ${esc(finLabel(z.k==="floor"?"f":"w",z.fin))} <span class="pl-num">${f2(zTot(r,z))} м²</span></button>`).join("")}</div>`:""}
     ${F.z.map(z=>openZ===z.id?zoneEd(r,z):"").join("")}
     <div class="pl-row">${[["apron","＋ Фартух"],["band","＋ Плитка до висоти"],["wall","＋ Акцентна стіна"],["part","＋ Ділянка стіни"],["floor","＋ Зона підлоги"]].map(([k,l])=>`<button class="pl-b" data-a="zAdd" data-v="${k}">${l}</button>`).join("")}</div></div>
   <p class="pl-hint">У КП піде саме це: роботи й матеріали за площами з урахуванням вікон і дверей, ділянки — заміною на своїй площі.</p>` }
function zfld(label,f,val,ph){ return `<div><label class="pl-lb" for="pl-z-${f}">${label}</label><div class="pl-inp"><input id="pl-z-${f}" inputmode="decimal" autocomplete="off" data-zf="${f}" value="${f==="S"?(val>0?String(val).replace(".",","):""):fin(val)}" placeholder="${ph||"см"}"><span class="pl-eq" id="pl-eqz-${f}">${f==="S"?"":eqTxt(val)}</span></div></div>` }
function zoneEd(r,z){ const n=roomStat(r)?.g.lens.length||0, ws=zWalls(r,z), multi=z.k==="band", fl=z.k==="floor", kind=fl?"f":"w";
  const ch=(a,v,on,t)=>`<button class="pl-chip${on?" on":""}" data-a="${a}" data-v="${v}">${t}</button>`;
  return `<div class="pl-oped"><div class="pl-row" style="margin-bottom:8px"><i class="pl-zi"></i><b>${ZK[z.k]}</b></div>
   ${fl?"":`<div class="pl-row" style="margin-bottom:10px">${multi?ch("zW",-1,!z.walls,"Усі стіни"):""}${Array.from({length:n},(_,i)=>ch("zW",i,ws.includes(i)&&(!multi||!!z.walls),"Стіна "+(i+1))).join("")}</div>`}
   <div class="pl-sec" style="margin:0 0 6px">Чим оздоблюємо</div><div class="pl-row" style="margin-bottom:10px">${FIN[kind].concat(fl?[]:FIN.wz).filter(x=>x[0]!=="none").map(([k,l])=>ch("zFin",k,z.fin?.k===k,l)).join("")}</div>
   ${fl?`<div class="pl-g2">${zfld("Площа зони, м²","S",z.S,"м²")}<div><label class="pl-lb" for="pl-z-nm">Назва</label><input id="pl-z-nm" data-zf="nm" value="${esc(z.nm||"")}" placeholder="робоча зона кухні" autocomplete="off"></div></div>`
   :z.k==="wall"?`<p class="pl-hint" style="margin:0">Уся стіна, без вікон і дверей.</p>`
   :`${z.k!=="band"?frSw(z,"zFr","zC"):""}<div class="pl-g2">${z.k!=="band"?zfld("Ширина (порожньо — уся стіна)","w",z.w)+zfld((z.fr?"Від правого кута":"Від лівого кута")+" до краю","off",z.off):""}${zfld("Від підлоги","h0",z.h0)}${zfld("До висоти","h1",z.h1)}<div><label class="pl-lb" for="pl-z-nm">Назва</label><input id="pl-z-nm" data-zf="nm" value="${esc(z.nm||"")}" placeholder="${ZK[z.k]}" autocomplete="off"></div></div>`}
   <div class="pl-row" style="margin-top:10px"><button class="pl-b pl-pri" data-a="zDone">Готово</button><button class="pl-b pl-dang" data-a="zDel">Видалити</button></div></div>` }
// фартух — над кухонними тумбами (або мийкою), 85–145 см
function zDefault(r,k){ const s=roomStat(r), n=s?.g.lens.length||0, z={id:uid(),k,fin:{k:k==="wall"?"deco":k==="floor"?"tile":"tile"}};
  if(k==="apron"){ const kc=(r.pts||[]).find(p=>p.t==="kcab"&&p.wall>=0)||(r.pts||[]).find(p=>p.t==="ksink"&&p.wall>=0); const i=kc?kc.wall:(actW??0); z.walls=[i]; z.h0=85; z.h1=145;
    if(kc&&s){ const L=s.g.lens[i], W=fxW(kc); z.w=kc.t==="kcab"?W:Math.min(L,W+120); z.off=Math.round(clampX(fxX(kc,L)-(kc.t==="kcab"?0:60),L,z.w)); z.fr=0 } }
  else if(k==="band"){ z.h0=0; z.h1=120 }
  else if(k==="wall") z.walls=[actW??0];
  else if(k==="part"){ z.walls=[actW??0]; z.h0=0; z.h1=150; z.w=100; z.off=null }
  else z.S=null;
  return z }
// розгортка: ділянки штрихуванням
function finElev(r,i,L,H,Y,fs){ const F=finOf(r); let g=""; F.z.forEach(z=>{ if(z.k==="floor"||!zWalls(r,z).includes(i)) return; const {a,b,y0,y1}=zoneSpan(r,z,i); if(!(b>a&&y1>y0)) return; const on=openZ===z.id?" on":"";
  g+=`<rect x="${a}" y="${Y(y1)}" width="${b-a}" height="${y1-y0}" class="pl-zn${on}"/><text x="${a+fs*.2}" y="${Y(y1)+fs*.55}" font-size="${fs*.42}" class="pl-znt">${esc((z.nm||ZK[z.k])+" · "+finLabel("w",z.fin))}</text>` }); return g }

/* ---------- перевірка і щиток: вигляди ---------- */
const FIXL={fixLamp:"＋ Люстра",fixSw:"＋ Біля дверей",fixFan:"＋ Витяжний вентилятор",fixPanel:"Поставити",editPt:"Відкрити",editLed:"Відкрити"};
function chkHTML(list,title,showRoom){ const ic={e:"⚡",w:"💧",c:"📋",v:"🌀"};
  if(!list.length) return `<div class="pl-card"><div class="pl-sec">✅ ${title}</div><div class="pl-msg pl-ok" style="margin-top:0">Усе на місці: світло з вимикачами, розетки, виводи приладів, безпечні відстані.</div></div>`;
  return `<div class="pl-card"><div class="pl-sec">⚠️ ${title} · ${list.length}</div>${list.map(x=>`<div class="pl-chk"><span>${ic[x.k]}</span><div style="flex:1">${showRoom&&x.r?`<b>${esc(x.r.name||"Приміщення")}:</b> `:""}${esc(x.t)}</div>${x.fix?`<button class="pl-b pl-sm" data-a="fix" data-f="${x.fix.a}" data-rid="${esc(x.r?.id||"")}" data-id="${esc(x.fix.id||"")}">${FIXL[x.fix.a]}</button>`:""}</div>`).join("")}</div>` }
// вимикач — біля дверей з боку ручки, 15 см від проєму, на висоті 90 см
function autoSw(r){ const s=roomStat(r), d=(r.ops||[]).find(o=>o.type==="door"&&o.w>0&&s?.g.lens[o.wall]);
  if(!d) return {id:uid(),t:"sw",wall:0,off:20,fr:0,h:90,n:1};
  const L=s.g.lens[d.wall], x=clampX(offL(d,L,d.w),L,d.w); let pos=d.hg==="r"?x-15:x+d.w+15; if(pos>L-5) pos=x-15; if(pos<5) pos=x+d.w+15;
  return {id:uid(),t:"sw",wall:d.wall,off:Math.round(Math.min(Math.max(5,pos),L-5)),fr:0,h:90,n:1} }
// щиток — у коридорі біля вхідних дверей, 1,7 м
function autoPanel(fl){ const ok=fl.rooms.filter(q=>roomStat(q)&&!isWet(q)); const r=ok.find(q=>/коридор|передпок|хол|тамбур/i.test(q.name||""))||ok.find(q=>(q.ops||[]).some(o=>o.type==="door"))||ok[0]; if(!r) return;
  fl.rooms.forEach(x=>{ if(x.pts) x.pts=x.pts.filter(p=>p.t!=="panel") });
  const s=roomStat(r), d=(r.ops||[]).find(o=>o.type==="door"&&o.w>0); let wall=0, off=20;
  if(d){ wall=d.wall; const L=s.g.lens[wall], x=clampX(offL(d,L,d.w),L,d.w); off=x>=50?x-40:Math.min(L-30,x+d.w+20) }
  (r.pts=r.pts||[]).push({id:uid(),t:"panel",wall,off:Math.max(0,Math.round(off)),fr:0,h:170,n:1}); return r }
let openG=null;
const tog=(k,on,l)=>`<button class="pl-chip${on?" on":""}" data-a="elTog" data-k="${k}">${l}</button>`;
const elCh=(k,v,on,l)=>`<button class="pl-chip${on?" on":""}" data-a="elSet" data-k="${k}" data-v="${v}">${l}</button>`;
const elInp=(k,lb,val,ph)=>`<div><label class="pl-lb" for="pl-el-${k}">${lb}</label><input id="pl-el-${k}" data-el="${k}" inputmode="decimal" autocomplete="off" value="${val>0?String(val).replace(".",","):""}" placeholder="${ph}"></div>`;
const itName=x=>x.t==="led"?"LED-підсвітка":x.t==="wf"?"Тепла підлога":x.j!=null?(x.d.el?.nm||x.d.n):x.t==="appl"?x.d.vars[x.d.vk].n:PT[x.t].n;
function devList(E){ const S=E.S, L=[], cnt=new Map(), add=(n,q)=>cnt.set(n,(cnt.get(n)||0)+q);
  L.push([`Ввідний автомат ${E.ph3?"3P":"2P"} C${E.inA}`,1],[`Реле напруги ${E.ph3?"трифазне":"однофазне"} ${E.inA>40?63:40} А`,1]); if(S.spd) L.push(["УЗІП (обмежувач перенапруги)",1]);
  E.rcds.forEach(c=>L.push([`ПЗВ 2P ${E.rcA} А 30 мА → групи ${c.map(g=>g.n).join(", ")}`,1]));
  E.gs.forEach(g=>add(g.p3?`Автомат 3P C${g.a}`:g.pr==="rcbo"?`Диф. автомат ${g.ch}${g.a} 30 мА`:`Автомат 1P ${g.ch}${g.a}`,1)); cnt.forEach((q,n)=>L.push([n,q]));
  if(S.gen==="gen3") L.push(["Перемикач I–0–II (мережа – генератор)",1],["Промислова розетка входу генератора",1]); if(S.gen==="ats") L.push(["АВР (мережа – генератор)",1],["Промислова розетка входу генератора",1]);
  if(S.inv){ L.push([`Гібридний інвертор ${String(E.invKw).replace(".",",")} кВт`,1],[`Акумулятор ${String(E.bat).replace(".",",")} кВт·год`,1],[`Автомати входу й виходу інвертора ${E.ph3?"3P":"2P"} ${E.invA} А`,2],[`Автомат DC акумулятора ${E.batA} А`,1],["Перемикач обходу інвертора (байпас)",1]); if(E.pvN) L.push([`Сонячні панелі 450 Вт`,E.pvN],["DC-автомат і УЗІП для панелей",1]) }
  if(S.ups) L.push(["ДБЖ для котла + акумулятор 100 А·год",1]); if(S.stab) L.push([`Стабілізатор напруги ${pick([5,8,10,15],E.Pc)} кВт`,1]);
  S.cx.forEach(c=>{ if(c.n) L.push([c.n,+c.q||1]) });
  L.push([`Щит на ${E.box} модулів (зайнято ${E.mod})`,1]); return L }
const PR_L={"":"авто",rcd:"через ПЗВ",rcbo:"диф. автомат",none:"лише автомат"};
// склад групи: приміщення й точки — окремий автомат, перенести в іншу групу, об'єднати, повернути авто
function grpCompo(g,E){ if(g.k==="D") return ""; const sock=k=>"SKW".includes(k), comp=E.gs.filter(o=>o!==g&&(g.k==="L"?o.k==="L":sock(o.k))), GA=P.el?.ga||{};
  const uk=r=>(g.k==="L"?"L":isWet(r)?"W":isKitchen(r)?"K":"S")+":"+r.id, cn=x=>x.t==="led"?1:x.n;
  const rows=g.rooms.map(r=>{ const its=g.items.filter(x=>x.r===r), q=its.reduce((a,x)=>a+cn(x),0), pts=its.filter(x=>x.q&&x.t!=="sw"&&x.t!=="mot"&&x.t!=="motc");
    return `<div class="pl-gu"><div class="pl-row" style="align-items:center;gap:6px"><b>${esc(r.name||"Приміщення")}</b><span class="pl-mut">${q} ${g.k==="L"?"тчк":"роз."}</span>${g.rooms.length>1?`<button class="pl-b pl-sm" data-a="elGs" data-u="${uk(r)}">✂ Окремий автомат</button>`:""}${comp.map(o=>`<button class="pl-chip pl-sm" data-a="elGm" data-u="${uk(r)}" data-to="${esc(o.key)}">→ гр. ${o.n}</button>`).join("")}</div>
      ${pts.length>1||g.rooms.length>1&&pts.length?`<div class="pl-row" style="margin-top:4px;gap:4px">${pts.map(x=>`<button class="pl-chip pl-sm" data-a="elGs" data-u="p:${x.q.id}${x.j!=null?":"+x.j:""}" title="Окремий автомат">✂ ${esc(itName(x))}${x.q.wall>=0?" · ст."+(x.q.wall+1):""}${x.n>1?" ×"+x.n:""}</button>`).join("")}</div>`:""}</div>` }).join("");
  const man=g.tag||g.items.some(x=>x.q&&GA["p:"+x.q.id+(x.j!=null?":"+x.j:"")]);
  return `<div class="pl-sec" style="margin:12px 0 6px">Склад групи</div>${rows}
   ${comp.length?`<div class="pl-row" style="margin-top:6px;align-items:center"><span class="pl-mut">Усю групу додати до:</span>${comp.map(o=>`<button class="pl-chip pl-sm" data-a="elGj" data-to="${esc(o.key)}">гр. ${o.n} «${esc(o.nm)}»</button>`).join("")}</div>`:""}
   ${man?`<div class="pl-row" style="margin-top:6px"><button class="pl-b pl-sm" data-a="elGr">↺ Розкласти автоматично</button></div>`:""}
   <p class="pl-hint" style="margin:6px 0 0">«✂ Окремий автомат» — приміщення чи точка піде своєю групою; «→ гр. N» — перенести в ту групу. Кабель, автомати, ПЗВ і КП перераховуються самі.</p>` }
const grpEd=(g,E)=>{ const m=new Map(); g.items.forEach(x=>{ const k=itName(x)+" · "+(x.r.name||"Приміщення"); m.set(k,(m.get(k)||0)+(x.t==="led"||x.t==="wf"?1:x.n)) }); const o=E.S.go[g.key]||{};
  return `<div class="pl-oped"><div class="pl-g2" style="margin-bottom:10px"><div><label class="pl-lb" for="pl-gnm">Назва групи</label><input id="pl-gnm" data-gnm="1" autocomplete="off" value="${esc(o.nm||"")}" placeholder="${esc(g.nm0||g.nm)}"></div></div>
  <div class="pl-sec" style="margin:0 0 6px">Автомат</div><div class="pl-row" style="margin-bottom:10px">${[6,10,16,20,25,32,40,50].map(a=>`<button class="pl-chip${g.a===a?" on":""}" data-a="elGa" data-v="${a}">${g.ch}${a}</button>`).join("")}<button class="pl-chip" data-a="elGa" data-v="">авто</button></div>
  <div class="pl-sec" style="margin:0 0 6px">Захист</div><div class="pl-row" style="margin-bottom:10px">${["","rcd","rcbo","none"].map(k=>`<button class="pl-chip${(o.pr||"")===k?" on":""}" data-a="elGp" data-v="${k}">${PR_L[k]}${k===""?` (${g.pr0==="rcbo"?"диф.":g.pr0==="rcd"?"ПЗВ":"автомат"})`:""}</button>`).join("")}</div>
  <div class="pl-row"><button class="pl-chip${g.bk?" on":""}" data-a="elGb">🔋 На резерв (генератор / інвертор)</button></div>
  <p class="pl-hint">${[...m].map(([k,q])=>esc(k)+(q>1?" ×"+q:"")).join("; ")}${g.len?`. Кабель ${grpCab(g)} ≈ ${f2(g.len)} м (${g.mode==="ceil"?"під стелею":"у підлозі"}), штроба ≈ ${f2(g.strobe)} м`:""}.</p>
  ${g.vd!=null?`<p class="pl-hint" style="margin:4px 0 0">Розрахунковий струм ${sTxt(g.Ib)} А, до найдальшої точки ≈ ${f2(g.far)} м, падіння напруги ${sTxt(g.vd)} % (норма до ${VD_MAX} %).${g.sec>g.sec0?` Переріз збільшено з ${sTxt(g.sec0)} до ${sTxt(g.sec)} мм² через довжину лінії.`:""}</p>`:""}
  ${grpCompo(g,E)}
  <div class="pl-row" style="margin-top:8px"><button class="pl-b pl-pri" data-a="elG" data-key="${esc(g.key)}">Готово</button></div></div>` };
const grpRow=(g,E)=>`<button class="pl-grp${openG===g.key?" on":""}" data-a="elG" data-key="${esc(g.key)}"><span class="pl-gn">${g.n}</span><span class="pl-gt"><b>${esc(g.nm)}</b>${g.bk&&(E.S.inv||E.S.gen)?" 🔋":""}<br><span class="pl-mut">${esc(g.where)}${g.L?" · L"+g.L:""}</span></span><span class="pl-gb"><b>${grpBr(g)}</b><br><span class="pl-mut">${grpCab(g)}${g.sec>g.sec0?" ⬆":""}${g.len?" · "+f2(g.len)+" м":""} · ${f2(g.kw)} кВт</span></span></button>${openG===g.key?grpEd(g,E):""}`;
function vPanel(){ const fl=FL(), E=elDesign(fl), S=E.S, pn=E.panel;
  return `<div class="pl-pnl"><div class="pl-card"><div class="pl-row" style="justify-content:space-between"><b style="font-size:18px">⚡ Щиток · ${esc(fl.name)}</b><span class="pl-mut">${E.gs.length} груп · щит ${E.box} мод.</span></div>
   ${pn?`<p class="pl-mut" style="margin:6px 0 0">Стоїть: ${esc(pn.r.name||"Приміщення")}, стіна ${pn.q.wall+1}, висота ${fm(pn.h)} м.</p>`:`<div class="pl-msg pl-wr">Щиток ще не поставлено — без нього не порахувати кабель. Зазвичай його ставлять у коридорі біля вхідних дверей на висоті 1,6–1,8 м. <button class="pl-b pl-sm" data-a="fix" data-f="fixPanel">Поставити</button></div>`}</div>
  <div class="pl-card"><div class="pl-sec">Ввід</div><div class="pl-row" style="margin-bottom:10px">${elCh("ph",1,S.ph===1,"1 фаза")}${elCh("ph",3,S.ph===3,"3 фази")}${elCh("mount","niche",S.mount==="niche","щит у ніші")}${elCh("mount","surf",S.mount==="surf","накладний")}</div>
   <div class="pl-g2">${elInp("kw","Виділена потужність, кВт",S.kw,"не знаю")}</div>
   <dl class="pl-kv" style="margin-top:10px"><dt>Встановлена потужність</dt><dd>${f2(E.Pi)} кВт</dd><dt>Розрахункова (одночасно)</dt><dd class="pl-big">${f2(E.Pc)} кВт · ${String(E.Ic).replace(".",",")} А</dd><dt>Ввідний автомат</dt><dd>${E.ph3?"3P":"2P"} C${E.inA}</dd><dt>Ввідний кабель від лічильника</dt><dd>мідь ${E.ph3?5:3}×${sTxt(E.inSec)} мм²</dd></dl>
   ${E.warn.map(w=>`<div class="pl-msg pl-wr">${esc(w)}</div>`).join("")}</div>
  <div class="pl-card"><div class="pl-sec">Групи</div><div class="pl-row" style="margin-bottom:8px"><span class="pl-mut">Розетки ведемо:</span>${elCh("rt","ceil",S.rt==="ceil","під стелею")}${elCh("rt","floor",S.rt==="floor","у підлозі")}</div>
   ${E.gs.length?`<div class="pl-row" style="margin-bottom:8px;gap:6px"><button class="pl-b pl-sm" data-a="elGall" data-v="S">✂ Розетки — окремий автомат на кожне приміщення</button><button class="pl-b pl-sm" data-a="elGall" data-v="L">✂ Світло — на кожне приміщення</button>${P.el?.ga?`<button class="pl-b pl-sm" data-a="elGall" data-v="">↺ Усе автоматично</button>`:""}</div>`:""}
   ${E.gs.map(g=>grpRow(g,E)).join("")||`<p class="pl-mut">На цьому поверсі ще немає точок електрики.</p>`}
   <p class="pl-hint" style="margin:6px 0 0">Відкрийте групу, щоб змінити автомат, захист, назву або склад: «✂ Окремий автомат» для приміщення чи точки, «→ гр. N» — перенести, «Усю групу додати до…» — об'єднати.</p>
   <p class="pl-hint">Світло — до 20 точок на групу, B10, 3×1,5. Розетки — до 8 на групу (на кухні до 6), C16, 3×2,5, через ПЗВ 30 мА. Санвузол, пральна, сушильна, посудомийка, бойлер, тепла підлога — окремо, через диф. автомат 30 мА. Духовка, варильна, кондиціонер, котел — окремий автомат за потужністю. Переріз — за автоматом: 10 А — 1,5; 16 А — 2,5; 20–25 А — 4; 32 А — 6; 40–50 А — 10; 63 А — 16 мм²; якщо лінія довга і падіння напруги більше ${VD_MAX} % — переріз більший (⬆). Траса: горизонтально — 15 см від стелі (або в підлозі), до точки — строго вертикально. Торкніться групи, щоб змінити автомат чи резерв.</p></div>
  <div class="pl-card"><div class="pl-sec">Склад щитка</div>${devList(E).map(([n,q])=>`<div class="pl-dev"><span>${esc(n)}</span><b>${q}</b></div>`).join("")}
   <div class="pl-row" style="margin-top:10px">${tog("spd",S.spd,"＋ УЗІП")}${tog("stab",S.stab,"＋ Стабілізатор")}</div></div>
  <div class="pl-card"><div class="pl-sec">Резервне живлення</div><div class="pl-row" style="margin-bottom:8px">${elCh("gen","",!S.gen,"Без генератора")}${elCh("gen","gen3",S.gen==="gen3","Генератор: перемикач I–0–II")}${elCh("gen","ats",S.gen==="ats","Генератор: АВР")}</div>
   ${S.gen?`<p class="pl-mut" style="margin:0 0 8px">Генератор — від ${E.genS} кВт для груп з 🔋 (${f2(E.Pb)} кВт), решту на час роботи генератора вимикайте. ${S.gen==="ats"?"АВР перемикає сам — потрібен генератор з автозапуском.":"Перемикач — вручну: мережа / вимкнено / генератор, щоб генератор ніколи не з'єднався з мережею."} Вхід — промислова розетка, автомат ${E.genA} А, кабель ${E.ph3?5:3}×${sTxt(E.genSec)}.</p><div class="pl-g2" style="margin-bottom:8px">${elInp("gl","Кабель до розетки генератора, м",S.gl,"10")}</div>`:""}
   <div class="pl-row" style="margin-bottom:8px">${tog("inv",S.inv,"＋ Інвертор і акумулятор")}${tog("ups",S.ups,"＋ ДБЖ для котла")}</div>
   ${S.inv?`<p class="pl-mut" style="margin:0 0 8px">Від інвертора — групи з 🔋: ${f2(E.Pb)} кВт. Пропоную інвертор ${String(E.invS).replace(".",",")} кВт і акумулятор ${String(E.batS).replace(".",",")} кВт·год на ${S.hrs} год. Свої цифри впишіть нижче.</p><p class="pl-hint" style="margin:0 0 8px">AC: автомати ${E.ph3?"3P":"2P"} ${E.invA} А, кабель ${E.ph3?5:3}×${sTxt(E.invSec)}. Акумулятор 48 В: струм до ${E.batI} А, автомат DC ${E.batA} А, кабель ${E.batSec} мм².</p>
    <div class="pl-g2">${elInp("invKw","Інвертор, кВт",S.invKw,String(E.invS).replace(".",","))}${elInp("bat","Акумулятор, кВт·год",S.bat,String(E.batS).replace(".",","))}${elInp("hrs","Годин без світла",P.el?.hrs,"8")}${elInp("pv","Сонячні панелі, кВт",S.pv,"без панелей")}</div>${E.pvN?`<p class="pl-hint">Панелей по 450 Вт: ${E.pvN} шт.</p>`:""}`:""}
   <p class="pl-hint">Що йде на резерв, вибирається в групах (🔋). За замовчуванням — світло, котел і холодильник.</p></div>
  <div class="pl-card"><div class="pl-sec">Свої пристрої в щиток</div>${S.cx.map((c,i)=>`<div class="pl-cx"><input data-cx="${i}:n" value="${esc(c.n||"")}" placeholder="Назва: лічильник, контактор…" autocomplete="off"><input data-cx="${i}:q" inputmode="numeric" value="${c.q||1}" aria-label="Кількість"><input data-cx="${i}:m" inputmode="numeric" value="${c.m??1}" aria-label="Модулів"><button class="pl-b pl-gh pl-sm" data-a="elCxDel" data-i="${i}" aria-label="Прибрати">✕</button></div>`).join("")}
   ${S.cx.length?`<p class="pl-hint" style="margin:0 0 8px">Назва · кількість · модулів DIN на один</p>`:""}<button class="pl-b" data-a="elCx">＋ Додати пристрій</button></div>
  <div class="pl-card"><div class="pl-sec">У КП</div><p class="pl-mut" style="margin:0">Піде одним рядком «Електрощит за планом»: роботи з прайсу (щит, автомати, ПЗВ, реле${S.gen?", генератор":""}${S.inv?", інвертор, акумулятор":""}) і матеріали. Кабель 3×1,5 і 3×2,5 — у точках, за довжиною груп; товщий (і збільшений через довжину) — у щитку. ${S.inv||S.ups?"Ціни інвертора, акумулятора й ДБЖ — орієнтовні (грудень 2026), уточніть у КП.":""}</p></div></div>` }

function render(){ if(!root) return; const m=$p("#plMain"); if(!P){ return }
  if(view==="room"&&!RM()) view="plan";
  $p("#plBack").textContent=view!=="plan"?"← План":"← Готово";
  $p("#plTitle").textContent=view==="room"?`${ctx.site.name||"Об'єкт"} · ${FL().name}`:view==="panel"?`⚡ ${ctx.site.name||"Об'єкт"} · щиток`:`📐 ${ctx.site.name||"Об'єкт"}`;
  m.innerHTML=view==="room"?vRoom():view==="panel"?vPanel():vPlan(); fillPhotos(); root.style.setProperty("--plTop",$p(".pl-top").offsetHeight+"px"); if(view==="room") renderSketch() }
function updLive(skipWalls){ const r=RM(); if(!r) return; recenter(r); const l=$p("#plLive"); if(l) l.innerHTML=liveHTML(r); renderSketch(); const wfc=$p("#plWF"); if(wfc&&r.wf) wfc.innerHTML=wfHTML(r); const lc=$p("#plLED"); if(lc){ if(skipWalls) ledRefresh(r); else lc.innerHTML=ledHTML(r) } const fc=$p("#plFin"); if(fc&&!skipWalls) fc.innerHTML=finHTML(r);
  if(!skipWalls){ const w=$p("#plWalls"); if(w) w.innerHTML=wallsHTML(r); fillPhotos() }
  else{ const s=roomStat(r); if(s) s.wallNet.forEach((v,i)=>{ const e=$p("#pl-wnet-"+i); if(e) e.textContent="чисто "+f2(v)+" м²" }) } }
function setSt(k,extra){ const T={saving:"Зберігаю…",ok:"✓ Збережено",off:"📴 Без інтернету: збережено на телефоні",slow:"⏳ Відправляю…",err:"⚠️ Не збереглось"+(extra?": "+extra:""),ro:"👁 Лише перегляд",load:""}; const e=$p("#plSync"); if(e) e.textContent=T[k]??"" }

/* ---------- збереження ---------- */
function touch(){ if(P&&FL()){ const x=syncShared(FL()); const m=new Map(); x.add.forEach(([a,b])=>{ const k=(a?.name||"приміщення")+"|"+(b.name||"приміщення"); m.set(k,(m.get(k)||0)+1) });
    m.forEach((n,k)=>{ const [a,b]=k.split("|"); toast(`🔗 ${n>1?`Спільні проєми (${n})`:"Спільний проєм"}: «${a}» ↔ «${b}» — у «${b}» додано автоматично`,3500) }) }
  if(!ctx.canWrite){ setSt("ro"); return } P.upd=Date.now(); P.by=S.meName||""; dirty=true; clearTimeout(tmr); tmr=setTimeout(save,800); setSt("saving") }
function save(){ clearTimeout(tmr); if(!dirty||!ctx.canWrite||!S.db) return; dirty=false; let done=false;
  S.db.doc(ctx.col+"/"+ctx.site.id).set(clone(P)).then(()=>{ done=true; if(!dirty) setSt("ok") }).catch(e=>{ dirty=true; setSt("err",String(e?.code||e?.message||e).slice(0,40)) });
  setTimeout(()=>{ if(!done&&!dirty) setSt(navigator.onLine===false?"off":"slow") },2500) }
// план → обміри об'єкта (метри): площа й периметр готові, а pw — точні стіни з вікнами й дверима для калькулятора КП
// двері між кімнатами: однаковий ключ у двох кімнатах → у КП встановлення рахується один раз
function doorKeys(f){ const m=new Map(), ds=[]; f.rooms.forEach(r=>{ const p=place(r), s=roomStat(r); if(p.ph||!s) return;
    (r.ops||[]).filter(o=>o.type==="door"&&o.w>0&&p.segs[o.wall]&&s.g.lens[o.wall]).forEach(o=>{ const L=s.g.lens[o.wall], [sa,sb]=p.segs[o.wall]; ds.push({r,o,u:[(sb[0]-sa[0])/L,(sb[1]-sa[1])/L],xy:wallXY(p.segs[o.wall],clampX(offL(o,L,o.w),L,o.w)+o.w/2)}) }) });
  ds.forEach((a,i)=>ds.slice(i+1).forEach(b=>{ const dx=b.xy[0]-a.xy[0], dy=b.xy[1]-a.xy[1], ax=Math.abs(a.u?dx*a.u[0]+dy*a.u[1]:Math.hypot(dx,dy)), cr=Math.abs(a.u?-dx*a.u[1]+dy*a.u[0]:0);
    if(a.r!==b.r&&ax<40&&cr<62&&Math.abs(a.o.w-b.o.w)<20){ const k="dk_"+[a.o.id,b.o.id].sort()[0]; if(!m.has(a.o.id)) m.set(a.o.id,{k,r:b.r}); if(!m.has(b.o.id)) m.set(b.o.id,{k,r:a.r}) } }));
  return m }
// спільні двері, арки й вікна (між кімнатами, на балкон): проєм на стіні, яку приміщення ділить із сусіднім, з'являється і в сусіда (lk — id приміщення-джерела, src — id проєму),
// якщо там свого проєму немає: площа стін сусіда зменшується, на його плані й розгортці він видний, у КП встановлення — один раз
function syncShared(fl){ const add=[]; let ch=0; const rooms=fl.rooms.filter(r=>!place(r).ph&&roomStat(r)), want=new Map();
  const ctr=(r,o,seg,L)=>{ const x0=clampX(offL(o,L,o.w),L,o.w); return {x0,p1:wallXY(seg,x0),p2:wallXY(seg,x0+o.w),m:wallXY(seg,x0+o.w/2)} };
  rooms.forEach(A=>{ const pa=place(A), la=roomStat(A).g.lens;
    (A.ops||[]).filter(o=>!o.lk&&o.w>0&&o.h>0&&pa.segs[o.wall]&&la[o.wall]).forEach(o=>{ const c=ctr(A,o,pa.segs[o.wall],la[o.wall]);
      const T=(wallTh(A,o.wall)||0)+5;
      rooms.forEach(B=>{ if(B===A) return; const pb=place(B), lb=roomStat(B).g.lens;
        pb.segs.forEach(([a,b],j)=>{ if(!lb[j]||overlap(c.p1,c.p2,a,b,T)<o.w*.8) return;
          if((B.ops||[]).some(q=>!q.lk&&q.wall===j&&q.w>0&&Math.hypot(...[0,1].map(k=>ctr(B,q,pb.segs[j],lb[j]).m[k]-c.m[k]))<(o.w+q.w)/2+20+T)) return; // у сусіда вже є свій проєм тут (навіть заміряний трохи інакше)
          const ub=[(b[0]-a[0])/lb[j],(b[1]-a[1])/lb[j]], t=(c.m[0]-a[0])*ub[0]+(c.m[1]-a[1])*ub[1], hp=o.hg==="r"?c.p2:c.p1, op=o.hg==="r"?c.p1:c.p2;
          const v={id:"lk_"+o.id,lk:A.id,src:o.id,type:o.type,wall:j,off:Math.max(0,Math.round(t-o.w/2)),fr:0,w:o.w,h:o.h,sill:o.type==="win"?(o.sill??85):null,...(o.dep>0?{dep:o.dep}:{}),
            ...(o.type==="door"?{hg:(hp[0]-a[0])*ub[0]+(hp[1]-a[1])*ub[1]<=(op[0]-a[0])*ub[0]+(op[1]-a[1])*ub[1]?"l":"r",sw:o.sw==="out"?"in":"out"}:{})};
          if(!want.has(B.id)) want.set(B.id,[]); want.get(B.id).push(v) }) }) }) });
  fl.rooms.forEach(B=>{ const w=want.get(B.id)||[], cur=(B.ops||[]).filter(q=>q.lk), js=x=>JSON.stringify(x);
    if(js(cur)===js(w)) return; const had=new Set(cur.map(q=>q.id)); w.forEach(v=>{ if(!had.has(v.id)) add.push([fl.rooms.find(r=>r.id===v.lk),B]) });
    B.ops=[...(B.ops||[]).filter(q=>!q.lk),...w]; ch++ });
  return {ch,add} }
const lkRoom=o=>o?.lk?FL()?.rooms.find(r=>r.id===o.lk):null;
function exportRooms(){ const multi=P.floors.length>1, out=[];
  P.floors.forEach(f=>syncShared(f));
  P.floors.forEach(f=>{ const pc=ptCalc(f), dk=doorKeys(f); f.rooms.forEach(r=>{ const s=roomStat(r); if(!s) return; const ops=(r.ops||[]).filter(o=>o.w>0&&o.h>0&&o.wall<s.g.lens.length), win=ops.filter(o=>o.type==="win"), dr=ops.filter(o=>o.type==="door");
    const x={id:"pl_"+r.id,plan:1,name:(multi?f.name+" · ":"")+(r.name||"Приміщення"),area:Math.round(s.floor*100)/100,perim:Math.round(s.perim*100)/100,wn:win.length,dn:dr.length,
      pw:s.g.lens.map((L,i)=>({L:L/100,ops:ops.filter(o=>o.wall===i).map(o=>({t:o.type==="win"?"w":o.type==="door"?"d":"a",w:o.w/100,h:o.h/100,...(o.dep>0?{d:o.dep/100}:{}),...(dk.get(o.id)?{dk:dk.get(o.id).k}:{}),...(o.nk?{nk:1}:{}),...(o.lk?{lk:1}:{})}))}))};
    if(r.H>0) x.h=r.H/100; if(r.shape==="rect"){ x.l=r.L/100; x.w=r.W/100 }
    const fe=finExport(r); if(fe) x.fin=fe;
    if(win[0]){ x.ww=win[0].w/100; x.wh=win[0].h/100 } if(dr[0]){ x.dw=dr[0].w/100; x.dh=dr[0].h/100 }
    const o=pc.get(r.id); if(o?.wf) x.wf=o.wf; if(o?.oth.size&&!(r.pts||[]).length) x.oth=[...o.oth.values()].map(v=>({...v}));
    if((r.pts||[]).length&&o){ x.np=1; const tj=ptJobs(o); if(tj.length) x.tj=tj; if(o.oth.size) x.oth=[...o.oth.values()].map(v=>({...v})) }
    out.push(x) }) });
  return out }
const roomKey=r=>r.id||[r.name,r.l,r.w].join("|");
// перший план об'єкта: прямокутні обміри, які вже є (довжина × ширина), стають приміщеннями плану
function newPlan(){ const fl={id:uid(),name:"Поверх 1",rooms:[]}, imp=[]; let x=0;
  for(const m of ctx.site.rooms||[]){ if(m.plan||!(+m.l>0&&+m.w>0)) continue; const L=Math.round(+m.l*100), W=Math.round(+m.w*100), ops=[];
    const put=(n,wall,len,type,w,h)=>{ for(let k=0;k<n;k++) ops.push({id:uid(),wall,type,w,h,off:Math.max(0,Math.round(len*(k+1)/(n+1)-w/2)),sill:type==="win"?85:null}) };
    put(+m.wn||0,1,W,"win",Math.round((+m.ww||1.4)*100),Math.round((+m.wh||1.5)*100)); put(+m.dn||0,3,W,"door",Math.round((+m.dw||0.9)*100),Math.round((+m.dh||2.05)*100));
    fl.rooms.push({id:uid(),name:m.name||"",shape:"rect",L,W,H:Math.round((+m.h||2.7)*100),diag:null,walls:[],x,y:0,rot:0,status:"draft",ops,ph:[],note:""}); x+=L; imp.push(roomKey(m)) }
  return {floors:[fl],imported:imp,upd:Date.now(),by:S.meName||""} }
function newRoom(fl,after){ let x=0,y=0; const ref=after||fl.rooms[fl.rooms.length-1]; if(ref){ const p=place(ref); x=Math.round(p.bb.x2); y=Math.round(p.bb.y1) }
  const H=(after&&after.H)||(fl.rooms.find(r=>r.H>0)||{}).H||null;
  const r={id:uid(),name:"",shape:"rect",L:null,W:null,H,diag:null,walls:[],x,y,rot:0,status:"draft",ops:[],ph:[],note:""};
  fl.rooms.splice(after?fl.rooms.indexOf(after)+1:fl.rooms.length,0,r); return r }
function ptLine(f,r){ if(!(r.pts||[]).length&&!(r.led||[]).length) return ""; const o=ptCalc(f).get(r.id); if(!o) return ""; const a=[]; if(o.e.sock) a.push(`розеток ${o.e.sock}`); if(o.e.sw) a.push(`вимикачів ${o.e.sw}`); if(o.e.light) a.push(`світлових точок ${o.e.light}`); if(o.w.cold+o.w.hot) a.push(`точок води ${o.w.cold+o.w.hot}`); if(o.w.sew) a.push(`каналізації ${o.w.sew}`); if(o.led) a.push(`LED-підсвітка ${f2(o.led)} м`); o.fxn.forEach((q,n)=>a.push(`${n} ${q}`)); return a.length?"; "+a.join(", "):"" }
function summary(){ const L=[ctx.site.name||"Об'єкт"];
  P.floors.forEach(f=>{ L.push("",f.name); f.rooms.forEach(r=>{ const s=roomStat(r); if(!s){ L.push(`${r.name||"Без назви"}: не заміряно`); return }
    L.push(`${r.name||"Без назви"}${r.status==="ok"?"":" (чернетка)"}: підлога ${f2(s.floor)} м², периметр ${f2(s.perim)} м, висота ${fm(r.H)} м, стіни чисто ${f2(s.net)} м²${s.win?`, вікон ${s.win}`:""}${s.door?`, дверей ${s.door}`:""}${s.arch?`, арок ${s.arch}`:""}${s.rev?`, укоси ${f2(s.rev)} м${s.revA?` (${f2(s.revA)} м²)`:""}`:""}${ptLine(f,r)}`) });
    const t=sumRooms(f.rooms); L.push(`Разом ${f.name}: підлога ${f2(t.floor)} м², стіни чисто ${f2(t.net)} м², периметр ${f2(t.perim)} м, укоси ${f2(t.rev)} м`) });
  return L.join("\n") }
/* ---------- план робіт для майстра: PDF окремо електрику й сантехніку ----------
   exp — "e" / "w", поки малюємо сторінки: на схемах лише свої точки й траси (прилади й меблі — для орієнтиру), на розгортках — номери з таблиці */
let exp=null; const expNum=new Map(), EXP_T={e:"Електрика",w:"Сантехніка"};
const expG=t=>{ const g=PT[t]?.g; return g==="e"?"e":g==="w"||g==="s"?"w":"x" }, expShow=p=>{ const g=expG(p.t); return g==="x"||g===exp };
// рядки таблиці приміщення; заодно нумерує точки для розгорток (expNum)
function expRows(r,T,M,E){ const s=roomStat(r); if(!s) return []; const lens=s.g.lens, rows=[], fl=flOf(r), CC=T==="e"&&fl?circuits(fl):null; let k=0;
  const cm=v=>String(Math.round(v)), sd=fr=>fr?"від прав.":"від лів.", pos=(fr,v,c)=>`${cm(v)} ${sd(fr)}${c?" (центр)":""}`, it=(q,j)=>M?.get(q.id+":"+(j??"")), gn=x=>x?.g?.n!=null?String(x.g.n):"";
  const dia=(st,x)=>st==="sew"?String(x?.dia||50):st==="cold"||st==="hot"?"20":"";
  (r.pts||[]).filter(p=>p.wall>=0&&lens[p.wall]&&PT[p.t]).map(p=>{ const L=lens[p.wall], W=fxW(p); return {p,L,x:p.off==null?(L-W)/2:Math.min(Math.max(0,offL(p,L,W)),Math.max(0,L-W))} })
   .sort((a,b)=>a.p.wall-b.p.wall||a.x-b.x).forEach(({p,L,x})=>{ const d=ptDef(p), wl=String(p.wall+1);
    if(d.sz){ const W=fxW(p), all=fxOuts(p,L,lens), outs=all.filter(o=>expG(o.st)===T);
      if(!outs.length&&!(T==="w"&&PT[p.t].g==="f"&&!(d.fx||[]).length)) return; // радіатор без виводів — теж сантехніку
      const e=p.fr?L-x-W:x; expNum.set(p.id,++k);
      rows.push({n:k,nm:`${d.n}${d.vars?" ("+d.vars[d.vk].n.toLowerCase()+")":""}, ${cm(W)}×${cm(fxD(p))}`,w:wl,pos:`край ${pos(p.fr,e,p.c)}`,h:"—",gr:"",q:"1",b:1});
      if(T==="w"&&d.mo){ const hc=all.filter(o=>o.st==="hot"||o.st==="cold"); if(hc.length){ const ox=hc.reduce((a,o)=>a+o.ox,0)/hc.length, sw=hc[0].w; rows.push({n:"",nm:"↳ змішувач: "+MIXO[d.mo].find(o=>o[0]===mixOpt(p))[1]+(d.ask&&p.mx==null?" (не підтверджено!)":""),w:sw!=null?String(sw+1):wl,pos:sw!=null?pos(0,ox):pos(p.fr,p.fr?L-ox:ox),h:cm(hc[0].h),gr:"",q:"1",sub:1}) } }
      outs.forEach(o=>{ const xi=it(p,o.j); expNum.set(p.id+":"+o.j,++k); rows.push({n:k,nm:"↳ "+PT[o.st].n.toLowerCase()+(o.st==="sew"&&xi?.fall!=null?`, перепад ${xi.fall} см`:""),w:o.w!=null?String(o.w+1):wl,pos:o.w!=null?pos(0,o.ox):pos(p.fr,p.fr?L-o.ox:o.ox),h:cm(o.h),gr:T==="e"?gn(xi):dia(o.st,xi),q:"1",sub:1}) }); return }
    if(expG(p.t)!==T) return; expNum.set(p.id,++k); const xi=it(p);
    const blk=p.n>1&&["sock","sockp","sw","appl"].includes(p.t), ctr=p.off==null?L/2:p.off, ed=v=>pos(p.fr,v,0);
    rows.push({n:k,nm:(p.t==="appl"?d.vars[d.vk].n:d.n)+(p.t==="sw"&&CC?" "+keyLab(r,p,0).replace(/·.*/,"")+(swK(p)>1?`, ${swK(p)} кл.`:"")+` · кабель ${cabTxt(swCab(swK(p)))}`:"")+(p.ms?" з датчиком руху":"")+(p.n>1?(p.t==="sock"?` (блок ×${p.n})`:` ×${p.n}`):"")+(LT.includes(p.t)&&CC&&!p.ms?` — ${ctlTxt(CC,r,p.id)}`:""),w:wl,pos:p.off==null?`${cm(L/2)} (центр)`:pos(p.fr,p.off,p.c),h:d.rk?"на всю висоту":cm(p.h??d.h??0),gr:T==="e"?gn(xi):d.rk?"":dia(p.t,xi),q:String(Math.max(1,p.n||1)),b:p.t==="panel"||!!d.rk});
    if(p.t==="sw"&&CC) for(let j=0;j<swK(p);j++){ const e=CC.C.get(p.id+":"+j); rows.push({n:"",nm:`↳ ${keyLab(r,p,j)} вмикає: ${e?.L.length?e.L.map(it=>(it.r!==r?(it.r.name||"Приміщення")+": ":"")+(it.l?"LED "+ledName(it.r,it.l).toLowerCase():PT[it.q.t].n.toLowerCase()+(it.q.g2?(it.s?" (гр. 2)":" (гр. 1)"):""))).join(", "):"нічого"}`,w:wl,pos:"",h:"",gr:"",q:"",sub:1}) }
    if(blk) rows.push({n:"",nm:`↳ це центр блоку; крайні ${p.t==="sw"?"вимикачі":"розетки"}`,w:wl,pos:`${cm(ctr-(p.n-1)*3.55)} і ${cm(ctr+(p.n-1)*3.55)} ${sd(p.fr)}`,h:"",gr:"",q:"",sub:1}) });
  (r.pts||[]).filter(p=>p.wall<0&&PT[p.t]&&expG(p.t)===T).forEach(p=>rows.push({n:++k,nm:PT[p.t].n+(p.ms?" з датчиком руху":"")+(LT.includes(p.t)&&CC&&!p.ms?` — ${ctlTxt(CC,r,p.id)}${p.g2?` і ${ctlTxt(CC,r,p.id+"#2")}, кабель 4×1,5`:""}`:""),w:"стеля",pos:ceilDesc(r,p),h:"",gr:gn(it(p)),q:String(p.n||1)}));
  const gOf=t=>E?.gs.find(g=>g.items.some(x=>x.t===t&&x.r===r));
  if(T==="e") (r.led||[]).forEach(l=>{ const m=ledLen(r,l); if(!(m>0)) return; const P=ledPow(r,l,E?.panel), gL=E?.gs.find(g=>g.items.some(x=>x.l===l));
    rows.push({n:++k,nm:"LED: "+ledName(r,l)+` · ${P.vt} В, ≈ ${P.W} Вт`+(CC?` — ${ctlTxt(CC,r,"led:"+l.id)}`:""),w:l.k==="wall"?String(l.wall+1):"",pos:l.k==="wall"?(l.off==null?"по центру":pos(l.fr,l.off,l.c))+`, h ${cm(l.h??(l.o==="v"?0:(r.H||270)/2))}`:l.k==="fx"?`h ${cm(l.h??5)}`:"",h:"",gr:String(gL?.n??""),q:f2(m/100)+" м"});
    P.fs.forEach((q,j)=>{ const u=P.mode==="fp"?P.units[j]:null; rows.push({n:"",nm:`↳ точка підключення${P.fs.length>1?" "+(j+1):""} (○)`+(u?` + блок ${P.vt} В ${u.ps} Вт${u.n>1?" × "+u.n:""} поруч`:""),w:String(q.w+1),pos:pos(0,q.x),h:cm(q.h),gr:"",q:u?String(u.n):"",sub:1}) });
    if(P.vt==="220") rows.push({n:"",nm:`↳ 220 В без блока: кабель групи до ${P.feeds>1?"кожної точки":"точки підключення"}, шнур із випрямлячем${P.feeds>1?` × ${P.feeds}`:""}`,w:"",pos:"",h:"",gr:"",q:"",sub:1});
    else if(P.mode!=="fp"){ const at=P.at, u=P.units[0], lv=u.lvs.filter(v=>v.L); rows.push({n:"",nm:`↳ блок живлення ${P.vt} В ${u.ps} Вт${u.n>1?" × "+u.n:""}${lv.length?`; ПВС ${lv.map(v=>"2×"+lvTxt(v.sec)+" ≈ "+lvTxt(v.L)+" м").join(", ")}`:""}`,w:at&&!at.panel?String(at.w+1):"",pos:at?.panel?"у щитку":at?pos(0,at.x):"",h:at&&!at.panel?cm(at.h):"",gr:"",q:String(u.n),sub:1}) }
    if(P.feeds>P.fs.length) rows.push({n:"",nm:`↳ ⚠ потрібно ${nTochok(P.feeds)} підключення — місце визначте на об'єкті`,w:"",pos:"",h:"",gr:"",q:"",sub:1}); });
  if(r.wf&&(r.wf==="el")===(T==="e")) rows.push({n:++k,nm:r.wf==="el"?"Тепла підлога електрична":"Тепла підлога водяна",w:"підлога",pos:"без ванни, тумб, шаф",h:"",gr:r.wf==="el"?String(gOf("wf")?.n??""):"",q:f2(wfArea(r).S)+" м²"});
  return rows }
function expSum(T){ const t={sock:0,sw:0,light:0,other:0,cold:0,hot:0,sew:0,cab:0,pipe:0,noCab:0,noPipe:0,led:0,ledN:0,wfe:0,wfw:0}, fx=new Map(), ris=new Set(); let pnl=0;
  P.floors.forEach(f=>{ ptCalc(f).forEach(o=>{ for(const k in o.e) t[k]+=o.e[k]; for(const k in o.w) t[k]+=o.w[k]; t.cab+=o.cab; t.pipe+=o.pipe; t.noCab+=o.noCab; t.noPipe+=o.noPipe; t.led+=o.led||0; t.ledN+=o.ledN||0; if(o.wf) t[o.wf.k==="el"?"wfe":"wfw"]+=o.wf.S; o.fxn.forEach((q,n)=>fx.set(n,(fx.get(n)||0)+q)) });
    f.rooms.forEach(r=>(r.pts||[]).forEach(p=>{ if(p.t==="panel") pnl++; if(PT[p.t]?.rk) ris.add({riser:"стояк води (Х+Г)",rcold:"ввід холодної води",rhot:"стояк гарячої",rsew:"стояк каналізації"}[p.t]||PT[p.t].n) })) });
  const L=[];
  if(T==="e"){ L.push(["Розетки",t.sock],["Вимикачі",t.sw],["Світлові точки",t.light]); if(t.other) L.push(["Коробки, вентилятори",t.other]); L.push(["Кабель ≈",t.cab?f2(t.cab)+" м":"—"],["Електрощиток",pnl?"на плані":"не вказано"]);
    if(t.led) L.push(["LED-стрічка",f2(t.led)+" м"],["Блоки живлення",t.ledN+" шт"]); if(t.wfe) L.push(["Тепла підлога електрична",f2(t.wfe)+" м²"]) }
  else{ L.push(["Точки холодної / гарячої води",t.cold+" / "+t.hot],["Точки каналізації",t.sew],["Труби ≈",t.pipe?f2(t.pipe)+" м":"—"],["Стояки й вводи",[...ris].join(", ")||"не вказано"]);
    const fw=new Map(); P.floors.forEach(f=>f.rooms.forEach(r=>(r.pts||[]).forEach(p=>{ const d=ptDef(p); if(PT[p.t]?.g!=="f"||!d) return; if((d.fx||[]).length&&!d.fx.some(x=>expG(x[0])==="w")) return;
      const n=d.n+(d.vars?" ("+d.vars[d.vk].n.toLowerCase()+")":""); fw.set(n,(fw.get(n)||0)+1) }))); fw.forEach((q,n)=>L.push([n,q+" шт"])); if(t.wfw) L.push(["Тепла підлога водяна",f2(t.wfw)+" м²"]) }
  return L }
const EXP_CSS=()=>{ const V={bg:"#fff",card:"#fff",text:"#16181d",muted:"#6b7280",line:"#e5e7eb",accent:"#0f766e","accent-ink":"#fff",warn:"#b45309","warn-bg":"#fef3c7",bad:"#b91c1c"};
  return CSS.replace(/var\(--([a-z-]+)\)/g,(m,k)=>V[k]||"#000") };
// вкладений малюнок: без власних розмірів і класів, тільки позиція й розмір на сторінці
const nest=(svg,x,y,w,h)=>svg.replace(/^<svg([^>]*)>/,(m,a)=>`<svg${a.replace(/\s(id|class|style)="[^"]*"/g,"")} x="${x}" y="${y}" width="${w}" height="${h}">`);
const vbAsp=svg=>{ const m=/viewBox="([^"]+)"/.exec(svg); if(!m) return 1; const v=m[1].trim().split(/\s+/).map(Number); return v[3]/v[2] };
function expPages(T){ const PW=1240, PH=1754, M=64, FS=21, RH=36, top=M+56, bot=PH-M-30, pages=[]; let cur=null, y=0;
  const tx=(x,yy,str,o={})=>`<text x="${x}" y="${yy}" font-size="${o.fs||FS}"${o.b?` font-weight="700"`:""} fill="${o.c||"#16181d"}"${o.a?` text-anchor="${o.a}"`:""}>${esc(String(str??""))}</text>`;
  const cut=(str,px,fs)=>{ str=String(str??""); const n=Math.floor(px/((fs||FS)*.55)); return str.length>n?str.slice(0,Math.max(1,n-1))+"…":str };
  const np=()=>{ cur=[]; pages.push(cur); y=top }, need=h=>{ if(!cur||y+h>bot) np() }, put=svg=>cur.push(svg);
  const COL=[[M,40,"№"],[M+50,440,"Що"],[M+500,70,"Стіна"],[M+580,270,"Від кута, см"],[M+860,110,"Висота, см"],[M+980,60,T==="e"?"Гр.":"Ø"],[PW-M,0,"К-сть"]];
  const thead=()=>{ need(RH*2); put(`<rect x="${M-6}" y="${y}" width="${PW-2*M+12}" height="${RH}" fill="#eef0f3"/>`+COL.map(([x,,t],i)=>tx(i===6?x-4:x,y+RH-11,t,{b:1,fs:FS-2,a:i===6?"end":null})).join("")); y+=RH };
  const row=rw=>{ if(!cur||y+RH>bot){ np(); thead() } const f=rw.sub?FS-2:FS, c=rw.sub?"#374151":"#16181d";
    put(tx(COL[0][0],y+RH-11,rw.n,{fs:f,b:1,c})+tx(COL[1][0]+(rw.sub?18:0),y+RH-11,cut(rw.nm,COL[1][1]-(rw.sub?18:0),f),{fs:f,b:rw.b,c})+tx(COL[2][0],y+RH-11,rw.w,{fs:f,c})+tx(COL[3][0],y+RH-11,cut(rw.pos,COL[3][1],f),{fs:f,c})+tx(COL[4][0],y+RH-11,rw.h,{fs:f,c})+tx(COL[5][0],y+RH-11,rw.gr??"",{fs:f,c})+tx(PW-M-4,y+RH-11,rw.q,{fs:f,c,a:"end"})
      +`<line x1="${M-6}" y1="${y+RH}" x2="${PW-M+6}" y2="${y+RH}" stroke="#e5e7eb" stroke-width="1"/>`); y+=RH };
  // перша сторінка: заголовок, підсумок, плани поверхів
  np(); y=M+10;
  put(tx(M,y+44,`План робіт: ${EXP_T[T].toLowerCase()}`,{fs:44,b:1})+tx(M,y+90,ctx.site.name||"Об'єкт",{fs:30})+tx(M,y+128,`${new Date().toLocaleDateString("uk-UA")}${S.meName?" · склав "+S.meName:""}`,{fs:FS,c:"#6b7280"})); y+=150;
  put(tx(M,y+26,"Відстані — в см від кута стіни (лівий і правий — стоячи в кімнаті обличчям до стіни), висота — від підлоги.",{fs:FS-2,c:"#6b7280"})
    +tx(M,y+54,T==="e"?"Траси на плані — від електрощитка, жовтим пунктиром. Номери на розгортках стін — як у таблиці.":"Траси: синя — холодна, червона — гаряча, коричнева — каналізація. Номери на розгортках стін — як у таблиці.",{fs:FS-2,c:"#6b7280"})); y+=76;
  const sm=expSum(T); put(sm.map(([k,v],i)=>{ const cy=y+i*RH+RH-10; return tx(M,cy,cut(k,560),{c:"#374151"})+tx(M+580,cy,cut(v,PW-2*M-580),{b:1})+`<line x1="${M}" y1="${y+(i+1)*RH}" x2="${PW-M}" y2="${y+(i+1)*RH}" stroke="#f0f1f3"/>` }).join("")); y+=sm.length*RH+24;
  const wrap=(str,px,fs)=>{ const n=Math.floor(px/((fs||FS)*.55)), out=[]; let line=""; String(str).split(" ").forEach(wd=>{ if((line+" "+wd).trim().length>n&&line){ out.push(line); line=wd } else line=(line+" "+wd).trim() }); if(line) out.push(line); return out };
  const rules=T==="e"?["Відстані й висоти розеток, вимикачів, датчиків — до їхнього центру; у блоці з кількох — до центру блоку (рамка: 1 пост ≈ 8,5 см, кожен наступний + 7,1 см).","Кабель: світло — 3×1,5, розетки — 3×2,5, окремі й довгі лінії — переріз як у таблиці щитка (не менше!).","Траси: горизонтально — 15 см від стелі (або в підлозі в гофрі), до точки — строго вертикально.","Санвузол: розетки й вимикачі — не ближче 60 см від ванни й душу, лінії — через диф. автомат 30 мА."]
    :["Гаряча — ліворуч, холодна — праворуч, між виводами 15 см.",`Вода: ${P.wt==="col"?"колекторна схема — кожна точка окремою трубою від колектора":"трійникова схема — магістраль від стояка з відводами до точок"}, труба Ø20.`,"Каналізація: Ø50 — ухил 3 см на 1 м; унітаз — Ø110 прямо до стояка, 2 см на 1 м."];
  need(60+rules.length*30); put(tx(M,y+26,"Правила",{b:1})+rules.map((t,i)=>tx(M,y+58+i*30,"• "+t,{fs:FS-1})).join("")); y+=60+rules.length*30;
  const wl=P.floors.flatMap(f=>ruleWarn(f)).filter(x=>(x.tr||(x.k==="w"?"w":"e"))===T);
  if(wl.length){ need(80); put(tx(M,y+26,"Перевірте",{b:1,c:"#b45309"})); y+=38; wl.forEach(x=>{ const ls=wrap("• "+(x.r?(x.r.name||"Приміщення")+": ":"")+x.t,PW-2*M,FS-2).slice(0,3); need(ls.length*28+6); put(ls.map((l,i)=>tx(M+(i?18:0),y+22+i*28,l,{fs:FS-2,c:"#92400e"})).join("")); y+=ls.length*28+6 }); y+=14 }
  P.floors.forEach(f=>{ if(!f.rooms.some(r=>roomStat(r))) return; const sv=planSVG(f), w=PW-2*M, h=Math.min(Math.round(w*vbAsp(sv)),820);
    need(h+50); put(tx(M,y+30,P.floors.length>1?f.name:"План",{b:1,fs:24})+nest(sv,M,y+42,w,h)); y+=h+60 });
  // приміщення: схема з номерами стін, розгортки стін зі своїми точками, таблиця
  // щиток: групи, автомати, кабель, склад — для електрика
  if(T==="e") P.floors.forEach(f=>{ const E=elDesign(f); if(!E.gs.length) return; np();
    put(tx(M,y+34,"Щиток"+(P.floors.length>1?" · "+f.name:""),{fs:32,b:1})+tx(M,y+68,E.panel?`${E.panel.r.name||"Приміщення"}, стіна ${E.panel.q.wall+1}, висота ${fm(E.panel.h)} м · ${E.ph3?"3 фази":"1 фаза"}, ввід ${E.ph3?"3P":"2P"} C${E.inA} · розрахункова ${f2(E.Pc)} кВт`:"Щиток ще не поставлено на плані",{c:"#6b7280"})); y+=86;
    const GC=[[M,40,"№"],[M+46,320,"Група"],[M+372,270,"Приміщення"],[M+648,250,"Автомат"],[M+890,90,"Кабель"],[M+980,70,"м"],[PW-M,0,"кВт"]];
    const gh=()=>{ put(`<rect x="${M-6}" y="${y}" width="${PW-2*M+12}" height="${RH}" fill="#eef0f3"/>`+GC.map(([x,,t],i)=>tx(i===6?x-4:x,y+RH-11,t,{b:1,fs:FS-2,a:i===6?"end":null})).join("")); y+=RH }; gh();
    E.gs.forEach(g=>{ if(y+RH>bot){ np(); gh() } put(tx(GC[0][0],y+RH-11,g.n,{b:1})+tx(GC[1][0],y+RH-11,cut(g.nm+(g.bk&&(E.S.inv||E.S.gen)?" · резерв":"")+(g.L?" · L"+g.L:""),GC[1][1]),{b:1})+tx(GC[2][0],y+RH-11,cut(g.where,GC[2][1]))+tx(GC[3][0],y+RH-11,cut(grpBr(g),GC[3][1]))+tx(GC[4][0],y+RH-11,grpCab(g))+tx(GC[5][0],y+RH-11,g.len?f2(g.len):"—")+tx(PW-M-4,y+RH-11,f2(g.kw),{a:"end"})+`<line x1="${M-6}" y1="${y+RH}" x2="${PW-M+6}" y2="${y+RH}" stroke="#e5e7eb"/>`); y+=RH });
    y+=24; need(RH*3); put(tx(M,y+26,"Склад щитка",{b:1,fs:24})); y+=40;
    devList(E).forEach(([n,q])=>{ need(RH); put(tx(M,y+RH-11,cut(n,PW-2*M-120))+tx(PW-M-4,y+RH-11,q,{b:1,a:"end"})+`<line x1="${M}" y1="${y+RH}" x2="${PW-M}" y2="${y+RH}" stroke="#f0f1f3"/>`); y+=RH }) });
  P.floors.forEach(f=>{ const F=flItems(f), E=elDesign(f,F); wtDesign(f,F); const MI=new Map(F.it.filter(x=>x.q).map(x=>[x.q.id+":"+(x.j??""),x])); f.rooms.forEach(r=>{ expNum.clear(); const rows=expRows(r,T,MI,E); if(!rows.length) return; const s=roomStat(r);
    np(); put(tx(M,y+34,(P.floors.length>1?f.name+" · ":"")+(r.name||"Приміщення"),{fs:32,b:1})
      +tx(M,y+68,`${r.shape==="rect"?fm(r.L)+" × "+fm(r.W)+" м, ":""}підлога ${f2(s.floor)} м², висота ${fm(r.H||270)} м`,{c:"#6b7280"})); y+=84;
    if(r.note){ put(tx(M,y+24,cut("Примітка: "+r.note,PW-2*M),{fs:FS-1,c:"#374151"})); y+=34 }
    const sk=roomSVG(r), sw=520, sh=Math.min(Math.round(sw*vbAsp(sk)),420); put(nest(sk,M,y,sw,sh));
    const cl=rows.filter(x=>x.w==="стеля"||x.w==="підлога"||x.w===""); if(cl.length) put(tx(M+560,y+30,"Стеля, підлога, підсвітка:",{b:1,fs:FS})+(()=>{ let yy=y+66, o=""; cl.slice(0,8).forEach(x=>{ o+=tx(M+560,yy,cut(`${x.n}. ${x.nm} — ${x.q}`,PW-2*M-560),{fs:FS-1}); yy+=30; if(x.pos){ o+=tx(M+590,yy,cut(x.pos,PW-2*M-590),{fs:FS-4}); yy+=28 } }); return o })());
    y+=sh+20;
    const ws=[...new Set(rows.map(x=>+x.w).filter(v=>v>0))].sort((a,b)=>a-b); for(let i=0;i<ws.length;i+=2){ const pair=ws.slice(i,i+2).map(n=>{ const e=elevSVG(r,n-1); return {n,e,h:Math.min(Math.round(540*vbAsp(e)),400)} }), h=Math.max(...pair.map(x=>x.h));
      need(h+44); put(pair.map((x,j)=>tx(M+j*572,y+26,`Стіна ${x.n} · ${fm(s.g.lens[x.n-1])} м`,{b:1})+nest(x.e,M+j*572,y+36,540,x.h)).join("")); y+=h+50 }
    need(RH*3); thead(); rows.forEach(row) }) });
  const N=pages.length, css=EXP_CSS(), who=`${ctx.site.name||"Об'єкт"} · ${EXP_T[T].toLowerCase()}`;
  return pages.map((pg,i)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}" viewBox="0 0 ${PW} ${PH}" style="font-family:Roboto,'Segoe UI',Arial,sans-serif"><style>${css}</style><rect width="${PW}" height="${PH}" fill="#fff"/>`
    +(i?tx(M,M+18,cut(who,800),{fs:FS-3,c:"#6b7280"})+`<line x1="${M}" y1="${M+32}" x2="${PW-M}" y2="${M+32}" stroke="#e5e7eb"/>`:"")+tx(PW-M,PH-M+6,`стор. ${i+1} з ${N}`,{fs:FS-3,c:"#6b7280",a:"end"})+pg.join("")+"</svg>") }
// сторінки → JPEG → PDF (без бібліотек: кожна сторінка — одна картинка A4)
async function svgJpeg(svg,W,H,k){ const url=URL.createObjectURL(new Blob([svg],{type:"image/svg+xml"})), img=new Image();
  try{ await new Promise((ok,no)=>{ img.onload=ok; img.onerror=()=>no(new Error("svg")); img.src=url }); const c=document.createElement("canvas"); c.width=Math.round(W*k); c.height=Math.round(H*k);
    const g=c.getContext("2d"); g.fillStyle="#fff"; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0,c.width,c.height);
    const b=await new Promise(ok=>c.toBlob(ok,"image/jpeg",.86)); return {w:c.width,h:c.height,d:new Uint8Array(await b.arrayBuffer()),b} } finally{ URL.revokeObjectURL(url) } }
function pdfOf(pages){ const en=new TextEncoder(), parts=[], off=[]; let len=0; const put=x=>{ const u=typeof x==="string"?en.encode(x):x; parts.push(u); len+=u.length };
  const obj=(i,f)=>{ off[i]=len; put(i+" 0 obj\n"); f(); put("\nendobj\n") }, W=595.28, H=841.89, n=pages.length;
  put("%PDF-1.4\n%âãÏÓ\n"); obj(1,()=>put("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2,()=>put(`<< /Type /Pages /Kids [${pages.map((_,k)=>`${3+3*k} 0 R`).join(" ")}] /Count ${n} >>`));
  pages.forEach((p,k)=>{ const cs=`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(3+3*k,()=>put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${5+3*k} 0 R >> >> /Contents ${4+3*k} 0 R >>`));
    obj(4+3*k,()=>put(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(5+3*k,()=>{ put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.d.length} >>\nstream\n`); put(p.d); put("\nendstream") }) });
  const N=3+3*n, xr=len; let x=`xref\n0 ${N}\n0000000000 65535 f \n`; for(let i=1;i<N;i++) x+=String(off[i]).padStart(10,"0")+" 00000 n \n";
  put(x+`trailer\n<< /Size ${N} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`); return new Blob(parts,{type:"application/pdf"}) }
async function exportFor(T){ const keep={lay,openPt,openEd,openLed,actW,sel,pickW}; let svgs;
  try{ exp=T; lay={e:1,w:1,r:1,h:1,m:1,v:0,l:T==="e"?1:0}; openPt=openEd=openLed=actW=sel=pickW=null; svgs=expPages(T) }
  finally{ exp=null; expNum.clear(); ({lay,openPt,openEd,openLed,actW,sel,pickW}=keep) }
  const imgs=[]; for(const sv of svgs) imgs.push(await svgJpeg(sv,1240,1754,1.5));
  const nm=`План робіт - ${EXP_T[T]} - ${(ctx.site.name||"обʼєкт").replace(/[\\/:*?"<>|#&']/g," ").replace(/\s+/g," ").trim()}.pdf`;
  return {file:new File([pdfOf(imgs)],nm,{type:"application/pdf"}),imgs} }
function showExport(T,res){ const urls=res.imgs.map(p=>URL.createObjectURL(p.b)), ov=document.createElement("div"); ov.className="pl-xov"; ov.dataset.bk="1";
  const canShare=!!(navigator.canShare&&navigator.canShare({files:[res.file]}));
  ov.innerHTML=`<div class="pl-xbar">${canShare?`<button class="pl-b pl-pri" data-x="share">📤 Надіслати ${T==="e"?"електрику":"сантехніку"}</button>`:""}<button class="pl-b${canShare?"":" pl-pri"}" data-x="save">⬇️ Зберегти PDF</button><button class="pl-b" data-x="close">Закрити</button></div>
   <div class="pl-xnm">${esc(res.file.name)} · ${res.imgs.length} стор.</div>${urls.map(u=>`<img src="${u}" alt="Сторінка плану робіт">`).join("")}`;
  const done=()=>{ urls.forEach(u=>URL.revokeObjectURL(u)); ov.remove() }; ov._close=done;
  ov.onclick=async ev=>{ const x=ev.target.closest("[data-x]"); if(!x) return; const a=x.dataset.x;
    if(a==="close"){ done(); return }
    if(a==="share"){ try{ await navigator.share({files:[res.file],title:res.file.name}) }catch(e){ if(e?.name!=="AbortError") toast("Не вдалося надіслати — збережіть PDF і надішліть файлом") } return }
    const u=URL.createObjectURL(res.file), l=document.createElement("a"); l.href=u; l.download=res.file.name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(()=>URL.revokeObjectURL(u),4000); toast("⬇️ PDF збережено в завантаження") };
  document.body.appendChild(ov) }
function undoToast(msg,fn){ const t=$p("#plToast"); t.innerHTML=`<span>${esc(msg)}</span><button class="pl-b pl-pri" data-a="undo">Повернути</button>`; t.hidden=false; undoFn=fn; clearTimeout(undoT); undoT=setTimeout(()=>{ t.hidden=true; undoFn=null },6500) }
function fillPhotos(){ root?.querySelectorAll("img[data-ph]").forEach(async img=>{ const id=img.dataset.ph;
  if(!PH[id]&&S.db){ try{ const d=await S.db.doc(ctx.phCol+"/"+id).get(); const v=d.exists?d.data().d:null; if(typeof v==="string"&&v.startsWith("data:image/")) PH[id]=v }catch(_){} }
  if(PH[id]) img.src=PH[id] }) }
async function compress(file){ const url=URL.createObjectURL(file);
  try{ const img=await new Promise((ok,bad)=>{ const i=new Image(); i.onload=()=>ok(i); i.onerror=bad; i.src=url }); let max=1280,q=.62,d="";
    for(let k=0;k<6;k++){ const sc=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight)), c=document.createElement("canvas"); c.width=Math.round(img.naturalWidth*sc); c.height=Math.round(img.naturalHeight*sc); c.getContext("2d").drawImage(img,0,0,c.width,c.height); d=c.toDataURL("image/jpeg",q); if(d.length<220000) return d; max*=.8; q=Math.max(.35,q-.07) }
    return d.length<400000?d:null }finally{ URL.revokeObjectURL(url) } }
// крок «Назад» телефона: у приміщенні — повернутись до плану (порожній маркер, який застосунок вміє закривати)
function lastDep(type,r,skip){ const all=[...(r.ops||[]),...P.floors.flatMap(f=>f.rooms).filter(x=>x!==r).flatMap(x=>x.ops||[])].filter(o=>o!==skip&&o.dep>0); const same=all.filter(o=>o.type===type); return (same[same.length-1]||all[all.length-1]||{}).dep||null }
function goRoom(id){ rid=id; openEd=null; openPt=null; openLed=null; ledPick=0; pickW=null; actW=null; view="room"; if(!roomBk){ roomBk=document.createElement("div"); roomBk.dataset.bk="1"; roomBk.style.display="none"; roomBk._close=()=>{ roomBk=null; view="plan"; openEd=null; render() }; document.body.appendChild(roomBk) } render(); root.scrollTop=0 }
function goPlan(){ view="plan"; openEd=null; if(roomBk){ const b=roomBk; roomBk=null; b.remove() } render(); root.scrollTop=0 }
function close(){ save(); if(roomBk){ const b=roomBk; roomBk=null; b.remove() } const r=root; root=null; document.removeEventListener("pointerdown",onDown); document.removeEventListener("visibilitychange",onVis);
  if(r?.isConnected) r.remove(); const cb=ctx.onRooms; if(P&&cb) try{ cb(exportRooms(),P.imported||[]) }catch(e){ console.warn(e) } }
const onVis=()=>{ if(document.visibilityState==="hidden") save() };

/* ---------- події ---------- */
async function onClick(e){ const b=e.target.closest("[data-a]"); if(!b||!root?.contains(b)) return; const a=b.dataset.a, fl=FL(), r=RM();
  switch(a){
  case "back": if(view!=="plan") goPlan(); else close(); break;
  case "goPanel": openG=null; if(view==="room"){ openPt=null } view="panel"; if(!roomBk){ roomBk=document.createElement("div"); roomBk.dataset.bk="1"; roomBk.style.display="none"; roomBk._close=()=>{ roomBk=null; view="plan"; openEd=null; render() }; document.body.appendChild(roomBk) } render(); root.scrollTop=0; break;
  case "wtSch": P.wt=b.dataset.v==="col"?"col":"tee"; touch(); render(); break;
  case "vtSch": P.vt=b.dataset.v==="rad"?"rad":"trunk"; touch(); render(); break;
  case "elSet":{ P.el=P.el||{}; const k=b.dataset.k, v=b.dataset.v; if(v==="") delete P.el[k]; else P.el[k]=k==="ph"?+v:v; touch(); render(); break }
  case "elTog":{ P.el=P.el||{}; const k=b.dataset.k; P.el[k]=!P.el[k]; if(!P.el[k]) delete P.el[k]; touch(); render(); break }
  case "elG": openG=openG===b.dataset.key?null:b.dataset.key; render(); break;
  case "elGa":{ P.el=P.el||{}; P.el.go=P.el.go||{}; const o={...(P.el.go[openG]||{})}; if(b.dataset.v) o.a=+b.dataset.v; else delete o.a; if(Object.keys(o).length) P.el.go[openG]=o; else delete P.el.go[openG]; touch(); render(); break }
  case "elGp":{ P.el=P.el||{}; P.el.go=P.el.go||{}; const o={...(P.el.go[openG]||{})}; if(b.dataset.v) o.pr=b.dataset.v; else delete o.pr; if(Object.keys(o).length) P.el.go[openG]=o; else delete P.el.go[openG]; touch(); render(); break }
  case "elGall":{ const v=b.dataset.v; P.el=P.el||{}; if(!v){ delete P.el.ga; openG=null; touch(); render(); break } const GA=P.el.ga=P.el.ga||{}, E=elDesign(fl);
    E.gs.filter(g=>v==="L"?g.k==="L":"SKW".includes(g.k)).forEach(g=>g.rooms.forEach(r=>{ const k=(v==="L"?"L":isWet(r)?"W":isKitchen(r)?"K":"S")+":"+r.id; GA[k]="g"+uid() }));
    openG=null; touch(); render(); break }
  case "elGs": case "elGm": case "elGj": case "elGr":{ const E=elDesign(fl), g=E.gs.find(x=>x.key===openG); if(!g) break; P.el=P.el||{}; const GA=P.el.ga=P.el.ga||{}, nt=()=>"g"+uid();
    const units=G=>[...new Set(G.items.map(x=>x.q&&GA["p:"+x.q.id+(x.j!=null?":"+x.j:"")]?"p:"+x.q.id+(x.j!=null?":"+x.j:""):(G.k==="L"?"L":isWet(x.r)?"W":isKitchen(x.r)?"K":"S")+":"+x.r.id))];
    const freeze=G=>{ if(G.tag) return G.tag; const t=nt(); units(G).forEach(u=>{ GA[u]=t }); return t };
    if(a==="elGs"){ const t=freeze(g); GA[b.dataset.u]=nt(); openG="T:"+t }
    else if(a==="elGm"){ const to=E.gs.find(x=>x.key===b.dataset.to); if(!to) break; const t=freeze(to); freeze(g); GA[b.dataset.u]=t; openG="T:"+t }
    else if(a==="elGj"){ const to=E.gs.find(x=>x.key===b.dataset.to); if(!to) break; const t=freeze(to); units(g).forEach(u=>{ GA[u]=t }); openG="T:"+t }
    else{ units(g).forEach(u=>{ delete GA[u] }); if(g.tag) Object.keys(GA).forEach(k=>{ if(GA[k]===g.tag) delete GA[k] }); openG=null }
    if(!Object.keys(GA).length) delete P.el.ga; touch(); render(); break }
  case "elGb":{ const g=elDesign(fl).gs.find(x=>x.key===openG); if(!g) return; P.el=P.el||{}; P.el.bg=P.el.bg||{}; P.el.bg[openG]=g.bk?0:1; touch(); render(); break }
  case "elCx": P.el=P.el||{}; (P.el.cx=P.el.cx||[]).push({id:uid(),n:"",q:1,m:1}); touch(); render(); setTimeout(()=>{ const l=root.querySelectorAll('[data-cx$=":n"]'); l[l.length-1]?.focus() },60); break;
  case "elCxDel": P.el.cx.splice(+b.dataset.i,1); touch(); render(); break;
  case "fix":{ const f=b.dataset.f, x=fl.rooms.find(q=>q.id===b.dataset.rid)||r;
    if(f==="fixPanel"){ const pr=autoPanel(fl); touch(); if(view==="room") updLive(); else render(); if(pr) toast(`Щиток поставлено: ${pr.name||"приміщення"} — перевірте місце`,3500); break }
    if(!x) return;
    if(f==="editLed"){ if(view!=="room"||rid!==x.id) goRoom(x.id); const l=(x.led||[]).find(q=>q.id===b.dataset.id); if(l){ openLed=l.id; openPt=null; openEd=null; pickW=null; const fd=ledFeed(x,l); if(fd) actW=fd.w; updLive(); setTimeout(()=>$p("#plLED .pl-oped")?.scrollIntoView({behavior:"smooth",block:"center"}),80) } break }
    if(f==="editPt"){ if(view!=="room"||rid!==x.id) goRoom(x.id); const p=(x.pts||[]).find(q=>q.id===b.dataset.id); if(p){ openPt=p.id; pickW=null; openEd=null; if(p.wall>=0) actW=p.wall; updLive(); setTimeout(()=>$p(".pl-oped")?.scrollIntoView({behavior:"smooth",block:"center"}),80) } break }
    if(f==="fixLamp") (x.pts=x.pts||[]).push({id:uid(),t:"lamp",wall:-1,n:1});
    if(f==="fixSw") (x.pts=x.pts||[]).push(autoSw(x));
    if(f==="fixFan") (x.pts=x.pts||[]).push({id:uid(),t:"fan",wall:0,off:20,fr:0,h:220,n:1});
    touch(); if(view==="room") updLive(); else render(); toast("Додано — за потреби поправте місце"); break }
  case "retry": load(); break;
  case "floor": fid=b.dataset.id; sel=null; render(); break;
  case "addFl": addFl=!addFl; render(); break;
  case "addFloor":{ const f={id:uid(),name:"Поверх "+(P.floors.length+1),rooms:[]}; if(b.dataset.copy) f.rooms=fl.rooms.map(x=>({id:uid(),name:x.name,shape:x.shape,L:x.L,W:x.W,H:x.H,diag:null,walls:clone(x.walls||[]),x:x.x,y:x.y,rot:x.rot,status:"draft",ops:[],ph:[],note:""}));
    P.floors.push(f); addFl=false; fid=f.id; sel=null; touch(); render(); break }
  case "delFloor":{ if(P.floors.length<2) return; const i=P.floors.indexOf(fl), cp=clone(fl); P.floors.splice(i,1); fid=P.floors[Math.max(0,i-1)].id; touch(); render(); undoToast(`${cp.name} видалено`,()=>{ P.floors.splice(i,0,cp); fid=cp.id; touch(); render() }); break }
  case "addRoom":{ const x=newRoom(fl); touch(); goRoom(x.id); setTimeout(()=>$p('[data-f="name"]')?.focus(),60); break }
  case "nextRoom":{ const x=newRoom(fl,r); touch(); rid=x.id; openEd=null; openPt=null; openLed=null; ledPick=0; pickW=null; actW=null; render(); root.scrollTop=0; setTimeout(()=>$p('[data-f="name"]')?.focus(),60); break }
  case "openRoom": goRoom(b.dataset.id); break;
  case "swKk":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; const v=+b.dataset.v; if(v>1) p.kk=v; else delete p.kk; touch(); updLive(); break }
  case "swSet":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; const id=b.dataset.id, rr=fl.rooms.find(x=>x.id===b.dataset.rid)||r, f=b.dataset.s?"sw2":"sw";
    const o=id.startsWith("led:")?(rr.led||[]).find(l=>l.id===id.slice(4)):(rr.pts||[]).find(q=>q.id===id); if(!o) break;
    if(b.dataset.k==="x") delete o[f]; else o[f]=p.id+":"+b.dataset.k; touch(); updLive(); break }
  case "ltSw":{ const o=b.closest("#plLED")?(r.led||[]).find(x=>x.id===openLed):(r.pts||[]).find(x=>x.id===openPt); if(!o) break; o[b.dataset.s?"sw2":"sw"]=b.dataset.v; touch(); updLive(); break }
  case "ltSwO": ltOther=1; updLive(); break;
  case "ltG2":{ const o=(r.pts||[]).find(x=>x.id===openPt); if(!o) break; if(o.g2){ delete o.g2; delete o.sw2 } else o.g2=1; touch(); updLive(); break }
  case "ptMs":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; if(p.ms) delete p.ms; else p.ms=1; touch(); updLive(); break }
  case "motCtl":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; const all=(r.pts||[]).filter(q=>["lamp","spot","sconce"].includes(q.t)&&!q.ms).map(q=>q.id), cur=new Set(p.ctl||all), id=b.dataset.id; if(cur.has(id)) cur.delete(id); else cur.add(id); const l=all.filter(x=>cur.has(x)); if(l.length===all.length) delete p.ctl; else p.ctl=l; touch(); updLive(); break }
  case "grpAll": grpAll=+b.dataset.v?1:0; updLive(); break;
  case "ioClr":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; const old=p.io; delete p.io; touch(); updLive(); undoToast("Світильники вирівняно",()=>{ p.io=old; touch(); updLive() }); break }
  case "ceilM":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; p.cm=b.dataset.v; delete p.gx; delete p.gy; delete p.io; touch(); updLive(); break }
  case "ceilWa":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; p.ca=+b.dataset.v; delete p.da; if(p.cb===p.ca) delete p.cb; touch(); updLive(); break }
  case "ceilWb":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) break; p.cb=+b.dataset.v; delete p.db; touch(); updLive(); break }
  case "dkTo": dockTo=dockTo===b.dataset.id?null:b.dataset.id; render(); break;
  case "dkAl": dockAl=b.dataset.v; render(); break;
  case "dkSide":{ const x=fl.rooms.find(q=>q.id===sel), o=fl.rooms.find(q=>q.id===dockTo); if(!x||!o) break; dock(x,o,b.dataset.v,dockAl); touch(); render(); toast(`«${x.name||"Приміщення"}» ${({l:"ліворуч від",r:"праворуч від",t:"вище за",b:"нижче за"})[b.dataset.v]} «${o.name||"сусіда"}»`,2500); break }
  case "nudge":{ const x=fl.rooms.find(q=>q.id===sel); if(!x) break; const v=b.dataset.v; x.x=(x.x||0)+(v==="l"?-nudge:v==="r"?nudge:0); x.y=(x.y||0)+(v==="t"?-nudge:v==="b"?nudge:0); touch(); render(); break }
  case "nudgeS": nudge=+b.dataset.v||10; render(); break;
  case "rotRoom":{ const x=fl.rooms.find(q=>q.id===sel); if(x){ x.rot=((x.rot||0)+1)%4; touch(); render() } break }
  case "delRoom":{ const x=r||fl.rooms.find(q=>q.id===sel); if(!x) return; const i=fl.rooms.indexOf(x), cp=clone(x); fl.rooms.splice(i,1); sel=null; touch(); if(view==="room") goPlan(); else render(); undoToast(`${cp.name||"Приміщення"} видалено`,()=>{ fl.rooms.splice(i,0,cp); touch(); render() }); break }
  case "nm":{ const n=b.dataset.v, same=fl.rooms.filter(q=>q!==r&&((q.name||"")===n||(q.name||"").startsWith(n+" "))).length; r.name=same?n+" "+(same+1):n; touch(); const ni=$p('[data-f="name"]'); if(ni) ni.value=r.name; break }
  case "shape":{ const v=b.dataset.v; if(v===r.shape) return;
    if(v==="poly"&&!(r.walls&&r.walls.length>=3)) r.walls=r.L&&r.W?[r.L,r.W,r.L,r.W].map(l=>({len:l,turn:"R"})):[1,2,3,4].map(()=>({len:null,turn:"R"}));
    if(v==="rect"&&r.shape==="poly"&&r.walls?.length===4&&!r.L){ r.L=r.walls[0].len; r.W=r.walls[1].len }
    r.shape=v; openEd=null; touch(); render(); break }
  case "status": r.status=b.dataset.v; touch(); render(); break;
  case "turn":{ const w=r.walls[+b.dataset.i]; w.turn=w.turn==="L"?"R":"L"; touch(); b.textContent=cornerTxt(w); b.classList.toggle("on",w.turn==="L"); updLive(); break }
  case "addWall": r.walls.push({len:null,turn:"R"}); touch(); render(); setTimeout(()=>{ const l=root.querySelectorAll("[data-wl]"); l[l.length-1]?.focus() },60); break;
  case "delWall": r.walls.pop(); r.ops=r.ops.filter(x=>x.wall<r.walls.length); r.pts=(r.pts||[]).filter(x=>x.wall<r.walls.length); if(r.led) r.led=r.led.filter(l=>l.k!=="wall"||l.wall<r.walls.length).map(l=>l.w?{...l,w:l.w.filter(i=>i<r.walls.length)}:l); touch(); render(); break;
  case "addOp":{ const op={id:uid(),wall:+b.dataset.i,type:"win",w:null,h:null,off:null,sill:null,dep:lastDep("win",r)}; op.fr=lastFr; r.ops.push(op); openEd=op.id; actW=op.wall; touch(); updLive(); setTimeout(()=>$p("#pl-o-w")?.focus(),60); break }
  case "editOp":{ openEd=openEd===b.dataset.id?null:b.dataset.id; openPt=null; pickW=null; const o=(r.ops||[]).find(x=>x.id===openEd); if(o) actW=o.wall; updLive(); break }
  case "lay": lay[b.dataset.v]=lay[b.dataset.v]?0:1; render(); break;
  case "nzMode": nzMode=nzMode?0:"paint"; if(nzMode){ lay.r=1; lay.e=1; sel=null; dockTo=null } render(); break;
  case "nzTool": nzMode=b.dataset.v==="erase"?"erase":"paint"; render(); break;
  case "nzBr": nzBr=+b.dataset.v===1?1:3; render(); break;
  case "nzClr":{ const old=fl.nz; if(!old) break; delete fl.nz; touch(); render(); undoToast("Зони очищено",()=>{ fl.nz=old; touch(); render() }); break }
  case "opC": case "ptC": case "ledC":{ const it=a==="opC"?(r.ops||[]).find(x=>x.id===openEd):a==="ptC"?(r.pts||[]).find(x=>x.id===openPt):(r.led||[]).find(x=>x.id===openLed); if(!it) return;
    if(it.c) delete it.c; else{ it.c=1; if(a==="opC"&&!(it.w>0)) toast("Впишіть ширину — проєм стане по центру",3000) } touch(); updLive(); break }
  case "finSet": case "finPl": case "finCus": case "finCj": case "finReset": case "zAdd": case "zEdit": case "zW": case "zFin": case "zFr": case "zC": case "zDone": case "zDel":{
    const mat=()=>{ if(!r.fin){ const F=finOf(r); r.fin={w:{...F.w},c:{...F.c},f:{...F.f},p:F.p,z:[]} } return r.fin }, k=b.dataset.k, v=b.dataset.v;
    if(a==="finSet"){ mat()[k]={k:v}; if(finPick===k) finPick=null }
    else if(a==="finPl") mat().p=v;
    else if(a==="finReset"){ delete r.fin; finPick=null; openZ=null }
    else if(a==="finCus"){ finPick=finPick===k?null:k; if(finPick&&!window.KOMPL&&typeof loadKompl==="function") loadKompl().then(()=>updLive()).catch(()=>{}) ; updLive(); break }
    else if(a==="finCj"){ const f=mat(), cur=[...finNames(k,f[k])], i=cur.indexOf(v); if(i>=0) cur.splice(i,1); else cur.push(v); f[k]={k:"custom",j:cur} }
    else if(a==="zAdd"){ const z=zDefault(r,v); (mat().z=mat().z||[]).push(z); openZ=z.id; if(z.walls?.length===1) actW=z.walls[0] }
    else if(a==="zEdit"){ openZ=openZ===b.dataset.id?null:b.dataset.id; const z=finOf(r).z.find(x=>x.id===openZ); if(z?.walls?.length) actW=z.walls[0]; updLive(); break }
    else{ const z=mat().z.find(x=>x.id===openZ); if(!z) return;
      if(a==="zW"){ const i=+v, n=roomStat(r)?.g.lens.length||0; if(z.k==="band"){ if(i<0) delete z.walls; else{ const w=new Set(zWalls(r,z)); w.has(i)?w.delete(i):w.add(i); z.walls=[...w].sort((x,y)=>x-y); if(z.walls.length>=n) delete z.walls } } else z.walls=[i]; actW=i<0?actW:i }
      else if(a==="zFin") z.fin={k:v};
      else if(a==="zFr"){ const f=+v?1:0; if(!!z.fr!==!!f){ const L=roomStat(r)?.g.lens[(z.walls||[])[0]]; if(z.off!=null&&L) z.off=Math.max(0,Math.round(L-z.off-(z.w||0))); z.fr=f } }
      else if(a==="zC"){ if(z.c) delete z.c; else z.c=1 }
      else if(a==="zDone") openZ=null;
      else if(a==="zDel"){ const f=mat(), i=f.z.indexOf(z), cp=z; f.z.splice(i,1); openZ=null; touch(); updLive(); undoToast("Ділянку видалено",()=>{ f.z.splice(i,0,cp); touch(); updLive() }); break } }
    touch(); updLive(); break }
  case "opNk":{ const op=(r.ops||[]).find(x=>x.id===openEd); if(!op) return; if(op.nk) delete op.nk; else op.nk=1; touch(); updLive(); break }
  case "opHg": case "opSw":{ const op=(r.ops||[]).find(x=>x.id===openEd); if(!op) return; const v=b.dataset.v; if(a==="opHg"){ if(v==="r") op.hg="r"; else delete op.hg } else{ if(v==="out") op.sw="out"; else delete op.sw } touch(); updLive(); break }
  case "opFr": case "ptFr":{ const it=a==="opFr"?(r.ops||[]).find(x=>x.id===openEd):(r.pts||[]).find(x=>x.id===openPt); if(!it) return; const v=+b.dataset.v?1:0;
    if(!!it.fr!==!!v){ const L=roomStat(r)?.g.lens[it.wall]; if(it.off!=null&&L) it.off=Math.max(0,Math.round(L-it.off-(a==="opFr"?(it.w||0):fxW(it)))); it.fr=v } lastFr=v; touch(); updLive(); break }
  case "pin": pin=!pin; try{ localStorage.setItem("pl.pin",pin?"1":"0") }catch(_){} renderSketch(); break;
  case "actW":{ const i=+b.dataset.i; actW=i<0?null:i; renderSketch(); if(i>=0&&b.closest("svg")) $p("#pl-wall-"+i)?.scrollIntoView({behavior:"smooth",block:"start"}); break }
  case "pickPt":{ const i=+b.dataset.i; pickW=pickW===i?null:i; actW=i; openPt=null; openEd=null; updLive(); break }
  case "newPt":{ const tt=b.dataset.v, d=PT[tt], wall=pickW; if(!d||wall==null) return; const s=roomStat(r), len=s?s.g.lens[wall]:0, last=(r.pts||[]).filter(p=>p.wall===wall).pop();
    if(d.one) fl.rooms.forEach(x=>{ if((x.pts||[]).some(p=>p.t===tt)){ x.pts=x.pts.filter(p=>p.t!==tt); toast(d.n+" перенесено сюди") } });
    const d0=ptDef({t:tt}), W=d0?.sz?d0.sz[0]:0, pt={id:uid(),t:tt,wall,fr:lastFr,off:Math.max(0,Math.round(last&&!!last.fr===!!lastFr&&last.off!=null?Math.min(len-W,last.off+fxW(last)+(W?10:30)):(len-W)/2)),h:d0.fx?null:(d0.h??d.h??null),n:d.dn||1,...(d0.sz?{ed:1}:{})};
    (r.pts=r.pts||[]).push(pt); pickW=null; openPt=pt.id; actW=wall; touch(); updLive(); setTimeout(()=>$p("#pl-p-off")?.focus(),60); break }
  case "addCeil":{ const d=PT[b.dataset.v]; const pt={id:uid(),t:b.dataset.v,wall:-1,n:d.dn||1}; (r.pts=r.pts||[]).push(pt); openPt=pt.id; pickW=null; touch(); updLive(); setTimeout(()=>$p("#pl-p-n")?.focus(),60); break }
  case "editPt":{ openPt=openPt===b.dataset.id?null:b.dataset.id; pickW=null; openEd=null; const p=(r.pts||[]).find(x=>x.id===openPt); if(p&&p.wall>=0) actW=p.wall; updLive(); break }
  case "closePt": openPt=null; updLive(); break;
  case "addLed":{ const k=b.dataset.v; if(k==="x"){ ledPick=0; updLive(); break } const fxs=(r.pts||[]).filter(p=>p.wall>=0&&ptDef(p)?.sz); let l=null;
    if(k==="fx"){ if(!fxs.length){ toast("Спершу поставте прилад на стіні: «⚡ точка» → «🚿 Сантехніка» або «🪑 Меблі»",4500); break } if(fxs.length>1){ ledPick=1; openLed=null; updLive(); break } l={id:uid(),k,p:fxs[0].id,h:5}; actW=fxs[0].wall }
    else if(k==="wall"){ l={id:uid(),k,wall:actW??0,o:"h",fr:lastFr,off:null,len:null,h:null}; actW=l.wall }
    else l={id:uid(),k,...(k==="free"?{len:null}:{})};
    (r.led=r.led||[]).push(l); openLed=l.id; ledPick=0; openPt=null; openEd=null; pickW=null; touch(); updLive(); if(k==="wall"||k==="free") setTimeout(()=>$p(k==="free"?"#pl-l-nm":"#pl-l-len")?.focus(),60); break }
  case "addLedFx":{ const p=(r.pts||[]).find(x=>x.id===b.dataset.id); if(!p) return; const l={id:uid(),k:"fx",p:p.id,h:5}; (r.led=r.led||[]).push(l); openLed=l.id; ledPick=0; actW=p.wall; touch(); updLive(); break }
  case "editLed":{ openLed=openLed===b.dataset.id?null:b.dataset.id; ledPick=0; openPt=null; openEd=null; pickW=null; const l=(r.led||[]).find(x=>x.id===openLed);
    if(l?.k==="wall") actW=l.wall; else if(l?.k==="fx"){ const p=ledFxPt(r,l); if(p) actW=p.wall } updLive(); break }
  case "closeLed":{ const l=(r.led||[]).find(x=>x.id===openLed); if(l&&(l.k==="wall"||l.k==="free")&&!(l.len>0)) r.led=r.led.filter(x=>x!==l); openLed=null; touch(); updLive(); break }
  case "delLed":{ const i=(r.led||[]).findIndex(x=>x.id===openLed); if(i<0) return; const cp=r.led[i]; r.led.splice(i,1); openLed=null; touch(); updLive(); undoToast("Підсвітку видалено",()=>{ r.led.splice(i,0,cp); touch(); updLive() }); break }
  case "ledVt": case "ledFw": case "ledFe": case "ledPs": case "ledPw":{ const l=(r.led||[]).find(x=>x.id===openLed); if(!l) return; const v=b.dataset.v;
    if(a==="ledVt"){ if(v==="24") delete l.vt; else l.vt=v }
    else if(a==="ledFw"){ l.fw=+v; delete l.fo; actW=+v }
    else if(a==="ledFe"){ if(+v) l.fe=1; else delete l.fe }
    else if(a==="ledPs"){ if(v==="fp") delete l.ps; else l.ps=v; if(v==="wall"&&l.pw==null){ const f=ledFeed(r,l); if(f){ l.pw=f.w; actW=f.w } } }
    else{ l.pw=+v; delete l.po; actW=+v }
    touch(); updLive(); break }
  case "ledW": case "ledV": case "ledFx": case "ledS": case "ledO": case "ledFr":{ const l=(r.led||[]).find(x=>x.id===openLed); if(!l) return; const v=b.dataset.v, n=roomStat(r)?.g.lens.length||0;
    if(a==="ledW"){ const i=+v; if(l.k==="wall"){ l.wall=i; actW=i } else if(i<0) delete l.w; else{ const w=new Set(ledWs(l,n)); w.has(i)?w.delete(i):w.add(i); if(w.size>=n) delete l.w; else l.w=[...w].sort((x,y)=>x-y) } }
    else if(a==="ledV") l.v=v==="box"?"box":undefined;
    else if(a==="ledFx"){ l.p=v; delete l.s; const p=ledFxPt(r,l); if(p) actW=p.wall }
    else if(a==="ledS"){ const p=ledFxPt(r,l), L=p&&roomStat(r)?.g.lens[p.wall]; if(!L) return; const sd=[...ledSides(l,p,L)]; sd[+v]=sd[+v]?0:1; l.s=sd }
    else if(a==="ledO") l.o=v;
    else{ const f=+v?1:0; if(!!l.fr!==!!f){ const L=roomStat(r)?.g.lens[l.wall]; if(l.off!=null&&L) l.off=Math.max(0,Math.round(L-l.off-(l.o==="v"?0:(l.len||0)))); l.fr=f } lastFr=f }
    if(l.v===undefined) delete l.v; touch(); updLive(); break }
  case "wf": r.wf=b.dataset.v||undefined; if(!r.wf) delete r.wf; touch(); updLive(); { const w=$p("#plWF"); if(w) w.innerHTML=wfHTML(r) } break;
  case "ptVar":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) return; if(p.v!==b.dataset.v){ const od=ptDef(p); p.v=b.dataset.v; delete p.W; delete p.D; const nd=ptDef(p); if(p.mx&&!(MIXO[nd.mo]||[]).some(o=>o[0]===p.mx)) delete p.mx; if(!nd.sz&&nd.h!=null&&(p.h==null||p.h===od.h)) p.h=nd.h } touch(); updLive(); break }
  case "ptMx":{ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) return; p.mx=b.dataset.v; touch(); updLive(); break }
  case "delPt":{ const i=(r.pts||[]).findIndex(x=>x.id===openPt); if(i<0) return; const cp=r.pts[i]; r.pts.splice(i,1); openPt=null; touch(); updLive(); undoToast(`${PT[cp.t]?.n||"Точку"} видалено`,()=>{ r.pts.splice(i,0,cp); touch(); updLive() }); break }
  case "opType":{ const op=r.ops.find(x=>x.id===openEd); if(op){ op.type=b.dataset.v; if(!(op.dep>0)) op.dep=lastDep(op.type,r,op);
    if(op.type==="door"&&!(op.h>0)){ op.h=DOOR_H; op.hA=1 } else if(op.type!=="door"&&op.hA){ op.h=null; delete op.hA } touch(); updLive() } break }
  case "closeOp":{ const op=r.ops.find(x=>x.id===openEd); if(op&&!(op.w>0&&op.h>0)) r.ops=r.ops.filter(x=>x!==op); openEd=null; touch(); updLive(); break }
  case "lkGo": openEd=null; goRoom(b.dataset.id); break;
  case "lkOwn":{ const op=r.ops.find(x=>x.id===openEd); if(!op?.lk) break; const nw={...op,id:uid()}; delete nw.lk; delete nw.src; r.ops=r.ops.map(x=>x===op?nw:x); openEd=nw.id; touch(); updLive(); toast("Тепер це окремий проєм цього приміщення",2500); break }
  case "delOp":{ const i=r.ops.findIndex(x=>x.id===openEd); if(i<0) return; const cp=r.ops[i]; r.ops.splice(i,1); openEd=null; touch(); updLive(); undoToast(`${TYPES[cp.type]} видалено`,()=>{ r.ops.splice(i,0,cp); touch(); updLive() }); break }
  case "viewPh":{ const id=b.dataset.id, ov=document.createElement("div"); ov.className="pl-ov"; ov.dataset.bk="1";
    ov.innerHTML=`<img alt="Фото стіни"><div class="pl-row"><button class="pl-b" data-x="close">Закрити</button>${ctx.canWrite?`<button class="pl-b pl-dang" data-x="del">Видалити фото</button>`:""}</div>`;
    if(PH[id]) ov.querySelector("img").src=PH[id];
    ov.onclick=ev=>{ const x=ev.target.closest("[data-x]"); if(!x) return; if(x.dataset.x==="del"){ if(x.dataset.armed!=="1"){ x.dataset.armed="1"; x.textContent="Точно видалити?"; return }
      r.ph=(r.ph||[]).filter(p=>p.id!==id); touch(); updLive(); S.db?.doc(ctx.phCol+"/"+id).delete().catch(()=>{}) } ov.remove() };
    document.body.appendChild(ov); break }
  case "expMenu": expMenu=!expMenu; render(); if(expMenu) setTimeout(()=>$p("#plExp")?.scrollIntoView({behavior:"smooth",block:"nearest"}),50); break;
  case "exp":{ if(expBusy) return; const T=b.dataset.v; expBusy=true; toast("Готую PDF…",2500); save();
    try{ const res=await exportFor(T); showExport(T,res) }catch(err){ console.warn(err); toast("Не вдалося зробити PDF: "+String(err?.message||err).slice(0,60)) } finally{ expBusy=false } break }
  case "planOut": await planOut(); break;
  case "planIn": planIn(); break;
  case "copySum":{ const t=summary(); try{ await navigator.clipboard.writeText(t); toast("📋 Підсумок скопійовано") }catch(_){ toast(t,8000) } break }
  case "undo":{ const f=undoFn; undoFn=null; $p("#plToast").hidden=true; if(f) f(); break }
  } }
function onInput(e){ const t=e.target;
  if(t.dataset.el){ P.el=P.el||{}; const v=parseFloat(String(t.value).replace(",",".")); if(v>0) P.el[t.dataset.el]=v; else delete P.el[t.dataset.el]; touch(); return }
  if(t.dataset.gnm){ P.el=P.el||{}; P.el.go=P.el.go||{}; const o={...(P.el.go[openG]||{})}, v=t.value.trim(); if(v) o.nm=v; else delete o.nm; if(Object.keys(o).length) P.el.go[openG]=o; else delete P.el.go[openG]; touch(); return }
  if(t.dataset.cx){ const [i,k]=t.dataset.cx.split(":"), c=P.el?.cx?.[+i]; if(!c) return; c[k]=k==="n"?t.value:Math.max(0,parseInt(t.value)||0); touch(); return }
  const r=RM(); if(!r) return;
  if(t.dataset.f){ const f=t.dataset.f; if(f==="name"||f==="note"){ r[f]=t.value; touch(); return } r[f]=parseLen(t.value,true); const q=$p("#pl-eq-"+f); if(q) q.textContent=eqTxt(r[f]); touch(); updLive(f==="diag"); return }
  if(t.dataset.wl!=null){ const w=r.walls[+t.dataset.wl]; w.len=parseLen(t.value,true); const q=$p("#pl-eqw-"+t.dataset.wl); if(q) q.textContent=eqTxt(w.len); touch(); updLive(); return }
  if(t.dataset.cf){ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) return; const f=t.dataset.cf;
    if(f==="rows"){ const v=parseInt(t.value); if(v>0) p.rows=v; else delete p.rows }
    else{ const v=parseLen(t.value,false,true); if(v!=null&&String(t.value).trim()!=="") p[f]=v; else delete p[f]; const q=$p("#pl-eqc-"+f); if(q) q.textContent=eqTxt(p[f]) }
    touch(); updLive(true); const h=$p("#plCeilD"); if(h) h.textContent=ceilDesc(r,p); return }
  if(t.dataset.pf){ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) return; const f=t.dataset.pf;
    if(f==="n") p.n=Math.max(1,parseInt(t.value)||1); else{ if(f==="off"&&p.c){ delete p.c; $p('[data-a="ptC"]')?.classList.remove("on") } p[f]=parseLen(t.value,false,f==="off"||f==="ti"); const q=$p("#pl-eqp-"+f); if(q) q.textContent=eqTxt(p[f]) }
    touch(); updLive(true); if(p.c) syncOff("#pl-p-off","#pl-eqp-off",p.off); const s=roomStat(r), len=s&&p.wall>=0?s.g.lens[p.wall]:0, er=$p("#plPtErr"); if(er) er.innerHTML=ptErr(p,len);
    root.querySelectorAll(`[data-a="editPt"][data-id="${p.id}"] .pl-num`).forEach(n=>{ if(ptDef(p)?.sz) n.textContent=fin(fxW(p))+"×"+fin(fxD(p)) }); return }
  if(t.dataset.zf){ const z=r.fin?.z?.find(x=>x.id===openZ); if(!z) return; const f=t.dataset.zf;
    if(f==="nm") z.nm=t.value; else if(f==="S"){ const v=parseFloat(String(t.value).replace(",",".")); if(v>0) z.S=Math.round(v*100)/100; else delete z.S }
    else{ if(f==="off"&&z.c){ delete z.c; $p('[data-a="zC"]')?.classList.remove("on") } z[f]=parseLen(t.value,f==="w",f==="off"||f==="h0"||f==="h1"); const q=$p("#pl-eqz-"+f); if(q) q.textContent=eqTxt(z[f]) }
    touch(); updLive(true); return }
  if(t.dataset.pk){ const p=(r.pts||[]).find(x=>x.id===openPt); if(!p) return; const k=t.dataset.pk==="q"?"q":"kw", v=parseFloat(String(t.value).replace(",",".")); if(v>0) p[k]=k==="q"?Math.round(v):Math.round(v*100)/100; else delete p[k]; touch(); updLive(true); return }
  if(t.dataset.lf){ const l=(r.led||[]).find(x=>x.id===openLed); if(!l) return; const f=t.dataset.lf;
    if(f==="off"&&l.c){ delete l.c; $p('[data-a="ledC"]')?.classList.remove("on") }
    if(f==="nm") l.nm=t.value; else if(f==="wm"){ const v=parseFloat(String(t.value).replace(",",".")); if(v>0) l.wm=v; else delete l.wm } else{ l[f]=f==="L"?parseM(t.value):parseLen(t.value,f==="len",f==="off"||f==="h"||f==="fo"||f==="po"||f==="ph"); if(l[f]==null&&(f==="fo"||f==="po"||f==="ph")) delete l[f]; const q=$p("#pl-eql-"+f); if(q) q.textContent=eqTxt(l[f]) }
    touch(); updLive(true); if(l.c) syncOff("#pl-l-off","#pl-eql-off",l.off); return }
  if(t.dataset.of){ const op=r.ops.find(x=>x.id===openEd); if(!op) return; if(t.dataset.of==="h") delete op.hA; if(t.dataset.of==="off"&&op.c){ delete op.c; $p('[data-a="opC"]')?.classList.remove("on") } op[t.dataset.of]=parseLen(t.value,false,t.dataset.of==="off"||t.dataset.of==="sill"); const q=$p("#pl-eqo-"+t.dataset.of); if(q) q.textContent=eqTxt(op[t.dataset.of]); touch(); updLive(true); if(op.c) syncOff("#pl-o-off","#pl-eqo-off",op.off);
    const s=roomStat(r), len=s?s.g.lens[op.wall]:0, er=$p("#plOpErr"); if(er) er.innerHTML=op.w>0&&(op.off||0)+op.w>len+0.5?`<div class="pl-msg pl-wr">Не вміщується: стіна ${fm(len)} м</div>`:"";
    root.querySelectorAll(`[data-a="editOp"][data-id="${op.id}"] .pl-num`).forEach(n=>n.textContent=opDim(op)); const lf=$p("#plLeaf"); if(lf&&op.type==="door") lf.textContent=leafTxt(op); const tk=$p("#plThk"); if(tk) tk.textContent=thkTxt(op) } }
async function onChange(e){ const t=e.target;
  if(t.dataset.el||t.dataset.cx&&!t.dataset.cx.endsWith(":n")){ if(view==="panel") render(); return }
  if((t.dataset.f&&!["name","note"].includes(t.dataset.f))||t.dataset.wl!=null||t.dataset.of||(t.dataset.pf&&t.dataset.pf!=="n")){ const k=t.dataset.of||t.dataset.pf, v=parseLen(t.value,!t.dataset.of&&!t.dataset.pf,k==="off"||k==="sill"||k==="ti"); if(v!=null) t.value=fin(v) }
  if(t.dataset.zf){ const f=t.dataset.zf; if(f!=="nm"&&f!=="S"){ const v=parseLen(t.value,f==="w",f==="off"||f==="h0"||f==="h1"); if(v!=null) t.value=fin(v) } updLive(); return }
  if(t.dataset.lf&&t.dataset.lf!=="nm"){ const f=t.dataset.lf, v=f==="L"?parseM(t.value):parseLen(t.value,f==="len",f==="off"||f==="h"); if(v!=null) t.value=fin(v) }
  if(t.dataset.photo!=null&&t.files?.[0]){ const r=RM(); if(!r||!S.db) return; const w=+t.dataset.photo; toast("Стискаю фото…");
    try{ const d=await compress(t.files[0]); if(!d){ toast("Фото завелике, спробуйте ще раз"); return } const id=uid(); PH[id]=d;
      S.db.doc(ctx.phCol+"/"+id).set({site:ctx.site.id,room:r.id,wall:w,d,t:Date.now(),by:S.meName||""}).catch(err=>toast("Фото не збереглось: "+String(err?.code||err).slice(0,40)));
      (r.ph=r.ph||[]).push({id,w}); touch(); updLive(); toast("📷 Фото додано") }catch(_){ toast("Не вдалося обробити фото") }
    t.value="" } }
// стикування кнопками (зручно на телефоні): до кого, з якого боку, як вирівняти; і зсув стрілками
function dockHTML(fl,r){ const os=fl.rooms.filter(x=>x!==r&&!place(x).ph), to=os.find(x=>x.id===dockTo), lr=!0;
  const al=[["s","верх / лівий край"],["c","по центру"],["e","низ / правий край"]];
  return `<div class="pl-sec" style="margin:14px 0 6px">Пристикувати до</div>${os.length?`<div class="pl-row">${os.map(x=>`<button class="pl-chip${to===x?" on":""}" data-a="dkTo" data-id="${esc(x.id)}">${esc(x.name||"Без назви")}</button>`).join("")}</div>
   ${to?`<div class="pl-row" style="margin-top:8px">${[["l","⬅ Ліворуч"],["r","Праворуч ➡"],["t","⬆ Вище"],["b","⬇ Нижче"]].map(([k,l])=>`<button class="pl-b" data-a="dkSide" data-v="${k}">${l}</button>`).join("")}</div>
   <div class="pl-row" style="margin-top:6px"><span class="pl-mut">Вирівняти:</span>${al.map(([k,l])=>`<button class="pl-chip${dockAl===k?" on":""}" data-a="dkAl" data-v="${k}">${l}</button>`).join("")}</div>
   <p class="pl-hint" style="margin:4px 0 0">«${esc(r.name||"Це приміщення")}» стане впритул до «${esc(to.name||"сусіда")}» з вибраного боку. Спільні двері, арки й вікна з'являться самі.</p>`:`<p class="pl-hint" style="margin:4px 0 0">Виберіть сусіда, потім бік. Або тягніть приміщення на плані пальцем — стіни прилипають до сусідів. Торкніться порожнього місця на плані, щоб зняти вибір.</p>`}`:`<p class="pl-mut" style="margin:0">Додайте ще приміщення.</p>`}
   <div class="pl-sec" style="margin:14px 0 6px">Зсунути на ${nudge} см</div><div class="pl-row">${[["l","←"],["t","↑"],["b","↓"],["r","→"]].map(([k,l])=>`<button class="pl-b pl-nud" data-a="nudge" data-v="${k}" aria-label="Зсунути">${l}</button>`).join("")}<span style="width:8px"></span>${[1,10,50].map(v=>`<button class="pl-chip${nudge===v?" on":""}" data-a="nudgeS" data-v="${v}">${v} см</button>`).join("")}</div>` }
function dock(r,o,side,al){ const a=place(r).bb, b=place(o).bb; let dx=0, dy=0;
  if(side==="r") dx=b.x2-a.x1+gapLR(r,o); else if(side==="l") dx=b.x1-a.x2-gapLR(o,r); else if(side==="b") dy=b.y2-a.y1+gapTB(r,o); else dy=b.y1-a.y2-gapTB(o,r);
  if(side==="l"||side==="r") dy=al==="s"?b.y1-a.y1:al==="e"?b.y2-a.y2:((b.y1+b.y2)-(a.y1+a.y2))/2;
  else dx=al==="s"?b.x1-a.x1:al==="e"?b.x2-a.x2:((b.x1+b.x2)-(a.x1+a.x2))/2;
  r.x=Math.round((r.x||0)+dx); r.y=Math.round((r.y||0)+dy) }
// перетягування приміщень на плані з прилипанням до стін сусідів
// відкрита точка на схемі зверху: відстані до обох кутів стіни (розетка, прилад) або до двох стін (світильник на стелі)
function ptDimTop(r,segs,c,fs,ww){ const p=(r.pts||[]).find(q=>q.id===openPt), d=p&&ptDef(p); if(!d||exp) return ""; let s="";
  const ln=(a,b)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="pl-dim"/>`, tx=(q,v)=>`<text x="${q[0]}" y="${q[1]+fs*.18}" font-size="${fs*.52}" text-anchor="middle" class="pl-tw pl-dimt">${fin(v)}</text>`;
  if(p.wall>=0&&segs[p.wall]){ const [A,B]=segs[p.wall], L=Math.hypot(B[0]-A[0],B[1]-A[1])||1, u=[(B[0]-A[0])/L,(B[1]-A[1])/L], n=[-u[1],u[0]], W=d.sz?fxW(p):0, x=Math.min(Math.max(0,p.off==null?(L-W)/2:offL(p,L,W)),Math.max(0,L-W));
    const off=d.sz?ww/2+(d.gap||0)+fxD(p)+fs*.6:ww/2+fs*1.25, P=(t,k)=>[A[0]+u[0]*t+n[0]*k,A[1]+u[1]*t+n[1]*k];
    if(x>1) s+=ln(P(0,off),P(x,off))+tx(P(x/2,off+fs*.55),x);
    if(L-x-W>1) s+=ln(P(x+W,off),P(L,off))+tx(P((x+W+L)/2,off+fs*.55),L-x-W);
    return s }
  const nk=Math.max(1,p.n||1), kk=nk===1?0:ioK!=null&&ioK<nk?ioK:ceilDef(p)==="w"?0:null;
  if(p.wall<0&&kk!=null){ const G=ceilGeo(segs,c), a=ceilA(G,p), b=ceilB(G,p,a), o=ceilXY(r,p,segs,c)[kk];
    [a,b].forEach(i=>{ if(i==null) return; const w=G.W(i), dd=G.dist(i,o), F=[o[0]-w.nn[0]*dd,o[1]-w.nn[1]*dd]; s+=ln(o,F)+tx([(o[0]+F[0])/2+w.u[0]*fs*.5,(o[1]+F[1])/2+w.u[1]*fs*.5],Math.abs(dd)) }) }
  return s }
/* перетягування точки пальцем чи мишею: на схемі кімнати (по стінах і стелі), на розгортці (вздовж стіни і по висоті), на плані поверху.
   палець: спершу торкнутися (відкрити точку чи вибрати приміщення на плані), потім тягнути; крок 5 см */
const r5=v=>Math.round(v/5)*5;
function ptDrag(e,hit){ const kind=hit.closest("#plPlan")?"plan":hit.closest(".pl-elev")?"elev":"room", fl=FL(), r=fl?.rooms.find(x=>x.id===hit.dataset.rid); if(!r) return;
  const p=(r.pts||[]).find(q=>q.id===hit.dataset.pt), d=p&&ptDef(p); if(!d) return;
  const armed=e.pointerType!=="touch"||(kind==="plan"?sel===r.id:openPt===p.id), host=kind==="plan"?$p("#plPlan")?.parentElement:$p("#plSketch"); if(!host) return;
  const c0=[e.clientX,e.clientY], ki=e.target.closest?.("[data-k]")?.dataset.k; if(kind!=="plan") ioK=ki!=null?+ki:null; let moved=false, raf=0, lastEv=null, st=null, hud=null;
  const showHud=(t,ev)=>{ if(!hud){ hud=document.createElement("div"); hud.className="pl-hud"; root.appendChild(hud) } hud.textContent=t; hud.style.left=Math.max(8,Math.min(innerWidth-8-hud.offsetWidth,ev.clientX-hud.offsetWidth/2))+"px"; hud.style.top=Math.max(8,ev.clientY-74)+"px" };
  if(armed){ e.preventDefault(); try{ host.setPointerCapture(e.pointerId) }catch(_){} }
  const svgNow=()=>kind==="plan"?$p("#plPlan"):$p(kind==="elev"?"#plSketch .pl-elev":"#plSketch .pl-mini");
  const toSvg=ev=>{ const svg=svgNow(); if(!svg) return null; const q=svg.createSVGPoint(); q.x=ev.clientX; q.y=ev.clientY; const t=q.matrixTransform(svg.getScreenCTM().inverse()); return [t.x,t.y] };
  const geoNow=()=>{ if(kind==="plan"){ const pl=place(r); return {segs:pl.segs,c:labelPt(pl.Q,pl.bb)} } const g=geo(r); if(!g) return null; const P=g.P, xs=P.map(q=>q[0]), ys=P.map(q=>q[1]); return {segs:P.map((q,i)=>[q,P[(i+1)%P.length]]),c:labelPt(P,{x1:Math.min(...xs),y1:Math.min(...ys),x2:Math.max(...xs),y2:Math.max(...ys)})} };
  const setX=(L,x)=>{ const W=d.sz?fxW(p):0; x=Math.max(0,Math.min(L-W,x)); p.off=Math.max(0,r5(p.fr?L-x-W:x)); delete p.c };
  const apply=ev=>{ const pt=toSvg(ev); if(!pt) return;
    const H=r.H||270, wTxt=L=>{ const W=d.sz?fxW(p):0, x=offL(p,L,W), hh=p.h??d.h; return `← ${fin(x)} см   ·   ${fin(L-x-W)} см →${!d.sz&&!d.fx&&!d.rk&&hh!=null?`\nвисота ${fin(hh)} · до стелі ${fin(H-hh)} см`:""}` };
    if(kind==="elev"){ const L=roomStat(r)?.g.lens[p.wall]; if(!L) return; setX(L,d.sz?pt[0]-fxW(p)/2:pt[0]); if(!d.sz&&!d.fx&&!d.rk) p.h=Math.max(0,Math.min(H,r5(H-pt[1]))); showHud(`Стіна ${p.wall+1}: `+wTxt(L),ev) }
    else{ const G0=geoNow(); if(!G0) return; const {segs,c}=G0;
      if(p.wall>=0){ let b=null; segs.forEach(([a,q],i)=>{ const L=Math.hypot(q[0]-a[0],q[1]-a[1])||1, u=[(q[0]-a[0])/L,(q[1]-a[1])/L], t=Math.max(0,Math.min(L,(pt[0]-a[0])*u[0]+(pt[1]-a[1])*u[1])), dd=Math.hypot(pt[0]-a[0]-u[0]*t,pt[1]-a[1]-u[1]*t); if(!b||dd<b.dd) b={i,t,L,dd} });
        if(!b) return; if(p.wall!==b.i){ p.wall=b.i; if(kind==="room") actW=b.i } setX(b.L,d.sz?b.t-fxW(p)/2:b.t); showHud(`Стіна ${p.wall+1}: `+wTxt(b.L),ev) }
      else{ const G=ceilGeo(segs,c), n=Math.max(1,p.n||1), m=ceilDef(p);
        if(!st&&n>1&&!grpAll&&ki!=null){ const k=+ki; st={m:"one",k,o:[...((p.io||[])[k]||[0,0])],p0:toSvg({clientX:c0[0],clientY:c0[1]})||pt} }
        if(st?.m==="one"){ const w=G.W(G.longest()), dx=pt[0]-st.p0[0], dy=pt[1]-st.p0[1], ox=r5(st.o[0]+dx*w.u[0]+dy*w.u[1]), oy=r5(st.o[1]+dx*w.nn[0]+dy*w.nn[1]);
          p.io=Array.from({length:n},(_,j)=>(p.io||[])[j]||null); p.io[st.k]=ox||oy?[ox,oy]:null; if(!p.io.some(Boolean)) delete p.io;
          const a=ceilA(G,p), bb=ceilB(G,p,a), q=ceilXY(r,p,segs,c)[st.k]; showHud(`Світильник №${st.k+1}: від стіни ${a+1} — ${fin(Math.abs(G.dist(a,q)))} см${bb!=null?`\nвід стіни ${bb+1} — ${fin(Math.abs(G.dist(bb,q)))} см`:""}`,ev) }
        else{
        if(!st&&n>1&&(m==="g"||m==="c")) st={m:"sh",gx:p.gx||0,gy:p.gy||0,p0:toSvg({clientX:c0[0],clientY:c0[1]})||pt};
        if(!st&&n>1&&m==="p"){ const p0=toSvg({clientX:c0[0],clientY:c0[1]})||pt, ds=segs.map((_,i)=>Math.abs(G.dist(i,p0))), a=ds.indexOf(Math.min(...ds)); st={m:"p",a,da:p.da??30,p0,sg:Math.sign(G.dist(a,G.ctr))||1} }
        if(st?.m==="sh"){ const w=G.W(G.longest()), dx=pt[0]-st.p0[0], dy=pt[1]-st.p0[1]; p.gx=r5(st.gx+dx*w.u[0]+dy*w.u[1]); p.gy=r5(st.gy+dx*w.nn[0]+dy*w.nn[1]); if(!p.gx) delete p.gx; if(!p.gy) delete p.gy; showHud(`Група зсунута: ${fin(Math.abs(p.gx||0))} см уздовж, ${fin(Math.abs(p.gy||0))} см поперек`,ev) }
        else if(st?.m==="p"){ p.da=Math.max(5,r5(st.da+st.sg*(G.dist(st.a,pt)-G.dist(st.a,st.p0)))); showHud(`По периметру: ${fin(p.da)} см від стін`,ev) }
        else{
        if(!st){ let a, bb;
          if(m==="w"||m==="l"){ a=ceilA(G,p); bb=m==="w"?ceilB(G,p,a):null }
          else{ const ds=segs.map((_,i)=>Math.abs(G.dist(i,pt))); a=ds.indexOf(Math.min(...ds)); bb=null; let bd=1e9; ds.forEach((v,i)=>{ if(i!==a&&!G.par(a,i)&&v<bd){ bd=v; bb=i } }) }
          const o=ceilXY(r,p,segs,c)[0], p0=toSvg({clientX:c0[0],clientY:c0[1]})||pt; st={m:m==="l"?"l":"w",a,b:bb,da:m==="l"?(p.da??40):G.dist(a,o),db:bb==null?0:G.dist(bb,o),p0} }
        const da=r5(st.da+G.dist(st.a,pt)-G.dist(st.a,st.p0));
        if(st.m==="l"){ p.da=Math.max(5,da); showHud(`Від стіни ${st.a+1}: ${fin(p.da)} см`,ev) } else{ p.cm="w"; p.ca=st.a; p.da=da; if(st.b!=null){ p.cb=st.b; p.db=r5(st.db+G.dist(st.b,pt)-G.dist(st.b,st.p0)) } showHud(`Від стіни ${st.a+1}: ${fin(Math.abs(p.da))} см${st.b!=null?`\nвід стіни ${st.b+1}: ${fin(Math.abs(p.db))} см`:""}`,ev) } } } } }
    if(kind==="plan"){ const sv=$p("#plPlan"); if(sv) sv.outerHTML=planSVG(fl) } else renderSketch() };
  const mv=ev=>{ if(!armed) return; if(!moved&&Math.hypot(ev.clientX-c0[0],ev.clientY-c0[1])<6) return;
    moved=true; lastEv=ev; if(!raf) raf=requestAnimationFrame(()=>{ raf=0; apply(lastEv) }) };
  const up=ev=>{ host.removeEventListener("pointermove",mv); host.removeEventListener("pointerup",up); host.removeEventListener("pointercancel",up); if(raf){ cancelAnimationFrame(raf); raf=0; if(lastEv) apply(lastEv) } if(hud){ hud.remove(); hud=null }
    if(ev?.type==="pointercancel"&&!moved) return;
    if(moved){ touch(); if(kind==="plan") render(); else updLive(); return }
    if(kind==="plan"){ if(sel!==r.id){ sel=r.id; dockTo=null; render() } return }
    if(openPt!==p.id){ openPt=p.id; openEd=null; openLed=null; pickW=null; ledPick=0; if(p.wall>=0) actW=p.wall; updLive(); setTimeout(()=>$p(".pl-oped")?.scrollIntoView({behavior:"smooth",block:"center"}),80) } };
  host.addEventListener("pointermove",mv); host.addEventListener("pointerup",up); host.addEventListener("pointercancel",up) }
// маркер заборонених зон: малює / стирає клітинки 20 см під пальцем, пензель 20 або 60 см
function nzPaint(e,svg){ const fl=FL(); if(!fl) return; e.preventDefault(); try{ svg.setPointerCapture(e.pointerId) }catch(_){}
  const m=svg.getScreenCTM().inverse(), pt=ev=>{ const p=svg.createSVGPoint(); p.x=ev.clientX; p.y=ev.clientY; const q=p.matrixTransform(m); return [q.x,q.y] };
  const S=new Set(fl.nz||[]), er=nzMode==="erase", rr=nzBr===1?0:1; let g=svg.querySelector("#plNZ"), last=null;
  if(!g){ g=document.createElementNS("http://www.w3.org/2000/svg","g"); g.id="plNZ"; g.setAttribute("class","pl-nz"); const rs=svg.querySelectorAll(".pl-rm"), f=rs[rs.length-1]; svg.insertBefore(g,f?f.nextSibling:null) }
  const dab=([x,y])=>{ const ci=Math.floor(x/NZ), cj=Math.floor(y/NZ); for(let i=ci-rr;i<=ci+rr;i++) for(let j=cj-rr;j<=cj+rr;j++){ const k=i+"_"+j; if(er) S.delete(k); else S.add(k) } };
  const go=p=>{ if(last){ const n=Math.ceil(Math.hypot(p[0]-last[0],p[1]-last[1])/(NZ/2)); for(let k=1;k<=n;k++) dab([last[0]+(p[0]-last[0])*k/n,last[1]+(p[1]-last[1])*k/n]) } else dab(p); last=p; g.innerHTML=nzRects(S) };
  go(pt(e));
  const mv=ev=>go(pt(ev)), up=()=>{ svg.removeEventListener("pointermove",mv); svg.removeEventListener("pointerup",up); svg.removeEventListener("pointercancel",up);
    if(S.size) fl.nz=[...S]; else delete fl.nz; touch(); render() };
  svg.addEventListener("pointermove",mv); svg.addEventListener("pointerup",up); svg.addEventListener("pointercancel",up) }
function onDown(e){ { const hp=!nzMode&&ctx.canWrite?e.target.closest?.("#plPlan [data-pt], #plSketch [data-pt]"):null; if(hp&&root?.contains(hp)){ ptDrag(e,hp); return } }
  if(nzMode&&ctx.canWrite){ const sv=e.target.closest?.("#plPlan"); if(sv&&root?.contains(sv)){ nzPaint(e,sv); return } }
  const g=e.target.closest?.("#plPlan .pl-rm");
  if(!g){ const sv=e.target.closest?.("#plPlan"); if(sv&&sel&&root?.contains(sv)){ const c=[e.clientX,e.clientY], u=ev=>{ sv.removeEventListener("pointerup",u); if(Math.hypot(ev.clientX-c[0],ev.clientY-c[1])<8){ sel=null; dockTo=null; render() } }; sv.addEventListener("pointerup",u) } return }
  if(!root?.contains(g)) return; const svg=$p("#plPlan"), fl=FL(), r=fl.rooms.find(x=>x.id===g.dataset.id); if(!r) return;
  // палець: спершу торкнутися (вибрати), потім тягнути; поки нічого не вибрано — план гортається разом зі сторінкою
  const can=e.pointerType!=="touch"||sel===r.id;
  if(can){ e.preventDefault(); try{ g.setPointerCapture(e.pointerId) }catch(_){} }
  const m=svg.getScreenCTM().inverse(), pt=ev=>{ const p=svg.createSVGPoint(); p.x=ev.clientX; p.y=ev.clientY; return p.matrixTransform(m) };
  const p0=pt(e), c0=[e.clientX,e.clientY], x0=r.x||0, y0=r.y||0, bb=place(r).bb, others=fl.rooms.filter(x=>x!==r).map(x=>({...place(x).bb,gl:gapLR(r,x),gr:gapLR(x,r),gt:gapTB(r,x),gb:gapTB(x,r)})), thr=14/(svg.getScreenCTM().a||1); let moved=false;
  const best=(d,cs)=>{ let b=d,bd=thr; cs.forEach(c=>{ if(Math.abs(c-d)<bd){ bd=Math.abs(c-d); b=c } }); return b };
  const mv=ev=>{ if(!can) return; if(!moved&&Math.hypot(ev.clientX-c0[0],ev.clientY-c0[1])<6) return; moved=true; const p=pt(ev); let dx=p.x-p0.x, dy=p.y-p0.y;
    dx=best(dx,others.flatMap(q=>[q.x2+q.gl-bb.x1,q.x1-q.gr-bb.x2,q.x1-bb.x1,q.x2-bb.x2])); dy=best(dy,others.flatMap(q=>[q.y2+q.gt-bb.y1,q.y1-q.gb-bb.y2,q.y1-bb.y1,q.y2-bb.y2]));
    r.x=Math.round(x0+dx); r.y=Math.round(y0+dy); const tr=`translate(${r.x-x0} ${r.y-y0})`; g.setAttribute("transform",tr); svg.querySelectorAll(`[data-for="${r.id}"]`).forEach(x=>x.setAttribute("transform",tr)) };
  const up=ev=>{ g.removeEventListener("pointermove",mv); g.removeEventListener("pointerup",up); g.removeEventListener("pointercancel",up);
    if(ev?.type==="pointercancel"&&!moved) return; // сторінку гортали — не вибираємо
    if(moved){ sel=r.id; touch() } else if(sel!==r.id){ sel=r.id; dockTo=null } else if(e.pointerType!=="touch") sel=null; render() };
  g.addEventListener("pointermove",mv); g.addEventListener("pointerup",up); g.addEventListener("pointercancel",up) }

const CSS=`.pl{position:fixed;inset:0;z-index:1000;background:var(--bg);color:var(--text);overflow:auto;overscroll-behavior:contain}
.pl *{box-sizing:border-box;min-width:0}
.pl-top{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top) + 8px) 12px 8px;background:var(--bg);border-bottom:1px solid var(--line)}
.pl-top .pl-b{flex:none}#plTitle{font-weight:600;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
#plSync{font-size:12.5px;color:var(--muted);text-align:right;max-width:46%}
#plMain{max-width:1180px;margin:0 auto;padding:12px 12px calc(80px + env(safe-area-inset-bottom))}
.pl-b{font:inherit;font-size:15px;font-weight:500;min-height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--text);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.pl-pri{background:var(--accent);color:var(--accent-ink);border-color:transparent}.pl-gh{background:transparent;border-color:transparent}.pl-dang{color:var(--bad)}
.pl-chip{font:inherit;min-height:38px;padding:0 13px;border-radius:999px;font-size:14px;border:1px solid var(--line);background:var(--card);color:var(--text);cursor:pointer}
.pl-chip.on{background:var(--text);color:var(--bg);border-color:var(--text)}
.pl-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.pl-card{border:1px solid var(--line);border-radius:14px;padding:14px;background:var(--card)}
.pl-side>*+*,.pl-a>*+*,.pl-bb>*+*{margin-top:14px}
.pl input,.pl textarea{font:inherit;font-size:16px;width:100%;min-height:46px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text)}
.pl textarea{padding:10px 12px;min-height:80px;resize:vertical}
.pl-lb{display:block;font-size:13px;color:var(--muted);margin-bottom:4px}.pl-inp{display:flex;align-items:center;gap:8px}.pl-inp input{flex:1}
.pl-eq{font-size:13px;color:var(--muted);min-width:70px;white-space:nowrap}
.pl-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.pl-sec{font-size:13px;font-weight:600;color:var(--muted);margin:0 0 8px}.pl-mut{color:var(--muted);font-size:14px}
.pl-hint{font-size:13px;color:var(--muted);margin:8px 2px 0}
.pl .pl-ttl{font-size:24px;font-weight:700;border:0;padding:0;min-height:auto;background:transparent}
.pl-msg{font-size:14px;padding:8px 10px;border-radius:10px;margin-top:8px}.pl-ok{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent)}.pl-wr{background:var(--warn-bg);color:var(--warn)}
.pl-badge{font-size:12px;font-weight:600;padding:3px 8px;border-radius:999px;white-space:nowrap}.pl-b-dr{background:var(--warn-bg);color:var(--warn)}.pl-b-ok{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent)}.pl-b-no{background:var(--bg);color:var(--muted)}
.pl-floors{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}.pl-floors .pl-chip{flex:none}
.pl-grid{display:grid;gap:14px;grid-template-columns:minmax(0,1fr);margin-top:12px}
@media(min-width:900px){.pl-grid{grid-template-columns:minmax(0,1.65fr) minmax(0,1fr)}.pl-side{position:sticky;top:64px;align-self:start}}
.pl-box{border:1px solid var(--line);border-radius:14px;background-color:var(--bg);background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:22px 22px;overflow:hidden}
#plPlan{display:block;width:100%;height:auto;min-height:240px;max-height:66vh}.pl-mini{display:block;width:100%;height:clamp(200px,34vh,360px)}
.pl-empty{display:grid;place-items:center;text-align:center;color:var(--muted);padding:16px}
.pl-rm{cursor:grab}.pl-wt{fill:color-mix(in srgb,var(--text) 22%,transparent);stroke:none}.pl-cut{fill:var(--card);stroke:none}#plPlan.pl-drag{touch-action:none}.pl-mini.pl-drag,.pl-elev.pl-drag{touch-action:none}[data-pt]{cursor:grab}#plPlan.pl-nzon{cursor:crosshair}.pl-nz rect{fill:rgba(220,38,38,.3);stroke:none}.pl-nzw{fill:rgba(220,38,38,.12);stroke:rgba(220,38,38,.55);stroke-width:1.5px;stroke-dasharray:6 4;vector-effect:non-scaling-stroke}.pl-nzt{opacity:.8}@media(max-width:899px){.pl-stkc{position:sticky;top:var(--plTop,60px);z-index:2;background:var(--bg);padding:6px 0;box-shadow:0 8px 10px -8px rgba(0,0,0,.35)}.pl-stkc #plPlan{min-height:150px;max-height:38vh}.pl-stkc .pl-lays,.pl-stkc .pl-hint{display:none}}.pl-nud{min-width:48px;font-size:20px;padding:6px 0}
.pl-w{stroke:var(--text);stroke-linecap:square;fill:none}.pl-gp{stroke:var(--bg)}.pl-wn{stroke:#2f7fe0}.pl-dr{stroke:#cf5530}.pl-dsw{stroke:#cf5530;stroke-width:1.2px;vector-effect:non-scaling-stroke;opacity:.8}.pl-ar{stroke:var(--muted)}.pl-bad{fill:var(--bad)}
.pl-fl{fill:var(--card)}.pl-fs{fill:color-mix(in srgb,var(--accent) 22%,var(--card))}.pl-ph{fill:var(--card);stroke:var(--muted);stroke-dasharray:12 8}.pl-ph.pl-fs{fill:color-mix(in srgb,var(--accent) 22%,var(--card))}
.pl-tx{fill:var(--text);font-weight:600}.pl-tm{fill:var(--muted)}.pl-tw{fill:var(--warn);font-weight:700}
.pl-rrow{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:10px;align-items:center;text-align:left;width:100%;border:0;border-bottom:1px solid var(--line);padding:10px 2px;min-height:50px;background:none;color:var(--text);font:inherit;font-size:15px;cursor:pointer}
.pl-rrow:last-child{border-bottom:0}
.pl-kv{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;margin:0;font-size:15px}.pl-kv dt{color:var(--muted)}.pl-kv dd{margin:0;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.pl-big{font-size:19px;font-weight:700}
.pl-redit{display:grid;gap:14px;grid-template-columns:minmax(0,1fr);margin-top:14px}
@media(min-width:900px){.pl-redit{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}.pl-a{grid-column:1;grid-row:1}.pl-bb{grid-column:1;grid-row:2}.pl-live{grid-column:2;grid-row:1/span 2;position:sticky;top:calc(var(--plTop,60px) + var(--plSk,0px) + 8px);align-self:start}}
.pl-wrow{display:grid;grid-template-columns:26px minmax(0,1fr) auto;gap:8px;align-items:center;margin-bottom:8px}.pl-wn2{font-weight:700;color:var(--muted);text-align:center}.pl-wrow .pl-eq{grid-column:2}
.pl-wall{border-top:1px solid var(--line);padding:12px 0}.pl-wall:first-of-type{border-top:0;padding-top:0}
.pl-wh{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;margin-bottom:8px}
.pl-opc{min-height:38px;font-size:14px;border-radius:8px}.pl-sw{width:10px;height:10px;border-radius:2px;display:inline-block}.pl-sw-win{background:#2f7fe0}.pl-sw-door{background:#cf5530}.pl-sw-arch{background:var(--muted)}
.pl-sketch{margin-top:12px}.pl-sketch.pin{position:sticky;top:var(--plTop,60px);z-index:2;background:var(--bg);padding:6px 0 4px;margin-left:-2px;margin-right:-2px;box-shadow:0 6px 8px -8px rgba(0,0,0,.35)}
.pl-skg{display:grid;gap:6px;grid-template-columns:minmax(0,1fr)}.pl-skg.two{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.pl-sketch .pl-mini,.pl-elev{display:block;width:100%;height:clamp(140px,30vh,300px)}
.pl-skbar{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:14px;min-height:36px}.pl-sm{min-height:34px;padding:0 10px;font-size:13px}.pl-pin{background:color-mix(in srgb,var(--accent) 16%,var(--card))}
.pl-hit{stroke:transparent;cursor:pointer;pointer-events:stroke}.pl-nop{pointer-events:none}.pl-led{stroke:#e8a900;stroke-linecap:round;fill:none}.pl-ledg{stroke:#ffc933;stroke-opacity:.32;stroke-linecap:round;fill:none}.pl-ledg.on{stroke-opacity:.7}.pl-ledp{fill:#e8a900;stroke:#ffc933;stroke-opacity:.5;stroke-width:3px}.pl-ledp.on{stroke-opacity:.9}.pl-ledf{fill:#fff;stroke:#c98a00}.pl-ledf.on{stroke:#e06d00}.pl-ledb rect{fill:#fff7d6;stroke:#c98a00}.pl-ledb text{fill:#7a5200;font-weight:700;text-anchor:middle;dominant-baseline:central;font-family:inherit}.pl-ledb.on rect{stroke:#e06d00}.pl-ledlv{stroke:#c98a00;fill:none;stroke-linecap:round;stroke-linejoin:round}.pl-gu{padding:8px 0;border-top:1px solid var(--line)}.pl-sm.pl-chip{padding:5px 10px;font-size:13px}.pl-hud{position:fixed;z-index:1100;pointer-events:none;background:rgba(22,24,29,.88);color:#fff;font-size:14px;font-weight:600;line-height:1.35;padding:7px 11px;border-radius:10px;white-space:pre;box-shadow:0 4px 14px rgba(0,0,0,.25)}.pl-dimt{paint-order:stroke;stroke:#fff;stroke-width:3px}.pl-dim,.pl-tw,.pl-dimt{pointer-events:none}.pl-ledn{fill:#7a5200;font-weight:700;paint-order:stroke;stroke:#fff;stroke-width:3px}
.pl-ledi{display:inline-block;width:16px;height:5px;border-radius:3px;background:#e8a900;box-shadow:0 0 6px 1px #ffc93399;flex:none}.pl-ledi.sk{background:repeating-linear-gradient(90deg,#e8a900 0 4px,transparent 4px 7px)}.pl-acw{stroke:var(--accent);stroke-linecap:round;opacity:.55}.pl-aco{stroke:var(--warn);opacity:.45;stroke-linecap:round}
.pl-pton circle{stroke:var(--warn)!important;stroke-width:3px!important}
.pl-ew{fill:var(--card);stroke:var(--text);stroke-width:2px;vector-effect:non-scaling-stroke}
.pl-eo{stroke-width:1.5px;vector-effect:non-scaling-stroke}.pl-eo.on{stroke-width:3px}.pl-eo-win{fill:rgba(47,127,224,.22);stroke:#2f7fe0}.pl-eo-door{fill:rgba(207,85,48,.18);stroke:#cf5530}.pl-eo-arch{fill:transparent;stroke:var(--muted);stroke-dasharray:4 3}
.pl-dim{stroke:var(--warn);stroke-width:1.5px;stroke-dasharray:4 3;vector-effect:non-scaling-stroke}
.pl-wall{scroll-margin-top:calc(var(--plTop,60px) + var(--plSk,0px) + 8px)}.pl-wh[data-a]{cursor:pointer}
.pl-wact{background:color-mix(in srgb,var(--accent) 9%,transparent);margin:0 -14px;padding-left:14px;padding-right:14px;border-radius:10px}
.pl-fo{fill:var(--card);stroke:var(--text);stroke-width:1.2px;vector-effect:non-scaling-stroke}.pl-fi{fill:color-mix(in srgb,#2f7fe0 14%,var(--card));stroke:var(--text);stroke-width:1px;vector-effect:non-scaling-stroke}
.pl-fd{fill:var(--text)}.pl-fl2{stroke:var(--muted);stroke-width:1px;vector-effect:non-scaling-stroke}
.pl-mix{fill:#c3c9cf;stroke:var(--text);stroke-width:1px;vector-effect:non-scaling-stroke}.pl-mixl{stroke:var(--text);stroke-width:1.4px;fill:none;vector-effect:non-scaling-stroke}
.pl-fx.pl-on .pl-fo{stroke:var(--warn);stroke-width:2.6px}
.pl-ic{fill:#fff;stroke:#a87400;stroke-width:1.2px;vector-effect:non-scaling-stroke}.pl-ic2{fill:#f1f2f4;stroke:#8a8f96;stroke-width:1px;vector-effect:non-scaling-stroke}.pl-icd{fill:#3a3f45}
.pl-icx{stroke:#a87400;stroke-width:1.3px;fill:none;vector-effect:non-scaling-stroke}.pl-icf{fill:#a87400}.pl-icf2{fill:#ffe9a8;stroke:#a87400;stroke-width:1.2px;vector-effect:non-scaling-stroke}
.pl-ico.pl-on .pl-ic,.pl-ico.pl-on .pl-icx{stroke:var(--warn);stroke-width:2.6px}
.pl-pipe{fill:rgba(47,127,224,.3);stroke:#2f7fe0;stroke-width:1.2px;vector-effect:non-scaling-stroke}.pl-pipeh{fill:rgba(220,60,50,.25);stroke:#d23b30;stroke-width:1.2px;vector-effect:non-scaling-stroke}.pl-pipes{fill:rgba(120,85,55,.3);stroke:#7a5535;stroke-width:1.4px;vector-effect:non-scaling-stroke}
.pl-fbox{fill:color-mix(in srgb,var(--muted) 14%,var(--card));stroke:var(--muted);stroke-width:1px;stroke-dasharray:4 3;vector-effect:non-scaling-stroke}
.pl-glass{stroke:#5aa9dc;stroke-width:3px;vector-effect:non-scaling-stroke}.pl-glass2{fill:rgba(90,169,220,.12);stroke:#5aa9dc;stroke-width:1.5px;vector-effect:non-scaling-stroke}
.pl-rt-h{stroke:#d23b30}.pl-rt-s{stroke:#7a5535}.pl-rt-t{stroke:#ea580c}.pl-pipet{fill:rgba(234,88,12,.22);stroke:#ea580c;stroke-width:1.2px;vector-effect:non-scaling-stroke}
.pl-wfz{fill:none;stroke-width:1.6px;vector-effect:non-scaling-stroke}.pl-wf-el{stroke:#e0782a}.pl-wf-water{stroke:#1f9bb0}.pl-wfa{opacity:.55;pointer-events:none}
.pl-fur{fill:color-mix(in srgb,#8a6a4a 16%,var(--card));stroke:#8a6a4a;stroke-width:1.2px;vector-effect:non-scaling-stroke}
.pl-pt circle{stroke:var(--card);stroke-width:1.5px;vector-effect:non-scaling-stroke}.pl-pt text{fill:#fff;font-weight:700}
.pl-pt-e circle{fill:#d99a00}.pl-pt-w circle{fill:#2f7fe0}.pl-pt-s circle{fill:#8b5e3c}.pl-pt-f circle{fill:var(--accent)}
.pl-rt-e{stroke:#d99a00}.pl-rt-es{stroke:#16a34a}.pl-rt-ed{stroke:#be123c}.pl-tr{fill:none;stroke-linecap:round}.pl-tr-L{stroke:#e0a100}.pl-tr-S{stroke:#16a34a}.pl-tr-D{stroke:#be123c}.pl-tr-F{stroke:#ea580c}.pl-trt{font-weight:600;paint-order:stroke;stroke:#fff;stroke-width:3px;stroke-linejoin:round}.pl-trt-L{fill:#a87800}.pl-trt-S{fill:#15803d}.pl-trt-D{fill:#9f1239}.pl-trt-F{fill:#c2410c}.pl-cdot{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:5px;vertical-align:-1px;box-shadow:0 0 0 1.5px #fff,0 0 0 2.5px rgba(0,0,0,.12)}.pl-rt-w{stroke:#2f7fe0}.pl-rt-vs{stroke:#7c3aed}.pl-rt-ve{stroke:#c026d3}.pl-rt-vo{stroke:#64748b}
.pl-pt-v circle{fill:#7c3aed}.pl-dot.pl-pt-v{background:#7c3aed}.pl-vu{fill:color-mix(in srgb,#7c3aed 14%,var(--card));stroke:#7c3aed;stroke-width:1.4px;vector-effect:non-scaling-stroke}.pl-vux{stroke:#7c3aed;stroke-width:1px;vector-effect:non-scaling-stroke}
.pl-dot{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 4px;border-radius:11px;color:#fff;font-style:normal;font-size:11px;font-weight:700;flex:none}
.pl-dot.pl-pt-e{background:#d99a00}.pl-dot.pl-pt-w{background:#2f7fe0}.pl-dot.pl-pt-s{background:#8b5e3c}.pl-dot.pl-pt-f{background:var(--accent)}
.pl-oped{background:var(--bg);border-radius:12px;padding:12px;margin:8px 0}
.pl-thumbs{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.pl-thumbs button{padding:0;width:64px;height:64px;overflow:hidden;border-radius:8px;border:1px solid var(--line);background:var(--bg)}.pl-thumbs img{width:100%;height:100%;object-fit:cover;display:block}
#plToast{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);background:var(--text);color:var(--bg);border-radius:12px;padding:6px 6px 6px 14px;display:flex;align-items:center;gap:10px;z-index:1001;max-width:calc(100vw - 24px);font-size:14px}#plToast[hidden]{display:none}
.pl-fr{padding:10px 0;border-top:1px solid var(--line)}.pl-frh{display:flex;justify-content:space-between;gap:8px;margin-bottom:6px;font-size:14px}.pl-zn{fill:#f59e0b;fill-opacity:.16;stroke:#d97706;stroke-width:1.5px;vector-effect:non-scaling-stroke;stroke-dasharray:5 4}.pl-zn.on{fill-opacity:.32}.pl-znt{fill:#92400e;font-weight:600}.pl-zi{display:inline-block;width:14px;height:10px;border:1.5px dashed #d97706;background:#f59e0b33;border-radius:2px;flex:none}
.pl-chk{display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line);font-size:14px}.pl-chk:first-of-type{border-top:0}.pl-sm{min-height:34px;padding:0 10px;font-size:13.5px}
.pl-grp{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;font:inherit;color:inherit;background:transparent;border:0;border-top:1px solid var(--line);padding:9px 2px;cursor:pointer}.pl-grp.on{background:var(--bg)}.pl-gn{flex:none;width:26px;height:26px;border-radius:50%;background:var(--text);color:var(--bg);font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center}.pl-gt{flex:1;font-size:14px}.pl-gb{text-align:right;font-size:14px;white-space:nowrap}
.pl-dev{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--line);font-size:14px}.pl-cx{display:grid;grid-template-columns:1fr 64px 64px auto;gap:6px;margin-bottom:6px}.pl-pnl>*+*{margin-top:14px}@media(min-width:900px){.pl-pnl{max-width:860px;margin:0 auto}}
.pl-xov{position:fixed;inset:0;z-index:1002;background:#1b1d22;overflow:auto;display:flex;flex-direction:column;align-items:center;gap:12px;padding:calc(env(safe-area-inset-top) + 10px) 12px 40px}.pl-xov img{width:min(100%,760px);background:#fff;border-radius:6px;box-shadow:0 2px 12px rgba(0,0,0,.4)}.pl-xbar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:6px;border-radius:12px;background:rgba(20,22,26,.85)}.pl-xnm{color:#d1d5db;font-size:13px;text-align:center}
.pl-ov{position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:1002;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px}.pl-ov img{max-width:100%;max-height:78vh;border-radius:8px}`;

async function load(){ const m=$p("#plMain"); m.innerHTML=`<p class="pl-mut">Завантаження плану…</p>`; setSt("load");
  try{ if(!S.db) throw new Error("немає з'єднання з базою");
    const d=await Promise.race([S.db.doc(ctx.col+"/"+ctx.site.id).get(),new Promise((_,j)=>setTimeout(()=>j(new Error("база не відповідає")),8000))]);
    const v=d.exists?d.data():null;
    if(v&&Array.isArray(v.floors)&&v.floors.length){ P=normPlan(v); if(P.floors.reduce((a,f)=>a+syncShared(f).ch,0)&&ctx.canWrite){ dirty=true; setTimeout(save,500) } }
    else{ P=newPlan(); if(P.imported.length){ dirty=true; save(); toast(`📐 Обміри об'єкта (${P.imported.length} прим.) перенесено в план — уточніть стіни`,4000) } }
    fid=P.floors[0].id; if(!ctx.canWrite) setSt("ro"); render() }
  catch(e){ m.innerHTML=`<div class="pl-card"><p>Не вдалося відкрити план: ${esc(e.message||e)}.</p><p class="pl-mut">Без інтернету план відкривається лише той, що вже відкривали на цьому телефоні.</p><button class="pl-b pl-pri" data-a="retry">Спробувати ще раз</button></div>` } }
function normPlan(v){ const p=clone(v); p.floors.forEach(f=>{ f.id=f.id||uid(); f.name=f.name||"Поверх"; f.rooms=(f.rooms||[]).map(r=>({walls:[],ops:[],ph:[],...r})); f.rooms.forEach(r=>(r.pts||[]).forEach(q=>{ if(ptDef(q)?.sz&&!q.ed){ if(q.off!=null) q.off=Math.max(0,Math.round(q.off-fxW(q)/2)); q.ed=1 } })) }); return p }
// план у файл і з файлу: перенести план між об'єктами чи з тестової версії
async function planOut(){ const nm="План "+(String(ctx.site.name||"об'єкта").replace(/[^\p{L}\p{N} ._-]/gu," ").replace(/\s+/g," ").trim())+".json";
  const f=new File([JSON.stringify({app:"oblik-plan",v:1,name:ctx.site.name||"",at:new Date().toISOString(),plan:{floors:P.floors,...(P.wt?{wt:P.wt}:{}),...(P.el?{el:P.el}:{})}})],nm,{type:"application/json"});
  if(navigator.canShare?.({files:[f]})) try{ await navigator.share({files:[f],title:nm}); return }catch(e){ if(e?.name==="AbortError") return }
  const u=URL.createObjectURL(f), a=document.createElement("a"); a.href=u; a.download=nm; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u),4000); toast("⬇️ План збережено у файл") }
function planIn(){ if(!ctx.canWrite) return toast("Немає права змінювати план"); const inp=document.createElement("input"); inp.type="file"; inp.accept=".json,application/json";
  inp.onchange=async()=>{ const f=inp.files?.[0]; if(!f) return; try{ const v=JSON.parse(await f.text()), pl=v?.plan||v;
      if(!Array.isArray(pl?.floors)||!pl.floors.length) throw new Error("у файлі немає плану");
      const n=P.floors.reduce((a,x)=>a+x.rooms.length,0), m=pl.floors.reduce((a,x)=>a+(x.rooms||[]).length,0), nm=v.name||f.name.replace(/\.json$/i,"");
      if(n&&!confirm(`Замінити поточний план (${n} прим.) на план «${nm}» (${m} прим.)? Поточний план буде втрачено.`)) return;
      const np=normPlan({floors:pl.floors,...(pl.wt?{wt:pl.wt}:{}),...(pl.el?{el:pl.el}:{})}); np.floors.forEach(fl=>fl.rooms.forEach(r=>r.ph=[])); np.imported=P.imported||[];
      P=np; P.floors.forEach(f=>syncShared(f)); fid=P.floors[0].id; sel=null; openEd=null; view="plan"; dirty=true; save(); render(); toast(`📥 План «${nm}» завантажено: ${m} прим. Перевірте й натисніть «Готово».`,5000) }
    catch(e){ toast("Не вдалося відкрити файл: "+(e.message||e),5000) } };
  inp.click() }
// opts: {site, col, phCol, canWrite, onRooms(rooms, importedKeys)}
function open(opts){ if(root) close(); ctx=opts; P=null; view="plan"; sel=null; openEd=null; addFl=false; dirty=false;
  if(!document.getElementById("plCss")){ const st=document.createElement("style"); st.id="plCss"; st.textContent=CSS; document.head.appendChild(st) }
  root=document.createElement("div"); root.className="pl"; root.dataset.bk="1"; root._close=close;
  root.innerHTML=`<div class="pl-top"><button class="pl-b" id="plBack" data-a="back">← Готово</button><div id="plTitle"></div><div id="plSync"></div></div><main id="plMain"></main><div id="plToast" hidden></div>`;
  root.addEventListener("click",onClick); root.addEventListener("input",onInput); root.addEventListener("change",onChange);
  root.addEventListener("focusin",e=>{ const d=e.target.dataset||{}; const w=d.wl!=null?+d.wl:d.f==="L"?0:d.f==="W"?1:null; if(w!=null&&w!==actW&&view==="room"){ actW=w; renderSketch() } });
  root.addEventListener("keydown",e=>{ if(e.key==="Enter"&&e.target.tagName==="INPUT"&&e.target.type!=="file") e.target.blur() });
  document.addEventListener("pointerdown",onDown); document.addEventListener("visibilitychange",onVis);
  document.body.appendChild(root); $p("#plTitle").textContent="📐 "+(ctx.site.name||"Об'єкт"); load() }
window.PlanEd={open,PT,_t:{geo,roomStat,parseLen,ptCalc,doorKeys,place,elDesign,ruleWarn,ledPow,exportRooms:()=>exportRooms(),plan:()=>P}};
}
