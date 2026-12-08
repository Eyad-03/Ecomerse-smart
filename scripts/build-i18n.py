#!/usr/bin/env python3
"""يبني public/assets/i18n/{ar,en}.json من ملفات i18n-src/*.txt (key|ar|en في كل سطر).
المفاتيح مسطّحة (تحتوي نقاطًا) وهذا مدعوم في ngx-translate."""
import json, glob, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ar, en = {}, {}
for f in sorted(glob.glob(os.path.join(root, 'i18n-src', '*.txt'))):
    for n, ln in enumerate(open(f, encoding='utf8'), 1):
        ln = ln.rstrip('\n')
        if not ln.strip() or ln.startswith('#'): continue
        p = ln.split('|')
        if len(p) != 3: raise SystemExit(f'{f}:{n}: expected key|ar|en')
        ar[p[0]], en[p[0]] = p[1], p[2]
out = os.path.join(root, 'public', 'assets', 'i18n')
os.makedirs(out, exist_ok=True)
for name, d in (('ar', ar), ('en', en)):
    json.dump(d, open(os.path.join(out, name + '.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1, sort_keys=True)
print(f'{len(ar)} keys')
