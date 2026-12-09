import assert from 'node:assert/strict';
import {followGreeting,startCharacterAtHome,startGreetingAt} from '../../extension/genshin-dialogue-ui/character-location.js';
import {greetingIndex,normalizeScenes} from '../../extension/genshin-dialogue-ui/greeting-scenes.js';
import {writtenGreetings} from '../../extension/genshin-dialogue-ui/location-greetings.js';
import {cardUpdate} from '../../extension/genshin-dialogue-ui/card-profile.js';
import {moveCharacter,setCharacterHome} from '../../extension/genshin-dialogue-ui/location-cast.js';
import {seedCharacterHomes} from '../../extension/genshin-dialogue-ui/character-homes.js';
import {readFileSync} from 'node:fs';
globalThis.location=new URL('http://localhost/');
const point=(id,residents=[])=>({id,label:id,path:'/background.webp',waypoint:{mapId:'teyvat',x:1,y:1},residents});
const klee={name:'Klee',avatar:'Klee.png',first_mes:'At HQ.',data:{first_mes:'At HQ.',alternate_greetings:['At the lake.','Also at HQ.'],extensions:{silly_teyvat:{greetings:[null,{location:'lake',scenario:'Fish blasting at Starfell Lake.'}]}}}};
const world=()=>({characters:[klee],characterId:0,groupId:null,groups:[],chat:[{mes:'At HQ.',swipe_id:0,swipes:['At HQ.','At the lake.','Also at HQ.']}],chatMetadata:{},
    extensionSettings:{genshin_dialogue_ui:{defaultCharacterLocations:{'Klee.png':'hq'},backgroundRegions:[{id:'mond',name:'Mondstadt',locations:[point('hq',['Klee.png']),point('lake'),point('winery')]}]}},saveSettingsDebounced(){},saveMetadataDebounced(){}});
const at=ctx=>ctx.chatMetadata.silly_teyvat_world.location.id;

let ctx=world();
assert.equal(greetingIndex(ctx),0);
assert.equal(startCharacterAtHome(ctx),true);
assert.equal(at(ctx),'hq','a greeting with no waypoint starts at home');
assert.equal(ctx.chatMetadata.scenario,undefined);
console.log('PASS an unlinked greeting starts at home with the card scenario');

ctx.chat[0].swipe_id=1;ctx.chat[0].mes='At the lake.';
assert.equal(followGreeting(ctx),true);
assert.equal(at(ctx),'lake');
assert.equal(ctx.chatMetadata.scenario,'Fish blasting at Starfell Lake.');
assert.equal(ctx.chatMetadata.silly_teyvat_cast.placements['Klee.png'],'lake');
assert.equal(ctx.chatMetadata.silly_teyvat_cast.opening.locationId,'lake');
console.log('PASS swiping to a linked greeting moves the opening scene there with its scenario');

ctx.chat[0].swipe_id=2;
assert.equal(followGreeting(ctx),true);
assert.equal(at(ctx),'hq');
assert.equal(ctx.chatMetadata.scenario,undefined,'our scenario override is cleared again');
console.log('PASS swiping back to an unlinked greeting returns home and clears the scenario');

ctx.chatMetadata.scenario='My own scenario.';ctx.chat[0].swipe_id=1;followGreeting(ctx);
assert.equal(ctx.chatMetadata.scenario,'My own scenario.','a scenario the player wrote is kept');
console.log('PASS a player-written scenario override is never replaced');

ctx=world();ctx.chat[0].swipe_id=1;startCharacterAtHome(ctx);
ctx.chatMetadata.silly_teyvat_cast.opening.active=false;ctx.chat[0].swipe_id=0;
followGreeting(ctx);
assert.equal(at(ctx),'lake','after the party has moved on, a swipe does not move it');
console.log('PASS a new chat on a linked greeting starts there, and a swipe after travelling stays put');

ctx=world();ctx.chat[0].swipe_id=5;
assert.equal(greetingIndex(ctx),-1);
assert.equal(followGreeting(ctx),false);
console.log('PASS a generated swipe past the greetings belongs to no greeting');

assert.deepEqual(writtenGreetings(klee,'lake','hq'),['At the lake.']);
assert.deepEqual(writtenGreetings(klee,'hq','hq'),['At HQ.','Also at HQ.']);
assert.deepEqual(writtenGreetings(klee,'winery','hq'),[]);
console.log('PASS meeting alone uses the greetings written for that place');

