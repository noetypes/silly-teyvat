// Exports round-trip through the ZIP code, and nothing private leaves in a shared package.
import assert from 'node:assert/strict';
import {createZipWriter,readZip,crc32} from '../../extension/genshin-dialogue-ui/zip-store.js';
import {applyPackagedSettings,exportExtension,exportGameData,shareableSettings,relocateSettings,mergeSettings,referencedPaths,spriteFolders,gamePersonas,gameCards,isSafeEntry,spriteUpload,shippedEntry,foreignCards,leaveCharacters} from '../../extension/genshin-dialogue-ui/share-package.js';
import {diskFolder,mayAssignGameContent,verifyGameCards} from '../../extension/genshin-dialogue-ui/game-character-ownership.js';
import {cardUpdate} from '../../extension/genshin-dialogue-ui/card-profile.js';
import {cardArtFor} from '../../extension/genshin-dialogue-ui/card-art-store.js';
import {registerOfficialArt} from '../../extension/genshin-dialogue-ui/official-art.js';
import {seedCharacterHomes} from '../../extension/genshin-dialogue-ui/character-homes.js';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
const parts=[],zip=createZipWriter({write:async part=>parts.push(part)});
const art=new Uint8Array(70000).map((_,i)=>i%251);
await zip.add('cards/Klee.png',new Blob([art]));
await zip.add('sprites/Hu Tao/Official Art/joy.png','héllo');
await zip.add('manifest.json',JSON.stringify({ok:true}));
await zip.close();
const file=new Blob(parts),read=await readZip(file);
assert.deepEqual([...read.entries.keys()],['cards/Klee.png','sprites/Hu Tao/Official Art/joy.png','manifest.json']);
assert.deepEqual(new Uint8Array(await (await read.read(read.entries.get('cards/Klee.png'))).arrayBuffer()),art);
assert.equal(await (await read.read(read.entries.get('sprites/Hu Tao/Official Art/joy.png'))).text(),'héllo');
const damagedBytes=new Uint8Array(await file.arrayBuffer());
damagedBytes[30+'cards/Klee.png'.length]^=1;
const damaged=await readZip(new Blob([damagedBytes]));
await assert.rejects(damaged.read(damaged.entries.get('cards/Klee.png')),/Klee\.png is damaged/);

// The system unzip tool accepts the archive, so testers can extract the extension.
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'teyvat-zip-')),archive=path.join(folder,'a.zip');
fs.writeFileSync(archive,Buffer.from(await file.arrayBuffer()));
assert.match(execFileSync('unzip',['-t',archive]).toString(),/No errors detected/);
// A folder re-zipped with compression still imports.
execFileSync('unzip',['-q',archive,'-d',path.join(folder,'out')]);
execFileSync('zip',['-qr','../b.zip','.'],{cwd:path.join(folder,'out')});
const again=await readZip(new Blob([fs.readFileSync(path.join(folder,'b.zip'))])),entry=again.entries.get('cards/Klee.png');
assert.equal(entry.method,8);
assert.deepEqual(new Uint8Array(await (await again.read(entry)).arrayBuffer()),art);
fs.rmSync(folder,{recursive:true});
await assert.rejects(readZip(new Blob(['not a zip'])),/not a ZIP/);
{
    // A valid ordinary ZIP whose archive comment contains the EOCD signature at least 22 bytes before EOF still reads.
    const raw=new Uint8Array(await file.arrayBuffer());
    const comment=new Uint8Array(30);
    comment.set([0x50,0x4b,0x05,0x06],0);
    const withComment=new Uint8Array(raw.length+comment.length);
    withComment.set(raw,0);
    withComment.set(comment,raw.length);
    new DataView(withComment.buffer).setUint16(raw.length-2,comment.length,true);
    const parsed=await readZip(new Blob([withComment]));
    assert.deepEqual([...parsed.entries.keys()],['cards/Klee.png','sprites/Hu Tao/Official Art/joy.png','manifest.json']);
    assert.equal(await (await parsed.read(parsed.entries.get('manifest.json'))).text(),'{"ok":true}');
}

