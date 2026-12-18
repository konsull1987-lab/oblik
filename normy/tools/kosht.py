"""Розрахунок кошторису за ресурсними нормами (РЕКНб/РЕКНр) і цінами з tsiny/.
Виклик: python3 kosht.py vhid.json [vyhid.json]
vhid.json: {"name":"...","items":[{"zb":"РЕКНб-15","c":"15-36-2","q":1.5}]}  (q — в одиницях норми)"""
import json,sys,os
from tsiny_lib import *
N=os.environ.get('NORMY','/home/claude/oblik/normy')
P=load_params(f'{N}/tsiny/params.json'); MG=json.load(open(f'{N}/tsiny/mashgod.json'))['m']
MAT=json.load(open(f'{N}/tsiny/materialy.json'))['m']; R={m['c']:m for m in json.load(open(os.environ.get('RKNEM',f'{N}/tsiny/rknem.json')))['machines']}
Mp=P['materials']
_db={}
def norm(zb,c):
    if zb not in _db: _db[zb]=json.load(open(f'{N}/{zb}.json'))
    d=_db[zb]
    for n in d['norms']:
        if n['c']==c: return d,n
    raise KeyError(f'{zb} {c}')
def energy_only(m):
    c=mach_cost(P,m)['parts']; return sum(c[k] for k in ('palyvo','el','povitria','mastyla','gidr'))
def calc(vh):
    vatp=vh.get('vat_payer',P['overheads'].get('vat_payer',False))
    kmat=(1+Mp['transport_pct']/100)*(1+Mp['zsv_pct']/100)/(1.2 if (vatp and Mp['prices_include_vat']) else 1)
    rows=[];T={'zp':0,'mash':0,'mash_zp':0,'mat':0}; miss=[]
    for it in vh['items']:
        d,n=norm(it['zb'],it['c']); q=it['q']; g=n.get('r') or P['labor']['base_grade']
        r=rate(P,g); zp=(n.get('l') or 0)*q*r
        mash=0;mzp=0;mat=0;det=[];lab3=0
        for x in n['x']:
            k,qq=x[0],x[1]; fl=x[2] if len(x)>2 else ''
            nm,u=d['res'][k]; code=k.split('|')[0]
            if qq is None: det.append([code,nm,u,None,None,None,'немає кількості в нормі']); continue
            Q=qq*q
            if code=='3': lab3=Q
            if code in ('1','2','3'): continue
            if u=='маш.год':
                mc=norm_mcode(code); m=R.get(mc) or R.get(code)
                if not m: miss.append(f'{it["c"]}: машина {code} {nm}'); det.append([code,nm,u,Q,None,None,'немає в РКНЕМ']); continue
                if 'e' in fl:
                    pr=energy_only(m); mat+=Q*pr; det.append([code,nm,u,Q,round(pr,2),round(Q*pr,2),'довідково: лише енергоносії → матеріали'])
                else:
                    mm=MG[m['c']]; mash+=Q*mm['t']; mzp+=Q*mm['zp']; det.append([code,nm,u,Q,mm['t'],round(Q*mm['t'],2),'маш.год',mm['zp']])
                continue
            pm=MAT.get(k)
            if not pm: miss.append(f'{it["c"]}: {nm} ({u})'); det.append([code,nm,u,Q,None,None,'НЕМАЄ ЦІНИ']); continue
            pr=pm['p']*kmat; mat+=Q*pr; det.append([code,nm,u,Q,round(pr,2),round(Q*pr,2),pm['q']])
        rows.append({'zb':it['zb'],'c':it['c'],'n':n['n'],'q':q,'lab_h':round((n.get('l') or 0)*q,2),'lab3_h':round(lab3,2),'unit':(d['groups'].get(n['g'],{}).get('v') or '').replace('мЗ','м3'),'grade':g,'rate':round(r,2),
                     'zp':round(zp,2),'mash':round(mash,2),'mash_zp':round(mzp,2),'mat':round(mat,2),'pr':round(zp+mash+mat,2),'det':det})
        T['zp']+=zp;T['mash']+=mash;T['mash_zp']+=mzp;T['mat']+=mat
    O=P['overheads']; pv=T['zp']+T['mash']+T['mat']
    zvv=pv*O['zvv_pct']/100; adm=pv*O['adm_pct']/100; prib=pv*O['profit_pct']/100; riz=pv*O.get('risk_pct',0)/100
    bez=pv+zvv+adm+prib+riz; vat=bez*0.2 if vatp else 0
    S={k:round(v,2) for k,v in dict(pryami=pv,zp=T['zp'],mash=T['mash'],mash_zp=T['mash_zp'],mat=T['mat'],zvv=zvv,adm=adm,prybutok=prib,ryzyky=riz,bez_pdv=bez,pdv=vat,razom=bez+vat).items()}
    return {'name':vh.get('name',''),'date':P['date'],'params':{'ZP_3_8':P['labor']['monthly_wage'],'hours':P['labor']['hours_per_month'],'kmat':round(kmat,4),'vat_payer':vatp,'transport_pct':Mp['transport_pct'],'zsv_pct':Mp['zsv_pct']},'rows':rows,'sum':S,'missing':miss}
if __name__=='__main__':
    r=calc(json.load(open(sys.argv[1])))
    if len(sys.argv)>2: json.dump(r,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
    for x in r['rows']: print(f"{x['zb']} {x['c']:9} q={x['q']:<5} ЗП {x['zp']:>10.2f}  маш {x['mash']:>9.2f}  мат {x['mat']:>10.2f}  = {x['pr']:>10.2f}  ({x['lab_h']} люд.год × {x['rate']} грн, р.{x['grade']})")
    print(r['sum']); print('НЕМАЄ ЦІН:',r['missing'])
