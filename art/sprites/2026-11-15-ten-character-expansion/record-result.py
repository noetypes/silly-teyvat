import base64, fcntl, hashlib, json, pathlib, shutil, sys
root=pathlib.Path(__file__).resolve().parent
payload=json.loads(base64.b64decode(sys.argv[1])); name=payload['character']; emotion=payload['emotion']; prompt=payload['prompt']; source=pathlib.Path(payload['source'])
raw=root/'raw'/name/(emotion+'.png'); output=root/'sprites'/name/(emotion+'.png')
shutil.copyfile(source,raw); shutil.copyfile(raw,output); (root/'prompts'/name/(emotion+'.txt')).write_text(prompt+'\n')
with (root/'manifest.lock').open('w') as lock:
 fcntl.flock(lock,fcntl.LOCK_EX)
 manifest=json.loads((root/'run.json').read_text())
 manifest['jobs'][name+' '+emotion]={'character':name,'emotion':emotion,'status':'candidate_pending_user_review','prompt':prompt,'arguments':{'prompt':prompt,'referenced_image_paths':[str(root/'references'/name/'approved-neutral.png')],'transparent_background':True},'raw':str(raw),'output':str(output),'tool_output':str(source),'sha256':hashlib.sha256(raw.read_bytes()).hexdigest()}
 (root/'run.json').write_text(json.dumps(manifest,indent=2)+'\n')
