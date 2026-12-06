import json,pathlib
root=pathlib.Path(__file__).resolve().parent
m=json.loads((root/'run.json').read_text())
people={
'Alhaitham':('Tall Male','reserved and self-assured scholar'), 'Arataki Itto':('Tall Male','boisterous and good-hearted leader'), 'Candace':('Tall Female','calm and protective village guardian'), 'Chasca':('Tall Female','confident and level-headed mediator'), 'Chongyun':('Medium Male','earnest and composed exorcist'), 'Clorinde':('Tall Female','restrained and steadfast duelist'), 'Cyno':('Medium Male','serious and loyal general with a dry wit'), 'Dehya':('Tall Female','forthright, brave and caring mercenary'), 'Emilie':('Tall Female','observant, composed and elegant perfumer'), 'Escoffier':('Tall Female','focused, refined and passionate chef'), 'Eula':('Tall Female','proud, reserved and sincere knight'), 'Freminet':('Medium Male','shy and thoughtful diver'), 'Gaming':('Medium Male','warm, energetic and friendly performer'), 'Gorou':('Medium Male','earnest, loyal and diligent general'), 'Jean':('Tall Female','devoted, dignified and compassionate knight')}
acts={
'smug':'a knowing half-smile and confident gaze; shift weight subtly, with the right hand near the hip and left arm relaxed',
'pride':'a proud but natural smile, raised chin and open shoulders; right hand lightly over the chest, left hand relaxed at the side',
'anger':'controlled anger with lowered brows and one firm closed mouth; a steady stance, right hand in a loose fist near the waist, left hand relaxed',
'grief':'a deeply sorrowful downcast gaze and small closed mouth; shoulders lowered, right hand near the heart, left hand at the side',
'disgust':'restrained disgust, with a small closed displeased mouth and slight nose scrunch; lean back slightly, right hand near the torso, left arm relaxed',
'disappointment':'quiet disappointment with downcast eyes and a subdued mouth; lowered shoulders, both hands resting apart at the sides',
'relief':'visible relief with softened eyes and a relaxed smile; shoulders easing, right hand lightly against the chest, left hand open near the waist',
'admiration':'sincere admiration with attentive eyes and a small impressed smile; a slight forward turn, right hand open near the chest, left hand relaxed',
'gratitude':'warm gratitude with an appreciative smile; a modest forward inclination, right hand over the heart, left hand relaxed',
'caring':'gentle concern and a reassuring smile; right hand open near the chest and left hand relaxed at the side',
'love-1':'open affectionate warmth with a joyful smile and raised brows; right hand near the heart, left arm relaxed. Both eyes visibly open, each with one solid white heart-shaped pupil centered inside its intact original coloured iris, retaining iris border and detail; hearts are pupils, not highlights or floating symbols',
'desire-1':'tasteful yearning affection, flushed cheeks, parted lips and a hopeful gaze; lean slightly forward, right hand near the heart, left hand relaxed. Both eyes visibly open, each with one solid white heart-shaped pupil centered inside its intact original coloured iris, retaining iris border and detail; hearts are pupils, not highlights or floating symbols'}
for name in m['characters']:
 body,personality=people[name]
 for emotion,act in acts.items():
  eye='' if emotion.endswith('-1') else 'Keep the character’s normal pupils.'
  prompt=f'Use case: stylized-concept. Create one full-body visual-novel sprite of {name} from Genshin Impact expressing {emotion}. The supplied explicitly approved neutral is the sole image reference: preserve the exact identity, skin tone, hair, eyes, costume, accessories, rendering and {body} build. Character acting: portray {name} as a {personality}; show {act}. Adapt the acting to the character, varying the pose and body language while maintaining the neutral’s proportions without lengthening the torso or legs. Hands have a palm, four fingers and a separate opposable thumb, naturally articulated and separate from nearby clothing; avoid extreme foreshortening. Exactly two legs and two feet belonging to one pelvis, in an uncomplicated balanced stance. One coherent mouth. {eye} Complete silhouette including hair, headwear, hands, costume and shoes, 92–96% visible height with 2–4% top and bottom padding. Genuine transparent background. No scenery, ground shadow, floating effects, floating hearts, text, labels, watermark, weapons or additional characters.'
  p=root/'prompts'/name/(emotion+'.txt'); p.write_text(prompt+'\n'); ref=m['characters'][name]['reference']; m['jobs'][name+' '+emotion]={'character':name,'emotion':emotion,'status':'planned','prompt':str(p),'arguments':{'prompt':prompt,'referenced_image_paths':[ref],'transparent_background':True}}
(root/'run.json').write_text(json.dumps(m,indent=2)+'\n')
print('Prepared',len(m['jobs']),'independent image requests.')
