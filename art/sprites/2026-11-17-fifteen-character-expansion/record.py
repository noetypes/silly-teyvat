import base64,fcntl,hashlib,json,pathlib,shutil,struct,sys
root=pathlib.Path(__file__).resolve().parent
p=json.loads(base64.b64decode(sys.argv[1])); name=p['character']; emotion=p['emotion']; key=name+' '+emotion
if p['type']=='success':
 source=pathlib.Path(p['source']); raw=root/'raw'/name/(emotion+'.png'); out=root/'sprites'/name/(emotion+'.png'); shutil.copyfile(source,raw); shutil.copyfile(raw,out); b=raw.read_bytes(); assert b[:8]==b'\x89PNG\r\n\x1a\n'; w,h,depth,color=struct.unpack('>IIBB',b[16:26]); sha=hashlib.sha256(b).hexdigest()
with (root/'manifest.lock').open('a') as lock:
 fcntl.flock(lock,fcntl.LOCK_EX); m=json.loads((root/'run.json').read_text()); j=m['jobs'][key]
 if p['type']=='success': j.update({'status':'candidate_pending_user_review','tool':'image_gen.imagegen','tool_output':str(source),'raw':str(raw),'output':str(out),'sha256':sha,'dimensions':[w,h],'png_color_type':color})
 else:
  j['status']='generation_error'; j['error']=p['error']; m['failures'].append({'job':key,'error':p['error']});
  if p.get('rate_limit'):m['status']='rate_limited'
 (root/'run.json').write_text(json.dumps(m,indent=2)+'\n')
