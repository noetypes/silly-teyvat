from PIL import Image
from pathlib import Path
import hashlib,json,zipfile
root=Path(__file__).resolve().parent
manifest=json.loads((root/'run.json').read_text())
emotions=['smug','pride','anger','grief','disgust','disappointment','relief','admiration','gratitude','caring','love-1','desire-1']
assert len(manifest['jobs'])==120,len(manifest['jobs'])
(root/'previews').mkdir(exist_ok=True); (root/'archives').mkdir(exist_ok=True)
for name in manifest['characters']:
 files=[]; full=Image.new('RGBA',(4*300,3*540),(0,0,0,0)); face=Image.new('RGBA',(4*280,3*280),(0,0,0,0))
 for i,emotion in enumerate(emotions):
  job=manifest['jobs'][name+' '+emotion]; p=Path(job['output']); raw=Path(job['raw']); im=Image.open(p); im.load(); assert im.format=='PNG' and 'A' in im.getbands() and im.getchannel('A').getextrema()[0]==0,(name,emotion); h=hashlib.sha256(p.read_bytes()).hexdigest(); assert h==job['sha256']==hashlib.sha256(raw.read_bytes()).hexdigest(); job['dimensions']=list(im.size); job['technical_check']='PNG with alpha including transparent pixels; hash verified'; files.append(p)
  rgba=im.convert('RGBA'); thumb=rgba.copy(); thumb.thumbnail((280,520),Image.Resampling.LANCZOS); x=(i%4)*300+(300-thumb.width)//2; y=(i//4)*540+(540-thumb.height)//2; full.alpha_composite(thumb,(x,y))
  crop=rgba.crop((int(rgba.width*.16),0,int(rgba.width*.84),int(rgba.height*.31))); crop.thumbnail((260,260),Image.Resampling.LANCZOS); x=(i%4)*280+(280-crop.width)//2; y=(i//4)*280+(280-crop.height)//2; face.alpha_composite(crop,(x,y))
 full.save(root/'previews'/f'{name}-full.png'); face.save(root/'previews'/f'{name}-faces.png')
 with zipfile.ZipFile(root/'archives'/f'{name}-12-candidates.zip','w',zipfile.ZIP_DEFLATED) as z:
  for p in files:z.write(p,p.name)
manifest['status']='120 candidates generated; awaiting user visual review'; manifest['review']={'order':emotions,'full_sheet':'4 columns, 3 rows, 300x540 cells; each original proportionally fit to 280x520, centered; transparent background','face_sheet':'4 columns, 3 rows, 280x280 cells; crop original x=16% to 84%, y=0% to 31%, proportionally fit to 260x260, centered; transparent background','approval':'New expressions are unapproved review candidates. No live installation.'}
(root/'run.json').write_text(json.dumps(manifest,indent=2)+'\n')
with zipfile.ZipFile(root/'archives'/'all-120-candidates.zip','w',zipfile.ZIP_DEFLATED) as z:
 for name in manifest['characters']:
  for emotion in emotions:
   p=root/'sprites'/name/(emotion+'.png'); z.write(p,str(p.relative_to(root/'sprites')))
with zipfile.ZipFile(root/'archives'/'review-and-provenance.zip','w',zipfile.ZIP_DEFLATED) as z:
 for item in ['run.json','README.md','record-result.py','prepare-review.py']:
  p=root/item
  if p.exists():z.write(p,p.name)
 for dirname in ['references','prompts','previews']:
  for p in (root/dirname).rglob('*'):
   if p.is_file():z.write(p,str(p.relative_to(root)))
print('Verified',len(manifest['jobs']),'PNG files with transparency and matching raw hashes; generated 20 sheets and 11 image archives.')