// A tester installation has its inventory and can export a second working copy.
const extensionFiles=new Map([['manifest.json','{}'],['package-files.json','{"files":["manifest.json"]}']]);
const exportContext={extensionSettings:{genshin_dialogue_ui:{enabled:true}}};
const savedFetch=globalThis.fetch;
try{
    globalThis.fetch=async url=>{
        const name=url.pathname.split('/').at(-1);
        return extensionFiles.has(name)?new Response(extensionFiles.get(name)):new Response(null,{status:404});
    };
    for(let copy=0;copy<2;copy++){
        const chunks=[];
        const result=await exportExtension({ctx:exportContext,sink:{write:async chunk=>chunks.push(chunk)}});
        const exported=await readZip(new Blob(chunks));
        assert.equal(result.files,3);
        assert.equal(exported.entries.size,3);
        for(const entry of exported.entries.values())extensionFiles.set(entry.name.split('/').at(-1),await (await exported.read(entry)).text());
        assert.deepEqual(JSON.parse(extensionFiles.get('package-files.json')),{files:['configured-settings.json','manifest.json']});
    }
}finally{globalThis.fetch=savedFetch;}

const prefs={enabled:true,choicesProfile:'uuid',cgProfile:'uuid',signature:'mine',outfits:{'Klee.png':[{label:'Chibi',folder:'Klee/Chibi'}]},
    personaSprites:{'teyvat-persona-aether.png':{folder:'Aether'}},personaCharacters:{'takeover-Klee.png':'Klee.png'},spriteAudioFiles:{'Klee/joy.png':[{path:'/user/files/a-b.ogg'}]}};
const clean=shareableSettings(prefs);
assert.deepEqual(Object.keys(clean).filter(key=>/Profile|signature/.test(key)),[]);
assert.equal(prefs.signature,'mine','the live settings are untouched');
const oldPath='/scripts/extensions/third-party/genshin-dialogue-ui/assets/world-locations/library.webp';
const portable=shareableSettings({backgroundRegions:[{locations:[{path:oldPath}]}],uploaded:'/user/files/my-scene.webp'});
assert.equal(portable.backgroundRegions[0].locations[0].path,'silly-teyvat:/assets/world-locations/library.webp');
const relocated=relocateSettings(portable,'/scripts/extensions/third-party/silly-teyvat-dist/');
assert.equal(relocated.backgroundRegions[0].locations[0].path,'/scripts/extensions/third-party/silly-teyvat-dist/assets/world-locations/library.webp');
assert.equal(relocated.uploaded,'/user/files/my-scene.webp');
assert.equal(relocateSettings(oldPath,'/scripts/extensions/third-party/custom-folder/'),'/scripts/extensions/third-party/custom-folder/assets/world-locations/library.webp','old exports also import into any folder name');
assert.deepEqual(referencedPaths('{"path":"/user/files/a-b.ogg","x":"/user/files/a-b.ogg","y":"/user/files/c.m4a?t=1"}','/user/files/'),['/user/files/a-b.ogg','/user/files/c.m4a']);
assert.deepEqual(gamePersonas(prefs).sort(),['teyvat-persona-aether.png'],'only the Travelers ship; Play as personas stay with their player');
assert.deepEqual(clean.personaCharacters,{},'exported settings drop Play as persona links');
assert.deepEqual(Object.keys(clean.personaSprites),['teyvat-persona-aether.png']);
assert.deepEqual(prefs.personaCharacters,{'takeover-Klee.png':'Klee.png'},'the live persona links are untouched');
assert.ok(shippedEntry('avatars/teyvat-persona-lumine.png')&&shippedEntry('cards/Klee.png'));
assert.ok(!shippedEntry('avatars/takeover-Klee.png'),'old game data cannot install Play as personas');
const personal='persona:custom-pilot.png',personalArt='/user/files/personal-art.webp',personalVoice='/user/files/personal-voice.ogg';
const privatePrefs={
    personaSpriteFolder:'Personas/custom-pilot',personaSprites:{'custom-pilot.png':{folder:'Personal/Custom'},'me.png':{folder:'Klee/Chibi'}},
    personaPortraitVersions:{'custom-pilot.png':42},
    combatArt:{[personal]:{card:personalArt}},
    outfits:{'Klee.png':[{folder:'Klee/Chibi'}]},
    spriteAudioFiles:{'Personas/custom-pilot/neutral':[{path:personalVoice}],'Personal/Custom/joy':[{path:personalVoice}],
        'Klee/Chibi/joy':[{path:'/user/files/shared.ogg'}]},
    characterCGs:{'persona:teyvat-persona-aether.png':[{path:'/user/files/traveler.webp'}]},
};
const sharedPrefs=shareableSettings(privatePrefs);
assert.equal(sharedPrefs.personaSpriteFolder,undefined);
assert.deepEqual(sharedPrefs.personaPortraitVersions,{});
assert.deepEqual(sharedPrefs.combatArt,{});
assert.deepEqual(Object.keys(sharedPrefs.spriteAudioFiles),['Klee/Chibi/joy']);
assert.deepEqual(referencedPaths(JSON.stringify(sharedPrefs),'/user/files/'),['/user/files/shared.ogg','/user/files/traveler.webp']);
const gameParts=[];
try{
    globalThis.fetch=async url=>{
        if(url==='/api/settings/get')return Response.json({});
        if(url==='/user/files/traveler.webp'||url==='/user/files/shared.ogg')return new Response('game file');
        assert.fail(`Export unexpectedly requested ${url}`);
    };
    await exportGameData({
        ctx:{characters:[],extensionSettings:{genshin_dialogue_ui:privatePrefs},getRequestHeaders:()=>({})},
        sink:{write:async part=>gameParts.push(part)},
    });
}finally{globalThis.fetch=savedFetch;}
const gameZip=await readZip(new Blob(gameParts));
assert.deepEqual([...gameZip.entries.keys()],['files/shared.ogg','files/traveler.webp','silly-teyvat-game-data.json']);
const ctx={characters:[{avatar:'Klee.png',name:'Klee'},{avatar:'Katheryne.png',name:'Katheryne',tags:['Genshin']},{avatar:'Private.png',name:'Private'}],extensionSettings:{expressionOverrides:[{name:'Klee',path:'Klee/Official Art'}]}};
const cards=gameCards(ctx,prefs);
assert.deepEqual(cards.map(card=>card.avatar),['Klee.png','Katheryne.png'],'cards unrelated to the game stay private');
const folders=spriteFolders(ctx,prefs,cards);
for(const name of ['Klee','Klee/Official Art','Klee/Chibi','Aether'])assert.ok(folders.includes(name),name);
assert.ok(!folders.some(name=>name.startsWith('Private')));
// A set is found wherever the settings mention it, with no list of keys to keep up to date.
const later=spriteFolders({...ctx,extensionSettings:{expressionOverrides:[{name:'Klee',path:'Klee/Summer'},{name:'Private',path:'Private/Secret'}]}},{
    spriteAudioFiles:{'Klee/Festival/joy.png':[]},futureFeature:{deep:[{sprite:'/characters/Klee/Winter%20Coat/joy.png?t=1'}]},note:'Klee/neutral.png'},cards);
