import assert from 'node:assert/strict';
import {battleSnapshot,commitRound,partyBag} from '../../extension/genshin-dialogue-ui/battle-state.js';
import {startRound,tuneDie,declareEnd,enemyTurn,endPhase,finishRound,flee} from '../../extension/genshin-dialogue-ui/battle-engine.js';
import {CARD_DEFS} from '../../extension/genshin-dialogue-ui/battle-items.js';
import {combatState,USER_KEY} from '../../extension/genshin-dialogue-ui/combat-state.js';

const ctx={characterId:0,name1:'Traveler',chat:[],chatMetadata:{},groups:[],characters:[{name:'Klee',avatar:'Klee.png'}],extensionSettings:{genshin_dialogue_ui:{}}};
const snapshot=()=>battleSnapshot(ctx,{duel:['Klee.png']});
const before=snapshot(),player=before.units.find(unit=>unit.id===USER_KEY);
player.element='Anemo';
const generated='shadowhunt-shell',regular=['starsigns','sweet-madame','toss-up'];
const options={dice:[{face:'Hydro'}],hand:[generated],deck:regular,items:CARD_DEFS,random:()=>0,strikeBack:false};
const round=startRound(before,options);
assert.ok(tuneDie(round,0,0).ok);
assert.ok(declareEnd(round).ok);
if(round.phase==='action')enemyTurn(round);
endPhase(round);
const finished=finishRound(round);
assert.deepEqual(finished.state.team.party.deckAdds,[generated]);
commitRound(ctx,before,finished,'tune');
const next=snapshot();
assert.deepEqual(next.team.party.deckAdds,[generated],'the next round can draw the generated card');
assert.equal(partyBag(ctx)[generated],undefined,'a generated card has not entered the permanent bag');

const tooFull=startRound(before,{...options,dice:[],hand:Array(10).fill(regular[0]),deck:[generated],});
tooFull.state.team.party.deckAdds=[generated];
assert.ok(declareEnd(tooFull).ok);
if(tooFull.phase==='action')enemyTurn(tooFull);
endPhase(tooFull);
assert.deepEqual(tooFull.state.team.party.deckAdds,[generated],'a bounced draw stays in the deck');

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
console.log('Duel rematches and generated-card persistence: all checks passed.');
