import assert from 'node:assert/strict';
import {battleSnapshot,commitRound,partyBag,unpaidEnemies} from '../../extension/genshin-dialogue-ui/battle-state.js';
import {battleDeck,startRound,tuneDie,declareEnd,enemyTurn,endPhase,finishRound,flee} from '../../extension/genshin-dialogue-ui/battle-engine.js';
import {CARD_DEFS} from '../../extension/genshin-dialogue-ui/battle-items.js';
import {activeEnemies,combatIdentity,combatState,USER_KEY} from '../../extension/genshin-dialogue-ui/combat-state.js';
import {characterDeck,cleanDeck,journeyCharacter} from '../../extension/genshin-dialogue-ui/starter-decks.js';

assert.deepEqual(cleanDeck({toString:4,constructor:4,'sweet-madame':2}),{'sweet-madame':2},'only real cards count toward a starter deck');

const ctx={characterId:0,name1:'Traveler',chat:[],chatMetadata:{},groups:[],characters:[{name:'Klee',avatar:'Klee.png'}],extensionSettings:{genshin_dialogue_ui:{}}};
const snapshot=()=>battleSnapshot(ctx,{duel:['Klee.png']});
const before=snapshot(),player=before.units.find(unit=>unit.id===USER_KEY);
player.element='Anemo';
const generated='shadowhunt-shell',regular=['starsigns','sweet-madame','toss-up'];
const options={dice:[{face:'Hydro'}],hand:[generated],deck:regular,items:CARD_DEFS,random:()=>0,strikeBack:false};
const round=startRound(before,options);
assert.equal(round.strikeBack,undefined,'startRound does not keep unused strikeBack state on the round');
assert.ok(tuneDie(round,0,0).ok);
assert.ok(declareEnd(round).ok);
if(round.phase==='action')enemyTurn(round);
endPhase(round);
const finished=finishRound(round);
assert.deepEqual(finished.hand,regular.slice(0,2),'draws take cards in pile order');
assert.deepEqual(finished.deck,[regular[2],generated]);
commitRound(ctx,before,finished,'tune');
const next=snapshot();
assert.deepEqual(battleDeck(next,()=>0),[regular[2],generated],'the next round keeps the pile order');
assert.equal(partyBag(ctx)[generated],undefined,'a generated card has not entered the permanent bag');
partyBag(ctx)['fried-egg']++;
assert.deepEqual(battleDeck(snapshot()),[regular[2],generated,'fried-egg'],'new loot joins the end of the existing pile');

const tooFull=startRound(before,{...options,dice:[],hand:Array(10).fill(regular[0]),deck:[generated],});
assert.ok(declareEnd(tooFull).ok);
if(tooFull.phase==='action')enemyTurn(tooFull);
endPhase(tooFull);
assert.deepEqual(tooFull.deck,[generated],'a bounced draw stays in the deck');
assert.deepEqual(battleDeck({bag:{},team:{party:{deckAdds:[generated]}}}),[generated],'legacy saves keep generated cards');

const escaped=startRound(next,{random:()=>0,strikeBack:false});
escaped.state.units.find(unit=>unit.id===USER_KEY).energy=2;
escaped.state.units.find(unit=>unit.id===USER_KEY).shield=3;
escaped.state.summons.push({name:'Oz',side:'party',rounds:2});
escaped.state.fields.push({name:'Burning'});
assert.ok(flee(escaped).success);
commitRound(ctx,next,finishRound(escaped),'flee');
assert.equal(combatState(ctx).battles[next.key],undefined);
const rematch=snapshot();
assert.equal(rematch.round,1);
assert.ok(rematch.fresh);
assert.deepEqual(rematch.summons,[]);
assert.deepEqual(rematch.fields,[]);
assert.equal(rematch.units.find(unit=>unit.id===USER_KEY).energy,0);
assert.equal(rematch.units.find(unit=>unit.id===USER_KEY).shield,0);

// A victory or escape committed by an older version may already be stored on disk.
combatState(ctx).battles[next.key]={round:1,units:{[USER_KEY]:{energy:2,shield:3}},summons:[{name:'Oz'}],supports:[]};
assert.deepEqual(snapshot().summons,[],'a legacy completed duel is cleared before a rematch');

