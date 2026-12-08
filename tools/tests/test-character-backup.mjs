import assert from 'node:assert/strict';
import {foreignCards,importArchive,importGameData,setAsideCards,GAME_MANIFEST} from '../../extension/genshin-dialogue-ui/share-package.js';
import {readZip} from '../../extension/genshin-dialogue-ui/zip-store.js';

const nativeFetch=globalThis.fetch,nativeLocation=globalThis.location;
const card={name:'Klee',avatar:'Klee.png',shallow:true,fav:true,chat:'My Klee chat',create_date:'2026-10-01'};
const ctx={characters:[card],getRequestHeaders:()=>({}),getCharacters:async()=>{}};
await assert.rejects(foreignCards(ctx,['Klee.png'],{post:async()=>{throw new Error('503');}}),/Could not check ownership of Klee/);
await assert.rejects(foreignCards(ctx,['Klee.png'],{post:async()=>({})}),/Could not check ownership of Klee/);

const cardPath='cards/Klee.png',joy='sprites/Klee/joy.png',neutral='sprites/Klee/neutral.webp';
const gameJoy='sprites/Klee/joy.webp',gameFear='sprites/Klee/fear.webp',gameSadness='sprites/Klee/sadness.webp';
const originals=new Map([[cardPath,'player card'],[joy,'player joy'],[neutral,'player neutral']]);
const incoming=new Map([[cardPath,'game card'],[gameJoy,'game joy'],[gameFear,'game fear'],[gameSadness,'game sadness']]);
const replacePaths=[...incoming.keys()],backupName='player-backup.zip';
const groups=[{avatar:'Klee.png',cards:[card]}];

function setup(originalCard=card,input=originals,extensionSettings={}){
    const local={...ctx,characters:[originalCard],extensionSettings},files=new Map(input),parts=[],writes=[],restoredState=[];
    const server={closed:false,failDelete:'',failUpload:'',afterDelete:()=>{}};
    const response=()=>Response.json({ok:true});
    function removeByStem(path){
        for(const name of files.keys())if(name.startsWith('sprites/')&&name.slice(0,name.lastIndexOf('.'))===path)files.delete(name);
    }
    globalThis.fetch=async(url,options)=>{
        const request=new URL(url,globalThis.location.href),path=request.pathname;
        if(path==='/api/backgrounds/all')return Response.json({images:[]});
        if(path==='/api/avatars/get')return Response.json([]);
        if(path==='/api/sprites/get'){
            const prefix=`sprites/${request.searchParams.get('name')}/`;
            return Response.json([...files.keys()].filter(name=>name.startsWith(prefix)&&!name.slice(prefix.length).includes('/'))
                .map(name=>({path:name.replace('sprites/','/characters/')})));
        }
        if(path.startsWith('/characters/')){
            const name=decodeURIComponent(path.slice(12)),file=`${name.includes('/')?'sprites':'cards'}/${name}`;
            return files.has(file)?new Response(files.get(file)):new Response(null,{status:404});
        }
        assert.ok(server.closed,'server writes must wait for the backup ZIP');
        writes.push(path);
        if(path==='/api/sprites/delete'){
            const {name,spriteName}=JSON.parse(options.body),slot=`sprites/${name}/${spriteName}`;
            if(server.failDelete===slot)return new Response(null,{status:503});
            removeByStem(slot);server.afterDelete();return response();
        }
        if(path==='/api/characters/delete'){
            const {avatar_url,delete_chats}=JSON.parse(options.body);
            assert.equal(delete_chats,false);
            files.delete(`cards/${avatar_url}`);server.afterDelete();return response();
        }
        if(path==='/api/sprites/upload'){
            const form=options.body,file=form.get('avatar'),name=`sprites/${form.get('name')}/${file.name}`;
            if(server.failUpload===name)return new Response(null,{status:503});
            removeByStem(name.slice(0,name.lastIndexOf('.')));
            files.set(name,await file.text());return response();
        }
        if(path==='/api/characters/import'){
            const form=options.body;files.set(`cards/${form.get('preserved_name')}`,await form.get('avatar').text());return response();
        }
        if(path==='/api/characters/merge-attributes'){restoredState.push(JSON.parse(options.body));return response();}
        throw new Error(`Unexpected API request ${path}`);
    };
    const backUp=(fallback=false)=>setAsideCards(local,[{...groups[0],cards:[originalCard]}],{sink:{
        write:async blob=>parts.push(blob),close:async()=>{server.closed=true;if(fallback)return new Blob(parts);},
    },folders:['Klee'],replacePaths,backupName});
    return {files,writes,restoredState,server,backUp,backupFile:()=>new Blob(parts)};
}

