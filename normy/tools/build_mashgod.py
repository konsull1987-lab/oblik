import json,sys
from tsiny_lib import *
P=load_params(sys.argv[1]); R=json.load(open(sys.argv[2]))['machines']
out={}
for m in R:
    c=mach_cost(P,m); out[m['c']]={'g':m.get('grade'),'t':c['total'],'zp':c['zp'],'p':c['parts']}
json.dump({'date':P['date'],'n':len(out),'m':out},open(sys.argv[3],'w'),ensure_ascii=False,separators=(',',':'))
print(len(out))
for k in ('201-0012','202-1141','204-0502','270-0135','270-0115','203-1080','270-0106','203-0850'):
    print(k, out.get(k))