{
    const enemy={name:'Hilichurl Fighter',avatar:'Hilichurl Fighter.png',data:{extensions:{silly_teyvat:{role:'enemy'}}}};
    const local={...ctx,characters:[enemy],chatMetadata:{}};
    const [foe]=activeEnemies(local),visit=combatState(local).visits[foe.key];
    visit.enemies[foe.avatar].hp=1;
    const before=battleSnapshot(local);
    const live=startRound(before,{dice:[],deck:['large-bubblebalm'],items:CARD_DEFS,strikeBack:false,random:()=>0});
    assert.ok(declareEnd(live).ok);
    assert.ok(enemyTurn(live).ok);
    assert.ok(endPhase(live).ok);
    const result=finishRound(live),loot=['sweet-madame'];
    assert.equal(result.state.units.find(unit=>unit.id===foe.avatar).hp,0);
    assert.ok(result.victory,'a lethal draw ends the fight');
    assert.deepEqual(result.deck,['small-bubblebalm']);
    assert.deepEqual(commitRound(local,before,result,'bubblebalm',{loot}).loot,loot);
    assert.deepEqual(unpaidEnemies(visit),[]);
    assert.equal(combatState(local).battles[before.key],undefined);
}
const groupCtx={...ctx,characterId:undefined,groupId:'journey',chatMetadata:{},
    characters:[{name:'Klee',avatar:'Klee.png'},{name:'Nahida',avatar:'Nahida.png'}],
    groups:[{id:'journey',members:['Klee.png','Nahida.png']}]};
assert.equal(combatIdentity({...groupCtx,characterId:1}),combatIdentity(groupCtx),'drafting a speaker keeps the same battle');
assert.notEqual(combatIdentity({...groupCtx,chatId:'another'}),combatIdentity(groupCtx),'a different chat in the same group ends the battle');
assert.notEqual(combatIdentity({...groupCtx,groupId:'other'}),combatIdentity(groupCtx),'groups with the same chat name stay separate');
assert.notEqual(combatIdentity({...ctx,characterId:1}),combatIdentity(ctx),'individual character chats stay separate');
assert.notEqual(combatIdentity({...groupCtx,groupId:'0'}),combatIdentity(ctx),'a group and a character with matching IDs stay separate');
assert.equal(journeyCharacter({...groupCtx,characterId:1}),'Klee.png','a drafted group speaker does not decide the starter deck');
assert.equal(journeyCharacter({...groupCtx,characterId:1,chatMetadata:{silly_teyvat_cast:{source:{avatar:'Klee.png'}}}}),'Klee.png');
{
    const traveler={name:'Aether',avatar:'Aether.png',data:{extensions:{silly_teyvat:{role:'character',element:'Geo'}}}};
    const travelerCtx={...ctx,characters:[traveler],extensionSettings:{genshin_dialogue_ui:{combatKits:{'Aether.png#Geo':{weapon:'bow'}}}}};
    assert.ok(characterDeck(travelerCtx,traveler.avatar)['raven-bow'],'the starter deck uses the Traveler’s weapon for the current element');
}
const duel=battleSnapshot(groupCtx,{duel:['Klee.png','Nahida.png']});
const board=structuredClone(duel),klee=board.units.find(unit=>unit.id==='Klee.png'),nahida=board.units.find(unit=>unit.id==='Nahida.png');
const priorStatus=[{stat:'frozen',rounds:1}],priorAura={element:'Hydro',elements:['Hydro']},priorIntent={move:0,target:USER_KEY};
Object.assign(klee,{shield:8,aura:priorAura,statuses:priorStatus,cooldowns:{2:0},enraged:true,usedRage:true,intent:priorIntent});
nahida.hp=0;
board.round=2;
board.active={party:USER_KEY,enemy:klee.id};
const spent='starsigns';
commitRound(groupCtx,duel,{state:board,first:'enemy',hand:['sweet-madame']},'multi-duel',{items:[spent]});
const resumed=battleSnapshot(groupCtx,{duel:['Klee.png']});
const opponent=resumed.units.find(unit=>unit.id===klee.id);
assert.equal(resumed.round,2);
assert.equal(resumed.fresh,false);
assert.equal(resumed.first,'enemy');
assert.deepEqual(resumed.hand,['sweet-madame']);
assert.equal(resumed.bag[spent],undefined,'a played card remains spent when the duel roster shrinks');
assert.equal(combatState(groupCtx).battles[duel.key],undefined,'the previous roster does not retain an independent copy');
assert.deepEqual([opponent.shield,opponent.aura,opponent.statuses,opponent.cooldowns,opponent.enraged,opponent.usedRage,opponent.intent],
    [8,priorAura,priorStatus,{2:0},true,true,priorIntent]);
