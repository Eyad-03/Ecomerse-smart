#!/usr/bin/env python3
"""يستخرج مفاتيح الترجمة المستخدمة في src/app ويُبلغ عن الناقص في ar.json و en.json."""
import re, glob, json, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ar = json.load(open(os.path.join(root, 'public/assets/i18n/ar.json'), encoding='utf8'))
en = json.load(open(os.path.join(root, 'public/assets/i18n/en.json'), encoding='utf8'))
PREFIXES = {k.split('.')[0] for k in ar}
used = set()
for f in glob.glob(os.path.join(root, 'src/app/**/*.ts'), recursive=True):
    s = open(f, encoding='utf8').read()
    for m in re.finditer(r"""['"`]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_\-/]+)+)['"`]""", s):
        k = m.group(1)
        if k.split('.')[0] in PREFIXES and not k.endswith(('.ts', '.js', '.json')): used.add(k)
missing = sorted(k for k in used if k not in ar or k not in en)
print(f'used≈{len(used)} defined={len(ar)}')
print('missing:', missing if missing else 'none')
print('only-in-one-language:', sorted(set(ar) ^ set(en)) or 'none')
