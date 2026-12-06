import json,hashlib,pathlib,shutil
root=pathlib.Path(__file__).resolve().parent
project=root.parent
live=pathlib.Path('/Users/alexachan/Documents/ChatGPT/Test/SillyTavern/data/default-user/characters')
names=['Alhaitham','Arataki Itto','Candace','Chasca','Chongyun','Clorinde','Cyno','Dehya','Emilie','Escoffier','Eula','Freminet','Gaming','Gorou','Jean']
expected=set('neutral joy annoyance confusion love desire excitement sadness fear embarrassment'.split()); previous=set(json.loads((project/'2026-11-15-ten-character-expansion/run.json').read_text())['characters']); prior=json.loads((project/'2026-10-29-missing-neutrals/run.json').read_text()); m={'date':'2026-11-17','request':'pick 15 more characters and do the same. don’t stop until you have 12 new sprites for each or until you get rate limited by image gen','status':'in_progress','characters':{},'jobs':{},'failures':[]}
for name in names:
 assert name not in previous
 imgs=sorted(x.name for x in (live/name).iterdir() if x.is_file() and x.suffix.lower() in ('.png','.webp')); assert len(imgs)==10 and {pathlib.Path(x).stem for x in imgs}==expected,(name,imgs)
 c=prior['characters'][name]; a=c['approval']; assert a['status']=='approved' and a.get('message') and a['candidate_sha256']; src=pathlib.Path(a['candidate']); assert hashlib.sha256(src.read_bytes()).hexdigest()==a['candidate_sha256']; dest=root/'references'/name/'approved-neutral.png'; dest.parent.mkdir(parents=True,exist_ok=True); shutil.copyfile(src,dest)
 for folder in ['raw','sprites','prompts']: (root/folder/name).mkdir(parents=True,exist_ok=True)
 m['characters'][name]={'inventory_at_start':imgs,'neutral_approval':a,'approval_record':str(project/'2026-10-29-missing-neutrals/run.json'),'reference':str(dest),'reference_sha256':a['candidate_sha256']}
(root/'run.json').write_text(json.dumps(m,indent=2)+'\n')