const mage={name:'Pyro Abyss Mage',avatar:'Pyro Abyss Mage.png',data:{extensions:{silly_teyvat:{role:'enemy'}}}};
const mageCtx={...ctx,characters:[mage],chatMetadata:{}};
const mageUnit=state=>state.units.find(unit=>unit.id===mage.avatar);
assert.equal(mageUnit(battleSnapshot(mageCtx)).shield,14);
const retried=battleSnapshot(mageCtx);
assert.equal(mageUnit(retried).shield,14,'saving intent alone does not consume a starting shield');
const resolved=structuredClone(retried);
mageUnit(resolved).shield=0;
commitRound(mageCtx,retried,{state:resolved},'shield-broken');
assert.equal(mageUnit(battleSnapshot(mageCtx)).shield,0,'a broken shield stays broken in the next round');

// Mixed enemy-persona multi-round fight: spoils survive roster shrinkage and clean up on victory/flee.
{
    const hili={name:'Hilichurl Fighter',avatar:'Hilichurl Fighter.png',data:{extensions:{silly_teyvat:{role:'enemy'}}}};
    const boss={name:'Azhdaha',avatar:'Azhdaha.png',data:{extensions:{silly_teyvat:{role:'enemy'}}}};
    const klee={name:'Klee',avatar:'Klee.png',data:{extensions:{silly_teyvat:{role:'character'}}}};
    const mixedCtx={userAvatar:'me.png',name1:'Grunt',characterId:undefined,groupId:'mix',
        characters:[hili,boss,klee],groups:[{id:'mix',members:[boss.avatar,klee.avatar],disabled_members:[]}],
        chat:[],chatMetadata:{silly_teyvat_world:{location:{id:'arena'}},silly_teyvat_cast:{encounter:{key:'mix-visit',locationId:'arena',enemies:[boss.avatar],present:[klee.avatar],travellers:[]}}},
        extensionSettings:{genshin_dialogue_ui:{personaCharacters:{'me.png':hili.avatar}}},saveMetadataDebounced(){}};
    const r1=battleSnapshot(mixedCtx,{duel:[klee.avatar],includeEnemies:true});
    const after1=structuredClone(r1);
    after1.units.find(u=>u.id===boss.avatar).hp=0;
    commitRound(mixedCtx,r1,{state:after1,victory:false,fled:false,wiped:false},'mix-r1');
    const r2=battleSnapshot(mixedCtx,{duel:[klee.avatar],includeEnemies:true});
    assert.equal(r2.visit,'mix-visit','surviving duel round remembers the mixed fight visit');
    assert.equal(unpaidEnemies(combatState(mixedCtx).visits['mix-visit']).length,1,'defeated boss spoils wait for victory');
    const after2=structuredClone(r2);
    after2.units.find(u=>u.id===klee.avatar).hp=0;
    commitRound(mixedCtx,r2,{state:after2,victory:true,fled:false,wiped:false},'mix-r2');
    assert.deepEqual(unpaidEnemies(combatState(mixedCtx).visits['mix-visit']),[],'mixed victory clears visit spoils');

    // Reversed order: hostile character falls in Round 1, lone boss falls in Round 2.
    mixedCtx.chatMetadata.silly_teyvat_combat=undefined;
    const rev1=battleSnapshot(mixedCtx,{duel:[klee.avatar],includeEnemies:true});
    const revAfter1=structuredClone(rev1);
    const fallenKlee=revAfter1.units.find(u=>u.id===klee.avatar);
    fallenKlee.hp=0;
    commitRound(mixedCtx,rev1,{state:revAfter1,victory:false,fled:false,wiped:false},'rev-r1',{duelDrops:[fallenKlee]});
    const rev2=battleSnapshot(mixedCtx);
    assert.equal(rev2.duelSpoils.length,1,'earlier defeated duel character carries spoils into the lone boss round');
    assert.equal(rev2.duelSpoils[0].name,'Klee');
    const revAfter2=structuredClone(rev2);
    revAfter2.units.find(u=>u.id===boss.avatar).hp=0;
    commitRound(mixedCtx,rev2,{state:revAfter2,victory:true,fled:false,wiped:false},'rev-r2');
    assert.equal(combatState(mixedCtx).battles[rev2.key],undefined,'victory clears carried duel spoils');
}
console.log('Duel rematches and generated-card persistence: all checks passed.');
