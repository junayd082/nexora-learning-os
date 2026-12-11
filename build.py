import json, sys, re
audio = sys.argv[1] if len(sys.argv) > 1 else 'voice/'
s = json.load(open('src/script.json'))
script = {k: [{'text': l['text']} for l in v] for k, v in s.items()}
try: man = json.load(open('voice/manifest.json'))
except Exception:
    man = {}
    for line in open('/tmp/tts.log'):
        p = line.split()
        if len(p) >= 3 and p[0] in ('heart', 'michael'): man.setdefault(p[0], {})[p[1]] = float(p[2])
t = open('src/template.html').read()
t = t.replace('/*SCRIPT*/{}', json.dumps(script, ensure_ascii=False)).replace('/*MANIFEST*/{}', json.dumps(man)).replace("/*AUDIO*/'voice/'", json.dumps(audio))
open('index.html', 'w').write(t)
print('built', len(t), 'bytes; clips', {k: len(v) for k, v in man.items()})