for(const name of ['Klee/Summer','Klee/Festival','Klee/Winter Coat'])assert.ok(later.includes(name),name);
assert.ok(!later.some(name=>name.includes('neutral')||name.startsWith('Private')));
const mine={volume:.2,outfits:{'Klee.png':[{label:'Chibi',folder:'Klee/Chibi'}]},characterCGs:{'Klee.png':[{id:'a',label:'Mine'}]},regions:[{id:'r',locations:[{id:'x'}]}],offered:['Klee'],locations:{'Klee.png':'mine'}};
const theirs={volume:.9,outfits:{'Klee.png':[{label:'Chibi',folder:'Klee/Chibi'},{label:'Summer',folder:'Klee/Summer'}],'Venti.png':[{label:'Art',folder:'Venti/Art'}]},characterCGs:{'Klee.png':[{id:'a',label:'Theirs'},{id:'b',label:'New'}]},regions:[{id:'r',locations:[{id:'x'},{id:'y'}]}],offered:['Klee','Venti'],locations:{'Klee.png':'theirs'},added:{ok:true}};
mergeSettings(mine,theirs);
assert.equal(mine.volume,.2,'general preferences stay');
assert.equal(mine.locations['Klee.png'],'mine','existing values stay');
assert.deepEqual(mine.characterCGs['Klee.png'].map(cg=>cg.label),['Mine','New'],'a new scene joins an existing character');
assert.equal(mine.outfits['Klee.png'].length,2);assert.ok(mine.outfits['Venti.png'],'a new character arrives');
assert.deepEqual(mine.regions[0].locations.map(x=>x.id),['x','y']);assert.deepEqual(mine.offered,['Klee','Venti']);assert.ok(mine.added.ok);
mergeSettings(mine,theirs,true);
assert.equal(mine.characterCGs['Klee.png'][0].label,'Theirs','replace updates character settings');
assert.equal(mine.locations['Klee.png'],'theirs');assert.equal(mine.volume,.2,'and still leaves general preferences');
const hostile=JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"safe":1}');
mergeSettings({},hostile);mergeSettings({},hostile,true);
assert.equal({}.polluted,undefined,'a package cannot reach Object.prototype');
assert.deepEqual(Object.keys(mergeSettings({},hostile)),['safe'],'ordinary keys still arrive');
for(const bad of ['../secrets.json','/etc/passwd','sprites/../../x','a\\b','a//b'])assert.equal(isSafeEntry(bad),false,bad);
assert.equal(isSafeEntry('sprites/Hu Tao/Official Art/joy.png'),true);
assert.deepEqual(spriteUpload('Hu Tao/Official Art/Joy-2.png'),{folder:'Hu Tao/Official Art',file:'Joy-2.png',spriteName:'Joy-2',label:'joy'});
assert.equal(diskFolder('Kairagi: Dancing Thunder/Official Art'),'Kairagi Dancing Thunder/Official Art','names match the sanitized folder on disk');

