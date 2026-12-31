"""Makes data/aurylenes.json and data/solutions.json from saved copies of endfieldtools.dev's own files.
Run: python tools/make-data.py <folder>   (data/map_mapNN-data.json, puzzles.json, extra/sealed-crates.json)
Nothing here is guessed: a chest without an answer on the site gets none."""
import json, os, sys
src, here = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
load = lambda *p: json.load(open(os.path.join(src, *p), encoding='utf8'))
AURYLENE = {'int_collection_coin', 'int_collection_coin_puzzle', 'int_collection_coin_hongshan_dynamic', 'int_collection_coin_hongshan_static', 'int_sweet_pie_collection_coin_dynamic'}
points = {p['id']: p for m in ('map01', 'map02') for p in load('data', f'map_{m}-data.json')['poiData']}
spot = lambda p: {k: float(p['position'][k]) for k in 'xyz'}

aurylenes = []
for p in points.values():
    if p['entityType'] in AURYLENE:
        a = {'id': p['id'], 'map': p['id'].split('_')[0], 'level': p['sceneId'], 'type': 'Aurylene', **spot(p)}
        if p['entityType'].endswith('_puzzle'): a['puzzle'] = True
        aurylenes.append(a)

out, seen = [], set()
def add(kind, src_item, **more):
    i, at = src_item.get('poiId'), src_item.get('at')
    where = {'id': i, 'map': i.split('_')[0], **spot(points[i])} if i else {'map': 'map02', 'x': at[0], 'z': at[1]}
    key = (kind, i or tuple(at))
    if key in seen: return
    seen.add(key); out.append({'kind': kind, **where, **{k: v for k, v in more.items() if v is not None}})
for area in load('puzzles.json').values():
    for s in area['lanterns']['list']: add('lantern', s, grid=s['grid'], missing=s.get('missing'))
    for s in area['kaleidographs']['list']: add('kaleidograph', s, panels=s['panels'], answers=s['answers'])
    for s in area['plates']['list']: add('plate', s, plates=s['plates'], sequence=s['sequence'], missing=s.get('missing'), title=(s.get('title') or {}).get('name'))
    for s in area['works']: add('work', s, object=s.get('object'))
    for s in area['pillars']['list']: add('pillar', s, boards=s['boards'], roars=s.get('roars'), title=s['title']['name'])
    for s in area['bugs']['list']: add('bug', s, aim=s['aim'], passes=s['passes'], end=s['end'], others=s.get('others'))
    for s in area['fogs']['list']: add('fog', s)
for i, seals in load('extra', 'sealed-crates.json')['crates'].items():
    c = spot(points[i]); add('seal', {'poiId': i}, seals=[[round(c['x'] + x / 10, 2), round(c['y'] + y / 10, 2), round(c['z'] + z / 10, 2)] for x, y, z in seals]) # the site keeps tenths of a metre from the crate

def write(name, rows):
    with open(os.path.join(here, name), 'w', encoding='utf8', newline='\n') as f: f.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
write('aurylenes.json', aurylenes); write('solutions.json', out)
from collections import Counter
print(len(aurylenes), 'Aurylenes', Counter(a['map'] for a in aurylenes)); print(len(out), 'solutions', Counter(s['kind'] for s in out))
