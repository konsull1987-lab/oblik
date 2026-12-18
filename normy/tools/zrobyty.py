"""Кошторис «під ключ»: python3 tools/zrobyty.py vhid.json vyhid.xlsx [--forms=kosht,akt]
vhid.json: {"name": "...", "vat_payer": false, "meta": {...поля шапки...},
            "items": [{"zb":"РЕКНб-15","c":"15-36-2","q":1.5, "k":["Г1.2"], "demontazh":"zb", "remont":true}]}
q — в одиницях норми (100 м2 → 1,5 = 150 м2). Друкує суми й ресурси без ціни."""
import json, sys, os, subprocess, tempfile
T = os.path.dirname(os.path.abspath(__file__)); N = os.path.dirname(T)
args = [a for a in sys.argv[1:] if not a.startswith('--')]; flags = [a for a in sys.argv[1:] if a.startswith('--')]
vh = json.load(open(args[0])); out = args[1]
d = tempfile.mkdtemp(); rj = f'{d}/r.json'; mj = f'{d}/m.json'
json.dump(vh.get('meta', {}), open(mj, 'w'), ensure_ascii=False)
env = dict(os.environ, NORMY=N)
p = subprocess.run([sys.executable, f'{T}/kosht.py', args[0], rj], env=env, capture_output=True, text=True)
print(p.stdout[-3000:], p.stderr[-2000:])
subprocess.run([sys.executable, f'{T}/kb_forms.py', rj, mj, out] + (flags or ['--forms=kosht,akt']), check=True)
r = json.load(open(rj))
print('РАЗОМ без ПДВ:', r['sum']['bez_pdv'], '| з ПДВ:', r['sum']['razom'])
S = r['sum']; bud = S['bez_pdv']  # інші витрати (розділ V) поки не заповнюються автоматично
print('Для oblik_kb_act_save: sum =', json.dumps({'bez_pdv': S['bez_pdv'], 'budivelni': bud, 'inshi': 0, 'pdv': S['pdv'], 'razom': S['razom']}))
if r['missing']: print('БЕЗ ЦІНИ (додати в tsiny/materialy.json або вказати ціну):', *r['missing'], sep='\n  ')
