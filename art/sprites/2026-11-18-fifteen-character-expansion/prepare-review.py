from PIL import Image
from pathlib import Path
import hashlib,json,zipfile
root=Path(__file__).resolve().parent
m=json.loads((root/'run.json').read_text()); emotions=['smug','pride','anger','grief','disgust','disappointment','relief','admiration','gratitude','caring','love-1','desire-1']; expected=set('neutral annoyance smug confusion love excitement joy fear pride desire anger grief sadness disgust disappointment relief admiration gratitude embarrassment caring love-1 desire-1'.split())
assert len(m['characters'])==15 and len(m['jobs'])==180 and not m['failures']; (root/'previews').mkdir(exist_ok=True); (root/'archives').mkdir(exist_ok=True)
for name,c in m['characters'].items():
 ref=Path(c['reference']); assert hashlib.sha256(ref.read_bytes()).hexdigest()==c['reference_sha256']==c['neutral_approval']['candidate_sha256']; assert c['neutral_approval']['status']=='approved' and c['neutral_approval']['message']; old={Path(f).stem for f in c['inventory_at_start']}; assert len(old)==10 and len(old|set(emotions))==22 and old.isdisjoint(emotions) and old|set(emotions)==expected
 full=Image.new('RGBA',(1200,1620),(0,0,0,0)); face=Image.new('RGBA',(1120,840),(0,0,0,0)); files=[]
 for i,emotion in enumerate(emotions):
  j=m['jobs'][name+' '+emotion]; assert j['status']=='candidate_pending_user_review'; assert j['arguments']['referenced_image_paths']==[str(ref)] and j['arguments']['transparent_background'] is True; assert Path(j['prompt']).read_text().strip()==j['arguments']['prompt']; p=Path(j['output']); raw=Path(j['raw']); b=p.read_bytes(); assert hashlib.sha256(b).hexdigest()==j['sha256']==hashlib.sha256(raw.read_bytes()).hexdigest(); im=Image.open(p); im.load(); assert im.format=='PNG' and 'A' in im.getbands() and im.getchannel('A').getextrema()[0]==0,(name,emotion,im.mode); assert list(im.size)==j['dimensions']; j['technical_check']='PNG alpha includes transparent pixels; output and raw hashes match'; files.append(p)
  im=im.convert('RGBA'); thumb=im.copy(); thumb.thumbnail((280,520),Image.Resampling.LANCZOS); full.alpha_composite(thumb,((i%4)*300+(300-thumb.width)//2,(i//4)*540+(540-thumb.height)//2)); crop=im.crop((int(im.width*.16),0,int(im.width*.84),int(im.height*.31))); crop.thumbnail((260,260),Image.Resampling.LANCZOS); face.alpha_composite(crop,((i%4)*280+(280-crop.width)//2,(i//4)*280+(280-crop.height)//2))
 full.save(root/'previews'/f'{name}-full.png'); face.save(root/'previews'/f'{name}-faces.png')
 with zipfile.ZipFile(root/'archives'/f'{name}-12-candidates.zip','w',zipfile.ZIP_DEFLATED) as z:
  for p in files:z.write(p,p.name)
m['status']='180 candidates generated; awaiting user visual review'; m['review']={'order':emotions,'full_sheet':'4 columns, 3 rows, 300x540 cells; each original proportionally fit to 280x520, centered on transparent background','face_sheet':'4 columns, 3 rows, 280x280 cells; crop original x=16% to 84%, y=0% to 31%, proportionally fit to 260x260, centered on transparent background','approval':'New expressions are unapproved review candidates; not installed.'}; (root/'run.json').write_text(json.dumps(m,indent=2)+'\n')
with zipfile.ZipFile(root/'archives'/'all-180-candidates.zip','w',zipfile.ZIP_DEFLATED) as z:
 for name in m['characters']:
  for emotion in emotions:
   p=root/'sprites'/name/(emotion+'.png'); z.write(p,str(p.relative_to(root/'sprites')))
with zipfile.ZipFile(root/'archives'/'review-and-provenance.zip','w',zipfile.ZIP_DEFLATED) as z:
 for n in ['run.json','README.md','setup.py','prepare-jobs.py','record.py','prepare-review.py']:z.write(root/n,n)
 for n in ['references','prompts','previews']:
  for p in (root/n).rglob('*'):
   if p.is_file():z.write(p,str(p.relative_to(root)))
print('Verified 15 distinct ten-file inventories, 180 PNGs with alpha and matching raw hashes, all approved references, and the exact missing expressions. Built 30 sheets and 17 archives.')
