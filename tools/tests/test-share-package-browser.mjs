import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';

const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.IDENTITY_PREVIEW_URL || 'http://127.0.0.1:8765';
const browser=await chromium.launch({headless:true,channel:'chrome'});
try{
    const page=await browser.newPage(),uploads=[],cardStates=[],themes=[],worlds=[];
    let rejectSaves=false;
    const books=new Map();
    let themeWrites=0;
    await page.route('**/api/**',route=>{
        const url=new URL(route.request().url());
        switch(url.pathname){
            case '/api/backgrounds/all':return route.fulfill({json:{}});
            case '/api/settings/get':return route.fulfill({json:{themes}});
            case '/api/settings/save':return route.fulfill({status:rejectSaves?503:200});
            case '/api/characters/all':return route.fulfill({json:[{name:'Venti',avatar:'Venti.png',data:{extensions:{silly_teyvat:{role:'character'}}}}]});
            case '/api/avatars/get':return route.fulfill({json:[]});
            case '/api/worldinfo/list':return route.fulfill({json:worlds});
            case '/api/worldinfo/edit':{
                const {name,data}=route.request().postDataJSON();books.set(name,data);worlds.push({file_id:name});
                return route.fulfill({json:{}});
            }
            case '/api/themes/save':{
                themes.push(route.request().postDataJSON());themeWrites++;
                return route.fulfill({json:{}});
            }
            case '/api/themes/delete':{
                const {name}=route.request().postDataJSON();
                themes.splice(themes.findIndex(theme=>theme.name===name),1);
                return route.fulfill({json:{}});
            }
            case '/api/sprites/get':return route.fulfill({json:url.searchParams.get('name')==='Venti'?[{path:'/characters/Venti/joy.webp'}]:[]});
            case '/api/sprites/upload':case '/api/characters/import':
                uploads.push(route.request().postData());
                return route.fulfill({json:{}});
            case '/api/characters/merge-attributes':cardStates.push(route.request().postDataJSON());return route.fulfill({json:{}});
            default:throw new Error(`Unexpected request ${url.pathname}`);
        }
    });
    await page.route('**/script.js',route=>route.fulfill({contentType:'text/javascript',body:`
        export let settings={};
        export async function saveSettings(){
            const response=await fetch('/api/settings/save',{method:'POST'});
            if(response.ok)settings={};
        }
    `}));
    await page.route('**/characters/Existing.png',route=>route.fulfill({body:'previous card'}));
    await page.route('**/scripts/world-info.js',route=>route.fulfill({contentType:'text/javascript',body:`
        export async function updateWorldInfoList(){if(globalThis.failPackageWorlds)throw new Error('Could not refresh lorebooks');}
        export const world_info={},selected_world_info=[];
    `}));
    await page.goto(base+'/manifest.json');
    const result=await page.evaluate(async()=>{
        const {createZipWriter,crc32}=await import('./zip-store.js');
        const {GAME_MANIFEST,importGameData}=await import('./share-package.js');
        const parts=[],zip=createZipWriter({write:async part=>parts.push(part)});
        await zip.add('cards/Klee.png','the game card');
        const blank=document.createElement('canvas');
        const png=await new Promise(resolve=>blank.toBlob(resolve,'image/png'));
        const metadata=new TextEncoder().encode('ccv3\0'+btoa(JSON.stringify({data:{name:'Klee'}})));
        const chunk=new Uint8Array(metadata.length+12),view=new DataView(chunk.buffer);
        view.setUint32(0,metadata.length);
        chunk.set(new TextEncoder().encode('tEXt'),4);
        chunk.set(metadata,8);
        view.setUint32(chunk.length-4,crc32(chunk.subarray(4,chunk.length-4)));
        await zip.add('cards/Klee_2.png',new Blob([png.slice(0,png.size-12),chunk,png.slice(-12)]));
        await zip.add('sprites/Klee/neutral.png','the game sprite');
        await zip.add('sprites/Klee/Summer/joy.png','the game outfit');
        await zip.add('sprites/Venti/joy.png','alternate format');
        await zip.add('sprites/Venti/fear.png','new sprite');
        await zip.add(GAME_MANIFEST,JSON.stringify({format:1,settings:{outfits:{'Klee.png':[{folder:'Klee/Summer'}],'Klee_2.png':[{folder:'Klee/Summer'}]},spriteAudioFiles:{'Klee/neutral':[{path:'/user/files/game.ogg'}]}}}));
        await zip.close();
        const prefs={outfits:{'player-Klee.png':[{folder:'Klee/Player Art'}]}};
        const ctx={
            characters:[{name:'Klee',avatar:'player-Klee.png',data:{extensions:{silly_teyvat:{baseName:'Klee',greetings:[]}}}},
                {name:'Venti',avatar:'Venti.png',data:{extensions:{silly_teyvat:{role:'character'}}}}],
            extensionSettings:{genshin_dialogue_ui:prefs},getRequestHeaders:()=>({'Content-Type':'application/json'}),
        };
        const imported=await importGameData({ctx,file:new Blob(parts),useSettings:true});
        return {imported,outfits:prefs.outfits,spriteAudioFiles:prefs.spriteAudioFiles,activatedLorebooks:prefs.activatedLorebooks};
    });
    assert.deepEqual(result.imported,{added:1,skipped:1,failed:[],keptCharacters:['Klee']});
    assert.deepEqual(result.outfits,{'player-Klee.png':[{folder:'Klee/Player Art'}]});
    assert.deepEqual(result.spriteAudioFiles,{});
    assert.deepEqual(result.activatedLorebooks,[]);
    assert.equal(uploads.length,1);
    assert.match(uploads[0],/filename="fear\.png"/);
    console.log('ZIP import preserves same-named cards, their outfits and existing sprites across formats.');
    const unavailable='**/api/{backgrounds/all,avatars/get}';
    await page.route(unavailable,route=>route.fulfill({status:503}));
    const updated=await page.evaluate(async()=>{
        const {importArchive,GAME_MANIFEST}=await import('./share-package.js'),path='cards/existing.png';
        const entries=new Map([path,GAME_MANIFEST].map(name=>[name,{name}]));
        const zip={entries,read:async({name})=>new Blob([name===path?'updated card':'{"format":1}'])};
        const ctx={extensionSettings:{},characters:[{avatar:'Existing.png',fav:true,chat:'Saved journey',create_date:'2026-01-10'}],
            getRequestHeaders:()=>({'Content-Type':'application/json'})};
        return importArchive({ctx,zip,overwrite:new Set([path])});
    });
    await page.unroute(unavailable);
    assert.deepEqual(updated,{added:1,skipped:0,failed:[]});
    assert.match(uploads.at(-1),/filename="Existing\.png"/);
    assert.deepEqual(cardStates,[{avatar:'Existing.png',fav:true,chat:'Saved journey',create_date:'2026-01-10',data:{extensions:{fav:true}}}]);
    console.log('Updating a card preserves its native filename, favorite, chat pointer and creation date, even when the archive spells the name differently.');
    const replaced=await page.evaluate(async()=>{
        const {importArchive,GAME_MANIFEST}=await import('./share-package.js'),card='cards/Klee.png';
        const entries=new Map([card,GAME_MANIFEST].map(name=>[name,{name}]));
        const zip={entries,read:async({name})=>new Blob([name===card?'replacement card':'{"format":1,"settings":{"enabled":true}}'])};
        const ctx={characterId:0,characters:[{avatar:'player-Klee.png'}],extensionSettings:{},
            getRequestHeaders:()=>({'Content-Type':'application/json'}),
            getCharacters(){throw new Error('The native character refresh would reload this active card.');}};
        const result=await importArchive({ctx,zip,trackUpload:()=>true,finishSettings:prefs=>{prefs.gameData={version:'1.87.1'};}});
        return {result,prefs:ctx.extensionSettings.genshin_dialogue_ui};
    });
    assert.deepEqual(replaced,{result:{added:1,skipped:0,failed:[]},prefs:{enabled:true,activatedLorebooks:[],gameData:{version:'1.87.1'}}});
    console.log('Replacing the active card saves the game data before SillyTavern can reload.');
    const entry={offset:0,size:1,since:'1.87.0',sha256:'0123456789abcdef'};
    await page.route('**/game-data-release.json',route=>route.fulfill({json:{
        format:1,version:'1.87.0',bytes:1,url:'https://example.invalid/game-data.zip',
        manifest:'silly-teyvat-game-data.json',files:{'silly-teyvat-game-data.json':entry},
    }}));
    const checked=await page.evaluate(async()=>{
        const {mountShare}=await import('./share-ui.js');
        const ctx={extensionSettings:{genshin_dialogue_ui:{gameData:{version:'1.87.1'}}},Popup:function(){},
            callGenericPopup(){throw new Error('An older release should not open an install prompt.');},
            saveSettingsDebounced(){throw new Error('An older release should not update settings.');}};
        const status=document.createElement('p');
        status.id='gi-share-status';
        document.body.append(status);
        await mountShare({getContext:()=>ctx,announce(){}}).checkGameData();
        return {installed:ctx.extensionSettings.genshin_dialogue_ui.gameData.version,status:status.textContent};
    });
    assert.deepEqual(checked,{installed:'1.87.1',status:'Game data 1.87.1 is up to date.'});
    console.log('Checking an older release leaves the installed game-data version intact.');

    const lateCancel=await page.evaluate(async()=>{
        const {mountShare}=await import('./share-ui.js');
        const prefs={nativeLook:{theme:'My theme',values:{},applied:{}}};
        const ctx={extensionSettings:{genshin_dialogue_ui:prefs},powerUserSettings:{theme:'Teyvat Slate'}};
        const share=mountShare({getContext:()=>ctx,announce(){}});
        const fetcher=globalThis.fetch;
        let saving=false;
        globalThis.fetch=(url,...args)=>{
            if(url==='/api/settings/save'){saving=true;share.cancel();}
            return fetcher(url,...args);
        };
        try{await share.restoreSillyTavern();}
        finally{globalThis.fetch=fetcher;}
        return {saving,theme:ctx.powerUserSettings.theme,ownsTheme:Boolean(prefs.nativeLook)};
    });
    assert.deepEqual(lateCancel,{saving:true,theme:'My theme',ownsTheme:false});
    console.log('Cancelling during the final settings write keeps the restored theme when that write succeeds.');

    const manifestName='silly-teyvat-game-data.json',version='1.87.1',url='https://example.invalid/repair.zip';
    const lorebook={entries:{}},theme={name:'Teyvat Slate',custom_css:'/* game */'};
    const manifest=JSON.stringify({format:1,lorebooks:{Teyvat:lorebook},activeLorebooks:['Teyvat'],theme});
    const size=Buffer.byteLength(manifest),offset=4096,ranges=[];
    await page.unroute('**/game-data-release.json');
    await page.route('**/game-data-release.json',route=>route.fulfill({json:{
        format:1,version,bytes:offset+size,url,manifest:manifestName,
        files:{'cards/Venti.png':{...entry,size:offset},[manifestName]:{...entry,offset,size,sha256:createHash('sha256').update(manifest).digest('hex')}},
        parts:{theme:entry,'lorebooks/Teyvat':entry,'quick-replies':entry},
    }}));
    await page.route(url,route=>{
        ranges.push(route.request().headers().range);
        return route.fulfill({status:206,headers:{'access-control-allow-origin':'*'},body:manifest});
    });
    const repair=await page.evaluate(async version=>{
        const {mountShare}=await import('./share-ui.js'),{selected_world_info}=await import('/scripts/world-info.js');
        selected_world_info.push('Player notes');
        const offers=[],ctx={
            characters:[],
            extensionSettings:{genshin_dialogue_ui:{gameData:{version}}},
            powerUserSettings:{theme:'My theme'},POPUP_TYPE:{CONFIRM:1,TEXT:2},
            getRequestHeaders:()=>({'Content-Type':'application/json'}),saveSettingsDebounced(){},
            Popup:class {
                show(){return new Promise(resolve=>{this.close=resolve;});}
                async completeAffirmative(){this.close();}
            },
            callGenericPopup(body,_type,_title,{okButton}){
                offers.push({text:body.textContent,okButton});return okButton==='Restore';
            },
        };
        const share=mountShare({getContext:()=>ctx,announce(){}});
        await share.checkGameData();
        const repaired=document.querySelector('#gi-share-status').textContent;
        await share.checkGameData();
        return {offers,repaired,theme:ctx.powerUserSettings.theme,books:[...selected_world_info]};
    },version);
    assert.equal(repair.offers[0].okButton,'Restore');
    assert.match(repair.offers[0].text,/Teyvat and the Teyvat Slate theme/);
    assert.match(repair.repaired,/Restored Teyvat and the Teyvat Slate theme/);
    assert.match(repair.offers.at(-1).text,/Already have it/);
    assert.deepEqual(ranges,[`bytes=${offset}-${offset+size-1}`]);
    assert.deepEqual(books.get('Teyvat'),lorebook);
    assert.deepEqual(themes,[theme]);
    assert.equal(themeWrites,1);
    assert.equal(repair.theme,'My theme');
    assert.deepEqual(repair.books,['Player notes']);
    console.log('Repair uses the server library before the browser list is populated, restores only missing files, and preserves active settings.');

    const conflict=await page.evaluate(async()=>{
        const {mountShare}=await import('./share-ui.js');
        const {circularCharacterAvatar,characterAvatarsReady}=await import('./character-avatars.js');
        await characterAvatarsReady;
        const ownKlee={name:'Klee',avatar:'player-Klee.png',data:{extensions:{}}};
        const gameKlee={name:'Klee',avatar:'Klee.png',data:{extensions:{silly_teyvat:{role:'character'}}}};
        const avatarCtx={characters:[ownKlee,gameKlee],getRequestHeaders:()=>({}),getThumbnailUrl:(_t,f)=>`/thumb/${f}`,
            powerUserSettings:{personas:{'teyvat-persona-aether.png':'Aether'}},extensionSettings:{genshin_dialogue_ui:{}}};
        const portraits={
            own:circularCharacterAvatar(avatarCtx,ownKlee),
            game:circularCharacterAvatar(avatarCtx,gameKlee),
            twin:circularCharacterAvatar(avatarCtx,{isPersona:true,personaAvatar:'teyvat-persona-aether.png',avatar:'persona:teyvat-persona-aether.png',name:'Aether'}),
        };
        const ownVenti={name:'Venti',avatar:'player-Venti.png',data:{extensions:{}}};
        const makeCtx=()=>({
            characters:[ownVenti],
            extensionSettings:{genshin_dialogue_ui:{gameData:{version:'1.0.0'}}},
            getRequestHeaders:()=>({'Content-Type':'application/json'}),
            POPUP_TYPE:{CONFIRM:1,TEXT:2},POPUP_RESULT:{AFFIRMATIVE:1,NEGATIVE:0,CANCELLED:null},
            Popup:class {show(){return new Promise(resolve=>{this.close=resolve;});}async completeAffirmative(){this.close();}},
            saveSettingsDebounced(){},
        });
        // Dismissing the same-name dialog with Esc (null) must leave kept unset and stop without installing.
        const escCtx=makeCtx();
        escCtx.callGenericPopup=(_body,_type,_title,{okButton})=>okButton==='Download'?1:null;
        await mountShare({getContext:()=>escCtx,announce(){}}).checkGameData();
        // Explicit Keep mine (0) records kept and finishes.
        const keepCtx=makeCtx();
        keepCtx.callGenericPopup=(_body,_type,_title,{okButton})=>okButton==='Download'?1:0;
        await mountShare({getContext:()=>keepCtx,announce(){}}).checkGameData();
        // Overlapping checkGameData calls only show one offer, and aborting mountSignal prevents post-disposal mutations.
        const raceCtx=makeCtx(),resolvers=[];let firstShown;const ready=new Promise(resolve=>{firstShown=resolve;});
        raceCtx.callGenericPopup=()=>new Promise(resolve=>{resolvers.push(resolve);firstShown();});
        const mount=new AbortController(),share=mountShare({getContext:()=>raceCtx,announce(){},signal:mount.signal});
        const first=share.checkGameData();await ready;
        const second=share.checkGameData();
        await new Promise(resolve=>setTimeout(resolve,40));
        mount.abort();
        for(const resolve of resolvers)resolve(0);
        await Promise.all([first,second]);
        return {
            portraits,
            escaped:escCtx.extensionSettings.genshin_dialogue_ui.gameData,
            kept:keepCtx.extensionSettings.genshin_dialogue_ui.gameData,
            offers:resolvers.length,
            afterDispose:raceCtx.extensionSettings.genshin_dialogue_ui.gameData,
        };
    });
    assert.equal(conflict.portraits.own,'/thumb/player-Klee.png','unowned same-named card keeps native thumbnail');
    assert.match(conflict.portraits.game,/\/avatar-icons\//,'verified game card uses bundled circular head');
    assert.match(conflict.portraits.twin,/\/avatar-icons\//,'bundled Traveler persona keeps bundled circular head');
    assert.equal(conflict.escaped.kept,undefined,'Esc on conflict dialog leaves kept unset');
    assert.equal(conflict.escaped.version,'1.0.0','Esc on conflict dialog does not advance installed version');
    assert.deepEqual(conflict.kept.kept,['Venti.png']);
    assert.equal(conflict.offers,1,'overlapping Share checks do not open duplicate offers');
    assert.equal(conflict.afterDispose.declined,undefined,'disposal prevents post-dispose offer writes');
    console.log('Conflict dialog Esc dismissal, Share single-flight/disposal guards, and avatar ownership gating passed.');

    await page.exposeFunction('rejectSettingsSaves',on=>{rejectSaves=on;});
    const recovery=await page.evaluate(async()=>{
        const {createZipWriter}=await import('./zip-store.js');
        const {GAME_MANIFEST,importGameData}=await import('./share-package.js');
        const {world_info,selected_world_info}=await import('/scripts/world-info.js');
        const settings={combatArt:{'persona:tester.png':{card:'/user/files/tester-art.webp'}},outfits:{'Klee.png':[{folder:'Klee/Game'}]}};
        const parts=[],zip=createZipWriter({write:async part=>parts.push(part)});
        await zip.add('files/tester-art.webp','private artwork from an older package');
        await zip.add('sprites/Personas/tester/neutral.png','private sprite');
        await zip.add(GAME_MANIFEST,JSON.stringify({format:1,settings,theme:{name:'Test look',custom_css:'new'},
            expressions:['game'],overrides:[{name:'Klee',path:'Klee/Game'}],tags:[{name:'Game tag',id:'game'}],tagMap:{'Klee.png':['game']},
            characterLore:[{name:'Klee',extraBooks:['Teyvat']}],activeLorebooks:['Teyvat']}));
        await zip.close();
        const file=new Blob(parts),own={'persona:player.png':{card:'/user/files/private.webp'}};
        const ctx={characters:[],extensionSettings:{genshin_dialogue_ui:{combatArt:own},expressions:{custom:['player']},
            expressionOverrides:[{name:'Klee',path:'Klee/Player'}]},getRequestHeaders:()=>({'Content-Type':'application/json'}),
            powerUserSettings:{theme:'Player theme',custom_css:'original'},tags:[],tagMap:{}};
        const state=()=>structuredClone({extension:ctx.extensionSettings,power:ctx.powerUserSettings,tags:ctx.tags,tagMap:ctx.tagMap,
            lore:world_info.charLore,books:selected_world_info});
        const original=state(),failures=[];
        for(const failWorlds of [true,false]){
            globalThis.failPackageWorlds=failWorlds;
            await globalThis.rejectSettingsSaves(!failWorlds);
            try{await importGameData({ctx,file,replace:true,useSettings:true,finishSettings:prefs=>{prefs.gameData={version:'2.0.0'};}});}
            catch(error){failures.push({error:error.message,state:state()});}
            finally{delete globalThis.failPackageWorlds;await globalThis.rejectSettingsSaves(false);}
        }
        const added=await importGameData({ctx,file,useSettings:true});
        return {original,failures,added,own,combatArt:ctx.extensionSettings.genshin_dialogue_ui.combatArt,theme:ctx.powerUserSettings.theme};
    });
    assert.deepEqual(recovery.failures,[
        {error:'Could not refresh lorebooks',state:recovery.original},
        {error:'SillyTavern did not save the settings. Try again when the server and chat are ready.',state:recovery.original},
    ]);
    assert.deepEqual(recovery.added,{added:0,skipped:0,failed:[]},'older archives skip private media as well as persona settings');
    assert.deepEqual(recovery.combatArt,recovery.own,'settings replacement preserves this player’s own persona art');
    assert.equal(recovery.theme,'Test look','the successful retry activates the new preset');
    console.log('Failed imports restore active settings, and old archives leave personal persona content with its owner.');
}finally{await browser.close();}
