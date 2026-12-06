import assert from 'node:assert/strict';
import {createPersonaAdapter} from '../../extension/genshin-dialogue-ui/persona-wardrobe.js';
import {createPersonaSessionAdapter} from '../../extension/genshin-dialogue-ui/persona-session.js';
import {linkedCardAvatar} from '../../extension/genshin-dialogue-ui/persona-link.js';
import {isJourneyGroup,isLegacyJourneyGroup} from '../../extension/genshin-dialogue-ui/journey-library.js';
import {NARRATOR_AVATAR} from '../../extension/genshin-dialogue-ui/narrator.js';

const nativeFetch=globalThis.fetch;
try{
    const portraits=new Map([['takeover-Test_One.png','player portrait']]);
    const characters=[{avatar:'Test One.png',name:'Test One',description:'First description'},{avatar:'Test_One.png',name:'Test Variant',description:'Second description'}];
    const ctx={userAvatar:'',characters,powerUserSettings:{personas:{'takeover-Test_One.png':'Player character'}},extensionSettings:{genshin_dialogue_ui:{}},getRequestHeaders:()=>({})};
    globalThis.fetch=async(url,options)=>{
        if(url==='/api/avatars/upload'){
            const name=options.body.get('overwrite_name');
            assert.ok(!portraits.has(name),'a new avatar upload must not overwrite an existing portrait');
            portraits.set(name,await options.body.get('avatar').text());return Response.json({path:name});
        }
        return new Response(String(url));
    };
    const personas=createPersonaAdapter(()=>ctx),first=await personas.takeOver(characters[0]),second=await personas.takeOver(characters[1]);
    assert.notEqual(first,second);
    assert.equal(portraits.get(first),'/characters/Test%20One.png');
    assert.equal(portraits.get(second),'/characters/Test_One.png');
    assert.equal(portraits.get('takeover-Test_One.png'),'player portrait');
    assert.equal(linkedCardAvatar(ctx,first),characters[0].avatar);
    assert.equal(linkedCardAvatar(ctx,second),characters[1].avatar);
    assert.equal(ctx.powerUserSettings.persona_descriptions[first].description,'First description');
    assert.equal(await personas.takeOver(characters[0]),first,'an existing link is reused without another upload');
    assert.equal(portraits.size,3);

    const journey={userAvatar:'',name1:'Traveler',characters:[{avatar:NARRATOR_AVATAR}],groups:[],chat:[],chatMetadata:{},chatId:'welcome',extensionSettings:{genshin_dialogue_ui:{}},getRequestHeaders:()=>({}),getCharacters:async()=>{},saveSettingsDebounced(){}};
    const groups=[],chats=new Map(),journal=new Map(),calls=[];let failEdit=true,loseCreate=false,failOpen=false;
    globalThis.fetch=async(url,options)=>{
        const path=String(url);
        if(path.endsWith('character-homes.json'))return Response.json({version:1});
        const body=JSON.parse(options.body);calls.push(path);
        switch(path){
            case '/api/chats/group/get':return Response.json(chats.get(body.id) || []);
            case '/api/chats/group/save':chats.set(body.id,body.chat);return Response.json({ok:true});
            case '/api/groups/all':return Response.json(groups);
            case '/api/groups/create':{
                delete body.silly_teyvat_journey;
                body.id=String(groups.length+1);groups.push(body);
                if(loseCreate)throw new Error('Response lost');
                return Response.json(body);
            }
            case '/api/groups/edit':{
                if(failEdit)return new Response(null,{status:503});
                groups[groups.findIndex(group=>group.id===body.id)]=body;return Response.json({ok:true});
            }
            default:throw new Error(`Unexpected request ${path}`);
        }
    };
    const opened=[];
    const adapter=()=>createPersonaSessionAdapter(()=>journey,{
        storage:()=>({getItem:key=>journal.get(key),setItem:(key,value)=>journal.set(key,value),removeItem:key=>journal.delete(key)}),
        loadScript:async()=>({isGenerating:()=>false,isChatSaving:false}),
        loadGroups:async()=>({openGroupById:async id=>{if(failOpen)return false;opened.push(id);return true;}}),
    });
    await assert.rejects(adapter().createSolo(journey,()=>true,{startAt:'first'}),/503/);
    assert.equal(chats.size,1);assert.equal(groups.length,1);
    assert.ok(isJourneyGroup(groups[0]));assert.ok(!isLegacyJourneyGroup(groups[0]),'startup must preserve a markerless solo group');
    failEdit=false;
    await adapter().createSolo(journey,()=>true,{startAt:'first'});
    assert.equal(calls.filter(path=>path==='/api/chats/group/save').length,1);
    assert.equal(calls.filter(path=>path==='/api/groups/create').length,1);
    assert.deepEqual(opened,['1']);assert.equal(journal.size,0);

    loseCreate=true;
    const session=adapter();
    await assert.rejects(session.createSolo(journey,()=>true,{startAt:'second'}),/Response lost/);
    loseCreate=false;failOpen=true;
    await assert.rejects(session.createSolo(journey,()=>true,{startAt:'second'}),/Your solo journey was saved/);
    assert.equal(journal.size,0,'an already saved journey is available in the library even when opening fails');
    failOpen=false;
    await session.createSolo(journey,()=>true,{startAt:'second'});
    assert.equal(groups.length,2);assert.equal(chats.size,2);assert.deepEqual(opened,['1','2']);
}finally{globalThis.fetch=nativeFetch;}
console.log('Persona filename separation and resumable journey saves: all checks passed.');