const update=cardUpdate(klee,{greetings:[{text:'A',location:'',scenario:''},{text:'B',location:'lake',scenario:' S '},{text:'C',location:'',scenario:''}]});
assert.equal(update.data.first_mes,'A');
assert.deepEqual(update.data.alternate_greetings,['B','C']);
assert.deepEqual(update.data.extensions.silly_teyvat.greetings,[null,{location:'lake',scenario:'S'}]);
assert.throws(()=>cardUpdate(klee,{greetings:[{text:' '}]}),/first greeting/);
assert.deepEqual(normalizeScenes([{location:'x'}],3),[{location:'x'}]);
console.log('PASS saving greetings writes the first message, alternates and their scenes in order');

ctx=world();setCharacterHome(ctx,'Klee.png','winery');
const regions=ctx.extensionSettings.genshin_dialogue_ui.backgroundRegions[0].locations;
assert.deepEqual(regions.find(l=>l.id==='winery').residents,['Klee.png']);
assert.deepEqual(regions.find(l=>l.id==='hq').residents,[]);
assert.equal(ctx.extensionSettings.genshin_dialogue_ui.defaultCharacterLocations['Klee.png'],'winery');
startCharacterAtHome(ctx);assert.equal(at(ctx),'winery');
console.log('PASS setting a home from Profile moves the resident and the default start');

// A journey begun on the world map with Klee at a waypoint: her chat opens on a greeting set there, and starts there.
for(const [place,swipes] of [['lake',[1]],['hq',[0,2]]]){
    for(const roll of [0,.99]){
        ctx=world();startCharacterAtHome(ctx);
        assert.equal(startGreetingAt(ctx,place,()=>roll),true);
        assert.ok(swipes.includes(ctx.chat[0].swipe_id),`${place} opens on a greeting set there`);
        assert.equal(ctx.chat[0].mes,ctx.chat[0].swipes[ctx.chat[0].swipe_id]);
        assert.equal(at(ctx),place);assert.equal(ctx.chatMetadata.silly_teyvat_cast.opening.locationId,place);
    }
}
ctx=world();startCharacterAtHome(ctx);startGreetingAt(ctx,'winery',()=>.99);
assert.equal(at(ctx),'winery','a place with no greeting of its own still starts there');
assert.equal(ctx.chat[0].swipe_id,2,'on a greeting set nowhere');
assert.equal(ctx.chatMetadata.silly_teyvat_cast.placements['Klee.png'],'winery');
console.log('PASS a journey started on the map opens on a greeting set at that waypoint and starts there');

// The map's character picker: with no chat open it moves where Klee lives; in a chat, only where she is in it.
ctx=world();ctx.characterId=undefined;ctx.chatMetadata={};
moveCharacter(ctx,'Klee.png','winery');
let places=ctx.extensionSettings.genshin_dialogue_ui.backgroundRegions[0].locations;
assert.deepEqual(places.find(l=>l.id==='winery').residents,['Klee.png']);
assert.equal(ctx.extensionSettings.genshin_dialogue_ui.defaultCharacterLocations['Klee.png'],'winery');
assert.equal(ctx.chatMetadata.silly_teyvat_cast,undefined,'nothing is written to the welcome page');
ctx=world();moveCharacter(ctx,'Klee.png','lake');
places=ctx.extensionSettings.genshin_dialogue_ui.backgroundRegions[0].locations;
assert.deepEqual(places.find(l=>l.id==='hq').residents,['Klee.png'],'where she lives is unchanged');
assert.equal(ctx.extensionSettings.genshin_dialogue_ui.defaultCharacterLocations['Klee.png'],'hq');
assert.equal(ctx.chatMetadata.silly_teyvat_cast.placements['Klee.png'],'lake');
moveCharacter(ctx,'Klee.png',null);
assert.equal(ctx.chatMetadata.silly_teyvat_cast.placements['Klee.png'],null,'removed from the place in this chat only');
assert.deepEqual(places.find(l=>l.id==='hq').residents,['Klee.png']);
console.log('PASS map moves change the default with no chat open and only the chat with one open');

const catalog=JSON.parse(readFileSync(new URL('../../extension/genshin-dialogue-ui/assets/world-locations/character-homes.json',import.meta.url),'utf8'));
const move=catalog.relocations.find(item=>item.name==='Aether');
for(const hadOldHome of [false,true]){
    const aether={name:'Aether',avatar:'Aether.png',data:{extensions:{silly_teyvat:{role:'character'}}}};
    const prefs={homeBindingsVersion:catalog.version-1,backgroundRegions:[{locations:[point(move.to)]}],
        defaultCharacterLocations:hadOldHome?{'Aether.png':move.from}:{}};
    const traveler={characters:[aether],extensionSettings:{genshin_dialogue_ui:prefs},saveSettingsDebounced(){}};
    seedCharacterHomes(traveler,catalog);
    assert.equal(prefs.homeBindingsVersion,catalog.version,'a missing source does not strand the migration');
    if(hadOldHome)assert.deepEqual(prefs.backgroundRegions[0].locations[0].residents,['Aether.png']);
}
