import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.IDENTITY_PREVIEW_URL || 'http://127.0.0.1:8765';
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{
    const page=await browser.newPage();
    await page.route('**/scripts/openai.js',route=>route.fulfill({contentType:'text/javascript',body:`
        export function shouldTrigger(prompt,type){
            return !prompt?.injection_trigger?.length||prompt.injection_trigger.includes(type);
        }
        export const promptManager={shouldTrigger};
    `}));
    await page.goto(base+'/preview.html');
    await page.waitForFunction(()=>document.body.classList.contains('gi-enabled')&&document.querySelector('#gi-group-trust'));
    const result=await page.evaluate(async()=>{
        const ctx=SillyTavern.getContext(),prefs=ctx.extensionSettings.genshin_dialogue_ui;
        const {FEATURE_KEYS}=await import('./feature-switches.js');
        const {promptManager}=await import('/scripts/openai.js');
        const {trustPrompt}=await import('./trust.js');
        const {setRoleplayPrompt}=await import('./roleplay-prompts.js');
        ctx.mainApi='openai';
        ctx.chatCompletionSettings={prompts:[{identifier:'main',content:'Native'}],prompt_order:[{character_id:100001,order:[{identifier:'main',enabled:true}]}]};
        const {SETTINGS_UPDATED,CHARACTER_MESSAGE_RENDERED,CHAT_COMPLETION_PROMPT_READY,GENERATION_AFTER_COMMANDS}=ctx.eventTypes;
        await ctx.eventSource.emit(SETTINGS_UPDATED);
        const before=ctx.chatCompletionSettings.prompts.length;
        document.querySelector('#gi-toolbar [data-gi-action="toggle"]').click();
        const raw='Keep [trust +0.5] in the native message.';
        const node=[...document.querySelectorAll('#chat .mes[is_user="false"] .mes_text')].at(-1);
        node.textContent=raw;
        await ctx.eventSource.emit(CHARACTER_MESSAGE_RENDERED);
        const chat=[{role:'assistant',content:raw}];
        await ctx.eventSource.emit(CHAT_COMPLETION_PROMPT_READY,{chat});
        const off={allOff:FEATURE_KEYS.every(key=>prefs[key]===false),dom:node.textContent,model:chat[0].content,
            prompts:ctx.chatCompletionSettings.prompts.map(prompt=>prompt.identifier),keys:Object.keys(ctx.extensionPrompts)};
        const trust=document.querySelector('#gi-group-trust');
        trust.checked=true;trust.dispatchEvent(new Event('change',{bubbles:true}));
        const visibleWithTrust=node.textContent;
        const custom='Keep it short.',dialogue='I told her: Keep it short.';
        const native=ctx.chatCompletionSettings.prompts.find(prompt=>prompt.identifier==='main');
        native.content=custom;
        setRoleplayPrompt(ctx,'style',custom);
        const request=type=>{
            const ordered=ctx.chatCompletionSettings.prompt_order[0].order;
            const prompts=ordered.filter(entry=>entry.enabled).map(entry=>
                ctx.chatCompletionSettings.prompts.find(prompt=>prompt.identifier===entry.identifier));
            const included=prompts.filter(prompt=>prompt?.content&&promptManager.shouldTrigger(prompt,type));
            return {keys:included.map(prompt=>prompt.identifier),
                chat:[{role:'system',content:included.map(prompt=>prompt.content).join('\n\n')},{role:'user',content:dialogue}]};
        };
        await ctx.eventSource.emit(GENERATION_AFTER_COMMANDS,'normal',{});
        const trustText=trustPrompt(ctx),headline=trustText.split('\n')[0];
        const normal=request('normal');
        await ctx.eventSource.emit(CHAT_COMPLETION_PROMPT_READY,{chat:normal.chat});
        const trustOnly=trustText.length>0&&normal.chat[0].content.includes(headline)&&normal.chat[1].content===dialogue
            &&normal.keys.join(',')==='main,silly_teyvat_trust'&&normal.chat[0].content.startsWith(custom+'\n');
        const oldGroup=ctx.groupId,oldGroups=ctx.groups,oldWorld=ctx.chatMetadata.silly_teyvat_world,oldRegions=prefs.backgroundRegions;
        const enemy={name:'Pyro Abyss Mage',avatar:'Mage.png',data:{extensions:{silly_teyvat:{role:'enemy'}}}};
        const waypoint={id:'test',path:'/backgrounds/test.webp',label:'Test place',waypoint:{mapId:'teyvat',x:0,y:0}};
        ctx.characters.push(enemy);
        ctx.groupId='prompt-test';
        ctx.groups=[{id:ctx.groupId,members:[enemy.avatar],disabled_members:[]}];
        ctx.chatMetadata.silly_teyvat_world={regionId:'test',location:waypoint};
        prefs.backgroundRegions=[{id:'test',name:'Test region',locations:[waypoint]}];
        prefs.worldEnabled=true;prefs.battles=true;
        await ctx.eventSource.emit(GENERATION_AFTER_COMMANDS,'quiet',{});
        const quiet=request('quiet');
        await ctx.eventSource.emit(CHAT_COMPLETION_PROMPT_READY,{chat:quiet.chat});
        const quietOnly=quiet.keys.join(',')==='main'&&quiet.chat[0].content===custom&&quiet.chat[1].content===dialogue;
        await ctx.eventSource.emit(GENERATION_AFTER_COMMANDS,'quiet',{quietToLoud:true});
        const inCharacter=request('quiet').keys;
        ctx.mainApi='textgenerationwebui';
        await ctx.eventSource.emit(GENERATION_AFTER_COMMANDS,'quiet',{});
        const textQuiet=Object.values(ctx.extensionPrompts).every(prompt=>!prompt.value);
        await ctx.eventSource.emit(GENERATION_AFTER_COMMANDS,'normal',{});
        const textNormal=Object.entries(ctx.extensionPrompts).filter(([,prompt])=>prompt.value).map(([id])=>id);
        ctx.mainApi='openai';
        ctx.characters.pop();ctx.groupId=oldGroup;ctx.groups=oldGroups;ctx.chatMetadata.silly_teyvat_world=oldWorld;
        prefs.backgroundRegions=oldRegions;prefs.worldEnabled=false;prefs.battles=false;
        trust.checked=false;trust.dispatchEvent(new Event('change',{bubbles:true}));
        return {before,raw,off,visibleWithTrust,trustOnly,quietOnly,inCharacter,textQuiet,textNormal,restored:node.textContent,finalPrompts:ctx.chatCompletionSettings.prompts.map(prompt=>prompt.identifier)};
    });
    assert.ok(result.before>1,'the fixture began with ordered Teyvat prompts');
    assert.deepEqual(result.off,{allOff:true,dom:result.raw,model:result.raw,prompts:['main'],keys:[]});
    assert.equal(result.visibleWithTrust,'Keep  in the native message.');
    assert.equal(result.trustOnly,true,'Trust still reaches normal chat when Roleplay prompts are off');
    assert.equal(result.quietOnly,true,'quiet requests omit game context and preserve user dialogue');
    assert.ok(result.inCharacter.includes('silly_teyvat_world_scale')&&result.inCharacter.includes('silly_teyvat_combat'),
        'in-character quiet requests still get world and combat prompts');
    assert.equal(result.textQuiet,true,'quiet Text Completion requests omit game prompts');
    assert.ok(result.textNormal.includes('silly_teyvat_world_scale')&&result.textNormal.includes('silly_teyvat_combat'));
    assert.equal(result.restored,result.raw);
    assert.deepEqual(result.finalPrompts,['main']);
    const activeChat=await page.evaluate(()=>{
        const ctx=SillyTavern.getContext(),prefs=ctx.extensionSettings.genshin_dialogue_ui;
        // With the Scene CGs feature off, simulate a chat whose starter scenes have never been loaded.
        prefs.seededCGs=[];
        prefs.characterCGs={};
        const scenes=document.querySelector('#gi-group-cgs');
        scenes.checked=true;
        scenes.dispatchEvent(new Event('change',{bubbles:true}));
        return ctx.getCurrentChatId();
    });
    await page.waitForFunction(()=>SillyTavern.getContext().extensionSettings.genshin_dialogue_ui.characterCGs?.['Klee.png']?.length);
    assert.equal(await page.evaluate(()=>SillyTavern.getContext().getCurrentChatId()),activeChat,'enabling Scene CGs seeds the open chat without switching chats');
    const interrupted=await page.evaluate(async()=>{
        const ctx=SillyTavern.getContext(),prefs=ctx.extensionSettings.genshin_dialogue_ui,nativeFetch=window.fetch;
        const {NARRATOR_AVATAR}=await import('./narrator.js');
        ctx.characters.push({name:'Narrator',avatar:NARRATOR_AVATAR});
        const catalog=await (await nativeFetch('./assets/world-locations/catalog.json')).json();
        catalog.defaultMusicLibrary=[];
        delete ctx.chatMetadata.silly_teyvat_world;delete ctx.chatMetadata.silly_teyvat_cast;
        prefs.worldEnabled=true;prefs.starterLocationsVersion=0;
        let release;
        const started=new Promise(resolve=>{
            window.fetch=(url,options)=>{
                if(String(url).endsWith('/world-locations/catalog.json'))return new Promise(done=>{
                    release=()=>done(Response.json(catalog));resolve();
                });
                return nativeFetch(url,options);
            };
        });
        try{
            const opened=ctx.eventSource.emit(ctx.eventTypes.CHAT_CHANGED);
            await started;
            const world=document.querySelector('[data-gi-setting="worldEnabled"]');
            world.checked=false;world.dispatchEvent(new Event('change',{bubbles:true}));
            release();await opened;
            return {location:ctx.chatMetadata.silly_teyvat_world?.location?.id ?? null,catalogVersion:prefs.starterLocationsVersion};
        }finally{window.fetch=nativeFetch;}
    });
    assert.deepEqual(interrupted,{location:null,catalogVersion:0},'disabling travel cancels the pending opening location and catalog changes');
    const retry=await browser.newPage();
    const catalog='**/assets/character-properties.json';
    await retry.route(catalog,route=>route.fulfill({status:503}));
    const failure=retry.waitForEvent('pageerror');
    await retry.goto(base+'/preview.html');
    assert.match((await failure).message,/Character properties unavailable/);
    assert.equal(await retry.locator('#gi-root, #gi-settings').count(),0,'failed initialization leaves no partial mount');
    await retry.unroute(catalog);
    await retry.evaluate(async()=>{
        const {initialize}=await import('./index.js');
        await initialize({journeyAdapter:{async install(){return ()=>{};}}});
    });
    assert.equal(await retry.locator('body.gi-enabled #gi-root').count(),1);
    assert.equal(await retry.locator('#gi-settings').count(),1);
    const dormant=await retry.evaluate(async()=>{
        const extension=await import('./index.js'),ctx=SillyTavern.getContext();
        extension.dispose();
        const prefs=ctx.extensionSettings.genshin_dialogue_ui;
        Object.assign(prefs,{master:false,groupReplies:false,groupTrimmingHeld:true});
        ctx.powerUserSettings.disable_group_trimming=true;
        await extension.initialize();
        return {mounted:Boolean(document.querySelector('#gi-root')),held:prefs.groupTrimmingHeld,disabled:ctx.powerUserSettings.disable_group_trimming};
    });
    assert.deepEqual(dormant,{mounted:false,held:undefined,disabled:false},'a stale hold is restored even with the game switched off');
    console.log('Feature switches preserve Trust and native chat, and initialization recovers from a failed catalog request.');

    const choices=await browser.newPage();
    await choices.route('**/openai.js',route=>route.fulfill({contentType:'text/javascript',body:`
        export const oai_settings={};
        export const getChatCompletionModel=()=> 'review-test';
        export const createGenerationParameters=async()=>({generate_data:{}});
    `}));
    await choices.route('**/lib.js',route=>route.fulfill({contentType:'text/javascript',body:'export const yaml={parse:JSON.parse};'}));
    let rejectedStatus=500,requests=[];
    await choices.route('**/api/backends/chat-completions/generate',route=>{
        requests.push(route.request().postDataJSON().max_tokens);
        if(requests.length===1)return route.fulfill({status:rejectedStatus,json:{error:true}});
        return route.fulfill({json:{content:'["First","Second","Third"]'}});
    });
    await choices.goto(base+'/preview.html');
    const suggestions=()=>choices.evaluate(async()=>{
        const {mainApiAdapter,reasoningRequired}=await import('./choices-api.js');reasoningRequired.clear();
        const ctx={mainApi:'openai',chat:[],extensionSettings:{},getRequestHeaders:()=>({'Content-Type':'application/json'}),extractMessageFromData:data=>data.content};
        return mainApiAdapter.generate(ctx,new AbortController().signal).catch(error=>error.message);
    });
    assert.deepEqual(await suggestions(),['First','Second','Third']);
    assert.deepEqual(requests,[240,600],'Choices retries a JSON provider rejection with reasoning enabled');
    rejectedStatus=401;requests=[];
    assert.match(await suggestions(),/HTTP 401/);
    assert.deepEqual(requests,[240],'authentication failures do not retry');
}finally{await browser.close();}