try{
    globalThis.location={href:'http://127.0.0.1/'};

    let fixture=setup(),backup=await fixture.backUp();
    assert.deepEqual(fixture.files,originals);
    assert.deepEqual(fixture.writes,[]);
    const archive=await readZip(fixture.backupFile());
    assert.ok(archive.entries.has(GAME_MANIFEST));
    fixture.server.failDelete='sprites/Klee/neutral';
    await assert.rejects(backup.replace(async()=>assert.fail('install started after a failed deletion')),/Removing .*503/);
    assert.deepEqual(fixture.files,originals,'a partial sprite deletion restores the originals');

    fixture=setup();backup=await fixture.backUp(true);
    assert.ok(backup.needsVerification);
    await assert.rejects(backup.replace(async()=>assert.fail('an unverified download cannot start the installation')),/Verify the saved/);
    const downloaded=fixture.backupFile(),wrong=new Blob([Uint8Array.of(0),downloaded.slice(1)]);
    await assert.rejects(backup.verifyDownload(wrong),/Choose the saved/);
    await assert.rejects(backup.verifyDownload(undefined),/Choose the saved/);
    assert.deepEqual(fixture.writes,[],'a missing or mismatched ZIP prevents all server writes');
    await backup.verifyDownload(downloaded);
    assert.ok(!backup.needsVerification);
    await backup.replace(async()=>{});
    assert.ok(fixture.writes.includes('/api/sprites/delete'));

    fixture=setup();backup=await fixture.backUp();
    const stop=new AbortController();fixture.server.afterDelete=()=>stop.abort();
    await assert.rejects(backup.replace(async()=>assert.fail('install started after cancellation'),stop.signal),{name:'AbortError'});
    assert.deepEqual(fixture.files,originals,'cancellation also restores a sprite deleted just before the stop');

    fixture=setup();backup=await fixture.backUp();
    fixture.server.failUpload=gameSadness;
    const entries=new Map([...incoming.keys(),GAME_MANIFEST].map(name=>[name,{name}]));
    const zip={entries,read:async({name})=>new Blob([name===GAME_MANIFEST?JSON.stringify({format:1}):incoming.get(name)])};
    await assert.rejects(backup.replace(async trackUpload=>{
        const result=await importArchive({ctx,zip,overwrite:new Set(replacePaths),trackUpload});
        assert.deepEqual(result.failed,[gameSadness]);
        throw new Error('The replacement was incomplete');
    }),/replacement was incomplete/);
    assert.deepEqual(fixture.files,originals,'replacement errors restore the overwritten card and remove incoming sprites');
    const state={avatar:card.avatar,chat:card.chat,create_date:card.create_date,fav:true,data:{extensions:{fav:true}}};
    assert.deepEqual(fixture.restoredState,[state],'automatic rollback also restores the native card state');

    fixture=setup();backup=await fixture.backUp();
    fixture.server.failDelete='sprites/Klee/neutral';fixture.server.failUpload=joy;
    await assert.rejects(backup.replace(async()=>{}),{name:'CharacterRecoveryError',message:/Replace what I already have.*player-backup.zip/});
    fixture.server.failUpload='';fixture.files.set(cardPath,'edited card');
    const kept=await importGameData({ctx,file:fixture.backupFile()});
    assert.deepEqual(kept,{added:1,skipped:2,failed:[],restored:true},'a backup respects the unchecked replace control');
    assert.equal(fixture.files.get(joy),'player joy');
    assert.equal(fixture.files.get(cardPath),'edited card');
    const restored=await importGameData({ctx,file:fixture.backupFile(),replace:true});
    assert.deepEqual(restored,{added:3,skipped:0,failed:[],restored:true});
    assert.deepEqual(fixture.files,originals,'the checked replace control restores existing originals');
    assert.deepEqual(fixture.restoredState,[state],'manual import restores the native card state too');

    const alias={...card,avatar:'my-klee.png'},aliasPath=`cards/${alias.avatar}`,custom='sprites/Klee/Original Outfit/neutral.webp';
    const aliasFiles=new Map([[aliasPath,'my own Klee'],[joy,'my own sprite'],[custom,'my own outfit']]);
    const aliasSettings={genshin_dialogue_ui:{outfits:{[alias.avatar]:[{folder:'Klee/Original Outfit'}]}}};
    fixture=setup(alias,aliasFiles,aliasSettings);backup=await fixture.backUp();
    const aliasArchive=await readZip(fixture.backupFile());
    assert.equal(await (await aliasArchive.read(aliasArchive.entries.get(aliasPath))).text(),'my own Klee');
    assert.equal(await (await aliasArchive.read(aliasArchive.entries.get(custom))).text(),'my own outfit');
    await assert.rejects(backup.replace(async()=>{
        assert.equal(fixture.files.has(aliasPath),false,'the player’s duplicate was set aside');
        throw new Error('Install could not finish');
    }),/Install could not finish/);
    assert.deepEqual(fixture.files,aliasFiles,'a failed replacement restores an alternate filename and its sprites');
    assert.deepEqual(fixture.restoredState,[{...state,avatar:alias.avatar}],'the original chat pointer survived');
    fixture=setup(alias,aliasFiles,aliasSettings);backup=await fixture.backUp();
    await backup.replace(async trackUpload=>{
        assert.equal(trackUpload(cardPath),true);
        const form=new FormData();form.append('preserved_name',card.avatar);
        form.append('avatar',new File(['game card'],card.avatar));
        await fetch('/api/characters/import',{body:form});
    });
    assert.deepEqual([...fixture.files],[[custom,'my own outfit'],[cardPath,'game card']],
        'a successful replacement leaves only the game card and keeps folders the release does not use');

    const lowerCard={...card,name:'klee',avatar:'klee.png'};
    const lowerSprite='sprites/klee/joy.png',mixed=new Map([['cards/klee.png','my card'],[lowerSprite,'my sprite'],[joy,'another sprite']]);
    fixture=setup(lowerCard,mixed);backup=await fixture.backUp();
    const mixedArchive=await readZip(fixture.backupFile());
    assert.equal(await (await mixedArchive.read(mixedArchive.entries.get(lowerSprite))).text(),'my sprite');
    assert.equal(await (await mixedArchive.read(mixedArchive.entries.get(joy))).text(),'another sprite');
    await backup.replace(async()=>{
        assert.ok(fixture.files.has(lowerSprite),'a case-distinct sprite folder is never part of the replacement');
        assert.ok(!fixture.files.has(joy),'the exact replacement folder was cleared');
    });
}finally{globalThis.fetch=nativeFetch;globalThis.location=nativeLocation;}

console.log('Character backup, failed ownership checks, rollback and manual recovery: all checks passed.');