// The player's own characters with a game character's file name or name are found; the game's own cards are not.
const marked={extensions:{silly_teyvat:{role:'character'}}},asked=[];
const library={characters:[
    {avatar:'Klee.png',name:'Klee',data:marked},
    {avatar:'klee_by_someone.png',name:'Klee',data:{extensions:{}}},
    {avatar:'venti.png',name:'Bard',data:{extensions:{}}},
    {avatar:'Hu Tao.png',name:'Hu Tao',shallow:true,data:{extensions:{fav:false}}},
    {avatar:'Zhongli.png',name:'Zhongli',shallow:true,data:{extensions:{}}},
    {avatar:'Mine.png',name:'Mine',data:{extensions:{}}},
]};
const post=async(url,body)=>{asked.push(body.avatar_url);return {data:body.avatar_url==='Hu Tao.png'?marked:{extensions:{}}};};
const groups=await foreignCards(library,['Klee.png','Venti.png','Hu Tao.png','Zhongli.png','Kairagi Dancing Thunder.png'],{post});
assert.deepEqual(groups.map(group=>[group.avatar,group.cards.map(card=>card.avatar)]),[['Klee.png',['klee_by_someone.png']],['Venti.png',['venti.png']],['Zhongli.png',['Zhongli.png']]],
    'a same-named character shares the sprite folder; a game card or shallow game card is not the player\'s');
assert.deepEqual(asked,['Hu Tao.png','Zhongli.png'],'only shallow candidates are read in full');
const editableCard={avatar:'Klee.png',name:'Klee',data:{extensions:{}}};
const editedCard={...editableCard,...cardUpdate(editableCard,{name:'My Klee',greetings:[{text:'Hello!'}]})};
const shallowEdited={avatar:'Venti.png',name:'My Venti',shallow:true};
const editedLibrary={characters:[editedCard,shallowEdited],getRequestHeaders:()=>({})};
const editedGroups=await foreignCards(editedLibrary,['Klee.png','Venti.png'],{post:async()=>({data:editedCard.data})});
assert.deepEqual(editedGroups.map(group=>group.avatar),['Klee.png','Venti.png'],'Profile metadata does not grant ownership, including a shallow native card');
assert.equal(mayAssignGameContent(editedLibrary,editedCard),false);
assert.equal(mayAssignGameContent(editedLibrary,shallowEdited),false);
const sanitized=await foreignCards({characters:[{avatar:'x.png',name:'Kairagi: Dancing Thunder',data:{}}]},['Kairagi Dancing Thunder.png'],{post});
assert.equal(sanitized.length,1,'names match the sanitized sprite folder');
const dual=await foreignCards({characters:[{avatar:'Amber.png',name:'Klee',data:{}}]},['Klee.png','Amber.png']);
assert.deepEqual(dual.map(group=>group.avatar).sort(),['Amber.png','Klee.png'],'the filename and display name may collide with different game cards');
// Kept characters: none of the game's files, tags, expression folders or settings for them arrive.
const gameManifest={settings:{outfits:{'Klee.png':[{folder:'Klee/Summer'}],'Venti.png':[]},deep:{list:[{'klee.png':1,other:2}]},volume:1},
    tagMap:{'Klee.png':['t'],'Venti.png':['t']},overrides:[{name:'Klee',path:'Klee/Official Art'},{name:'Venti',path:'Venti/Art'}],characterLore:[{name:'Klee',extraBooks:['x']},{name:'Klee.png',extraBooks:['y']},{name:'Venti',extraBooks:['z']}]};
