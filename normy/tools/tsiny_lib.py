"""Спільні функції цін для кошторисів за КНУ (Настанова, наказ Мінрегіону № 281 зі змінами)."""
import json, os, math
D=os.path.dirname(os.path.abspath(__file__))
def load_params(p): return json.load(open(p))
def grade_coef(P,g):
    k=P['labor']['grade_coef']; g=round(float(g),1)
    if str(g) in k: return k[str(g)]
    ks=sorted((float(a),b) for a,b in k.items())
    for (a1,b1),(a2,b2) in zip(ks,ks[1:]):
        if a1<=g<=a2: return b1+(b2-b1)*(g-a1)/(a2-a1)
    return ks[-1][1] if g>ks[-1][0] else ks[0][1]
def rate(P,g):
    L=P['labor']; base=L['monthly_wage']/L['hours_per_month']
    return base*grade_coef(P,g)/grade_coef(P,L['base_grade'])
def mach_cost(P,m):
    """Вартість маш.год за п.5.6 (без амортизації, частин і матеріалів ремонту, якщо їх не задано)."""
    E=P['energy']; g=m.get('grade') or P['labor']['base_grade']; r=rate(P,g)
    dl=1+E['fuel_delivery_pct']/100
    dkg=E['diesel_uah_l']/E['diesel_kg_per_l']*dl; pkg=E['petrol_uah_l']/E['petrol_kg_per_l']*dl
    d=m.get('diesel') or 0; b=m.get('petrol') or 0
    lub=lambda q,k1: q*(k1*E['motor_oil_uah_kg']+0.004*E['grease_uah_kg']+0.015*E['gear_oil_uah_kg'])
    c={
     'zp_mash':(m.get('lab') or 0)*r,
     'palyvo':d*dkg+b*pkg,
     'el':(m.get('el') or 0)*E['electricity_uah_kwh'],
     'povitria':(m.get('air') or 0)*E['air_uah_m3'],
     'mastyla':lub(d,0.044)+lub(b,0.035) if (d or b) else (m.get('oil') or 0)*E['motor_oil_uah_kg'],
     'gidr':(m.get('hydr') or 0)*E['hydraulic_uah_kg'],
     'zp_remont':(m.get('rep') or 0)*r,
     'zp_perebaz':(m.get('move') or 0)*r,
    }
    rent=P['machines'].get('rent',{}).get(m['c'])
    if rent:
        return {'total':float(rent),'zp':round((m.get('lab') or 0)*r,2),'parts':{'orenda':float(rent)},'src':'оренда'}
    am=P['machines'].get('own',{}).get(m['c'],{})
    c['amort']=am.get('amort',0); c['chastyny']=am.get('parts',0); c['mat_remont']=am.get('rep_mat',0)
    tot=sum(c.values()); zp=c['zp_mash']
    return {'total':round(tot,2),'zp':round(zp,2),'parts':{k:round(v,2) for k,v in c.items()}}

# Старі шифри машин у РЕКНму, яких немає в РКНЕМ під цим шифром, → шифр РКНЕМ з тією ж назвою
MCODE_ALIAS = {'200-0063': '233-0330', '270-0129': '233-0325'}
def norm_mcode(c):
    if c in MCODE_ALIAS: return MCODE_ALIAS[c]
    a,_,b=c.partition('-')
    if b.isdigit(): return f"{a}-{int(b):04d}"
    return c
