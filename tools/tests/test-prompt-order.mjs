// Checks the AI Config prompt-order bridge (extension/genshin-dialogue-ui/prompt-order.js). Run: node tools/tests/test-prompt-order.mjs
const {syncPromptOrder,clearPromptOrder,ORDERED}=await import(new URL('../../extension/genshin-dialogue-ui/prompt-order.js', import.meta.url));
const {FEATURE_KEYS}=await import(new URL('../../extension/genshin-dialogue-ui/feature-switches.js', import.meta.url));
const check=(n,ok)=>{console.log(ok?'PASS':'FAIL',n);if(!ok)process.exitCode=1;};
let saves=0;const settings={prompts:[{identifier:'main',content:'Main'},{identifier:'chatHistory',marker:true}],prompt_order:[{character_id:100001,order:[{identifier:'main',enabled:true},{identifier:'chatHistory',enabled:true},{identifier:'jailbreak',enabled:true}]}]};
const prefs=Object.fromEntries(FEATURE_KEYS.map(key=>[key,false]));
const ctx={mainApi:'openai',chatCompletionSettings:settings,extensionSettings:{genshin_dialogue_ui:prefs},extensionPrompts:{},saveSettingsDebounced:()=>saves++};
const store={style:'S1',character:'C1',systems:'Y1'};const ed={read:id=>store[id],write:(id,t)=>{store[id]=t;}};
check('text completion is left alone',syncPromptOrder({mainApi:'textgenerationwebui'},{},ed)===false);
syncPromptOrder(ctx,{silly_teyvat_combat:'K'},ed);
check('all groups off leaves a fresh native prompt list alone',settings.prompts.length===2&&saves===0);
prefs.roleplayPromptsEnabled=true;
check('chat completion uses the order',syncPromptOrder(ctx,{silly_teyvat_world_scale:'W',silly_teyvat_combat:'K'},ed)===true);
const order=settings.prompt_order[0].order.map(e=>e.identifier);
check('entries inserted next to anchors',JSON.stringify(order)===JSON.stringify(['main','silly_teyvat_rp_character','silly_teyvat_rp_systems','silly_teyvat_trust','silly_teyvat_twins','silly_teyvat_enemy_persona','chatHistory','silly_teyvat_rp_style','silly_teyvat_world_scale','silly_teyvat_combat','jailbreak']));
const p=k=>settings.prompts.find(x=>x.identifier===k);
check('text written',p('silly_teyvat_rp_style').content==='S1'&&p('silly_teyvat_world_scale').content==='W');
// user reorders and edits in AI Config
const o=settings.prompt_order[0].order;o.unshift(o.splice(o.findIndex(e=>e.identifier==='silly_teyvat_rp_style'),1)[0]);p('silly_teyvat_rp_style').content='Edited in AI Config';
syncPromptOrder(ctx,{},ed);
check('AI Config edit flows to the extension',store.style==='Edited in AI Config');
check('user order kept',o[0].identifier==='silly_teyvat_rp_style');
store.character='C2';syncPromptOrder(ctx,{},ed);
check('extension edit flows to AI Config',p('silly_teyvat_rp_character').content==='C2');
syncPromptOrder(ctx,{silly_teyvat_combat:''},ed);check('dynamic prompt overwritten',p('silly_teyvat_combat').content==='');
const beforePreset={...store};
ctx.chatCompletionSettings={prompts:[],prompt_order:[],preset_settings_openai:'Fresh preset'};
syncPromptOrder(ctx,{},ed);
check('a fresh preset uses all three saved prompts',ORDERED.filter(entry=>entry.editable).every(entry=>
    ctx.chatCompletionSettings.prompts.find(prompt=>prompt.identifier===entry.key)?.content===beforePreset[entry.editable]));
check('a fresh preset does not overwrite extension preferences',JSON.stringify(store)===JSON.stringify(beforePreset));
ctx.chatCompletionSettings.prompts.find(prompt=>prompt.identifier==='silly_teyvat_rp_style').content='';
syncPromptOrder(ctx,{},ed);
check('clearing a prompt deliberately in AI Config is still an edit',store.style==='');
store.style=beforePreset.style;
ctx.chatCompletionSettings=settings;
o[0].enabled=false;ctx.extensionPrompts.silly_teyvat_combat={value:'K'};ctx.extensionPrompts.foreign={value:'Other extension'};
prefs.roleplayPromptsEnabled=false;
syncPromptOrder(ctx,{},ed);
check('all groups off removes existing prompt entries and native injections',ORDERED.every(i=>!p(i.key))&&!ctx.extensionPrompts.silly_teyvat_combat&&ctx.extensionPrompts.foreign.value==='Other extension');
prefs.roleplayPromptsEnabled=true;
syncPromptOrder(ctx,{},ed);
check('re-enable restores placement, enable switch and editable text',o[0].identifier==='silly_teyvat_rp_style'&&o[0].enabled===false&&p('silly_teyvat_rp_character').content==='C2');
clearPromptOrder(ctx);
check('unload removes entries from the native order',ORDERED.every(i=>!p(i.key))&&!o.some(entry=>entry.identifier.startsWith('silly_teyvat_')));
syncPromptOrder(ctx,{},ed);check('reload writes them back without adopting blanks',p('silly_teyvat_rp_character').content==='C2'&&store.character==='C2');
// Simulating a page reload: fresh prompt objects hold the previous session's text, WeakMap is empty.
const reloaded={prompts:settings.prompts.map(item=>({...item})),prompt_order:structuredClone(settings.prompt_order)};
ctx.chatCompletionSettings=reloaded;
store.style='Local edit before first sync';
syncPromptOrder(ctx,{},ed,{preferLocal:true});
check('Settings edit before initial sync pushes local text to AI Config',reloaded.prompts.find(x=>x.identifier==='silly_teyvat_rp_style').content==='Local edit before first sync'&&store.style==='Local edit before first sync');
// Bundled default upgrade on reload: AI Config still holds what Silly Teyvat last wrote, while extension default changed.
const upgraded={prompts:reloaded.prompts.map(item=>({...item})),prompt_order:structuredClone(reloaded.prompt_order)};
ctx.chatCompletionSettings=upgraded;
store.systems='Y2';
syncPromptOrder(ctx,{},ed);
check('bundled default update across reload overwrites unchanged AI Config text',upgraded.prompts.find(x=>x.identifier==='silly_teyvat_rp_systems').content==='Y2'&&store.systems==='Y2');