const left=leaveCharacters(gameManifest,['Klee.png']);
for(const name of ['cards/Klee.png','cards/klee.png','sprites/Klee/joy.png','sprites/Klee/Official Art/joy.png'])assert.ok(left(name),name);
for(const name of ['cards/Venti.png','sprites/Kleeish/joy.png','files/Klee.png'])assert.ok(!left(name),name);
assert.deepEqual(Object.keys(gameManifest.settings.outfits),['Venti.png']);
assert.deepEqual(gameManifest.settings.deep.list,[{other:2}]);
assert.equal(gameManifest.settings.volume,1);
assert.deepEqual(Object.keys(gameManifest.tagMap),['Venti.png']);
assert.deepEqual(gameManifest.overrides.map(item=>item.name),['Venti']);
assert.deepEqual(gameManifest.characterLore,[{name:'Venti',extraBooks:['z']}],'SillyTavern names character lore by the card file name without its extension');
const untouched={settings:{a:{'Klee.png':1}}};leaveCharacters(untouched,[]);
assert.deepEqual(untouched,{settings:{a:{'Klee.png':1}}},'nothing is stripped when every character is the game\'s');

const ownCard={avatar:'Amber.png',name:'Klee',shallow:true},gameCard={avatar:'Venti.png',name:'Venti',data:marked};
const packaged={enabled:true,enemyDice:4,outfits:{'Klee.png':[{folder:'Klee/Summer'}],'Amber.png':[{folder:'Amber/Official Art'}],'Venti.png':[]},
    defaultCharacterLocations:{'Klee.png':'hq','Amber.png':'hq'},backgroundRegions:[{id:'mondstadt',locations:[{id:'hq',residents:['Klee.png','Amber.png','Venti.png']}]}]};
let saves=0;
const firstRun={characters:[],extensionSettings:{},getRequestHeaders(){return {};},saveSettingsDebounced(){saves++;}};
assert.ok(await applyPackagedSettings(firstRun,{
    fetcher:async()=>Response.json({settings:packaged}),
    loadRelease:async()=>({files:{'cards/Klee.png':{},'cards/Amber.png':{},'cards/Venti.png':{}}}),
    post:async(url,body)=>url.endsWith('/all')?[ownCard,gameCard]:body.avatar_url===ownCard.avatar?{data:{}}:assert.fail('Only the shallow collision needs a full read.'),
}));
const active=firstRun.extensionSettings.genshin_dialogue_ui;
assert.equal(active.enabled,true,'the first-run general preferences still apply');
assert.equal(active.enemyDice,undefined,'old packages cannot reintroduce retired settings');
assert.deepEqual(shareableSettings({enemyDice:4,enabled:true,promptOrderPlacement:{private:true},groupTrimmingHeld:true}),{enabled:true});
assert.deepEqual(active.outfits,{'Venti.png':[]});
assert.deepEqual(active.defaultCharacterLocations,{});
assert.deepEqual(active.backgroundRegions[0].locations[0].residents,['Venti.png']);
firstRun.characters.push(ownCard,gameCard);
seedCharacterHomes(firstRun,{version:1,characters:[{name:'Klee',locationId:'hq'}]});
assert.equal(active.defaultCharacterLocations['Amber.png'],undefined,'automatic home seeding respects ownership found before the native list loaded');
const artCatalog=async()=>({names:['Klee','Venti'],equipByDefault:['Klee']});
assert.equal(await registerOfficialArt(firstRun,artCatalog),1,'only the game card receives an offer');
assert.equal(active.outfits['Amber.png'],undefined);
assert.deepEqual(firstRun.extensionSettings.expressionOverrides,[]);
const savesAfterArt=saves;
assert.equal(await registerOfficialArt(firstRun,artCatalog),0);
assert.equal(saves,savesAfterArt,'an unchanged Official Art scan queues no save');
const nativeFetch=globalThis.fetch;
try{
    const realBooks=['Genshin Impact Lorebook','Paimon - Companion Notes','Card Scene Notes'];
    const privateBooks=['Personal Campaign Notes','My Paimon Homebrew'];
    const world={globalSelect:[...realBooks,...privateBooks],charLore:[{name:'Klee',extraBooks:[...realBooks,...privateBooks]},{name:'Amber',extraBooks:realBooks}]};
    const bookReads=[];
    const exporter={characters:[{name:'Klee',avatar:'Klee.png',shallow:true,tags:['Genshin'],data:{extensions:{world:realBooks.at(-1)}}}],
        extensionSettings:{genshin_dialogue_ui:{}},getRequestHeaders:()=>({})};
    globalThis.fetch=async(url,options)=>{
        if(url==='/api/settings/get')return Response.json({settings:JSON.stringify({world_info_settings:{world_info:world}}),world_names:[...realBooks,...privateBooks]});
        if(url==='/api/worldinfo/get'){
            const name=JSON.parse(options.body).name;
            bookReads.push(name);
            return Response.json({entries:{0:{content:name}}});
        }
        if(url.startsWith('/api/sprites/get?'))return Response.json([]);
        if(url==='/characters/Klee.png')return new Response('game card');
        throw new Error(`Unexpected export request ${url}`);
    };
    const chunks=[];
    await exportGameData({ctx:exporter,sink:{write:async chunk=>chunks.push(chunk)}});
    const exported=await readZip(new Blob(chunks));
    const metadata=JSON.parse(await (await exported.read(exported.entries.get('silly-teyvat-game-data.json'))).text());
    assert.deepEqual(bookReads,realBooks,'the exporter never reads unrelated lorebooks');
    assert.deepEqual(metadata.activeLorebooks,realBooks);
    assert.deepEqual(metadata.characterLore,[{name:'Klee',extraBooks:realBooks}],'only exported cards\' lore, keyed as SillyTavern keys it');

    const custom={name:'Amber',avatar:'Amber-player.png',shallow:true};
    const native={name:'Venti',avatar:'Venti.png',shallow:true};
    const foreign={name:'Klee',avatar:'Klee.png',data:{extensions:{}}};
    const later={characters:[custom,native,foreign],getRequestHeaders:()=>({}),saveSettingsDebounced(){},
        extensionSettings:{genshin_dialogue_ui:{gameData:{declined:'1.87.1'}},expressionOverrides:[{name:'Amber-player',path:'Amber'}]}};
    const requested=[];
    globalThis.fetch=async(url,options)=>{
        assert.equal(url,'/api/characters/get');
        const {avatar_url}=JSON.parse(options.body);
        requested.push(avatar_url);
        return Response.json({data:avatar_url===native.avatar?marked:{extensions:{}}});
    };
    await verifyGameCards(later,['Amber','Venti','Klee']);
    await verifyGameCards(later,['Amber','Venti','Klee']);
    assert.deepEqual(requested,['Amber-player.png','Venti.png'],'catalog lookups share the ownership cache');
    await registerOfficialArt(later,async()=>({names:['Amber','Venti','Klee'],equipByDefault:['Amber','Venti','Klee']}));
    assert.deepEqual(later.extensionSettings.expressionOverrides,[{name:'Amber-player',path:'Amber'},{name:'Venti',path:'Venti/Official Art'}]);
    assert.deepEqual(Object.keys(later.extensionSettings.genshin_dialogue_ui.outfits),['Venti.png']);

    // Custom card art paths must stay same-origin local paths, never off-origin URLs.
    const prevLocation=globalThis.location;
    globalThis.location={href:'http://localhost:8000/',origin:'http://localhost:8000'};
    try{
        const artCtx={extensionSettings:{genshin_dialogue_ui:{cardArtImages:{'Amber.png':{path:'https://evil.example/a.png',kind:'art'},'Klee.png':{path:'/user/files/klee.webp',kind:'art'}}}}};
        assert.equal(cardArtFor(artCtx,{avatar:'Amber.png',name:'Amber'}),null,'off-origin custom card art is rejected');
        assert.equal(cardArtFor(artCtx,{avatar:'Klee.png',name:'Klee'})?.url,'/user/files/klee.webp');
    }finally{globalThis.location=prevLocation;}

    // First-run configured-settings.json must not ship private or retired keys.
    const packaged=JSON.parse(fs.readFileSync(new URL('../../extension/genshin-dialogue-ui/configured-settings.json',import.meta.url),'utf8')).settings;
    for(const dead of ['soloHintShown','autoHideSprites','healthDrawerOpen','narrationMode','personaIcon','spriteDimOpacity']){
        assert.equal(dead in packaged,false,`configured-settings.json must not ship ${dead}`);
    }
}finally{globalThis.fetch=nativeFetch;}
console.log('share package ok');
