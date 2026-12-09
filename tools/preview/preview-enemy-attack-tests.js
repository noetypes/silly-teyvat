import {autoBattle} from './preview-battle-auto.js';
import {mountCombat} from './combat.js';
import {combatState,partyStatus,healParty,USER_KEY} from './combat-state.js';
import {battleSnapshot,commitRound,partyBag,partyDeck} from './battle-state.js';
import {playScriptedRound} from './preview-battle-fixtures.js';
import {nearestGuild,resolveDefeat} from './defeat.js';
import {findKatheryne,isGuildLocation} from './guild.js';
import {travelState} from './backgrounds.js';
import {combatTrigger} from './enemy-actions.js';
import {locationCastState,commitTeleportParty} from './location-cast.js';
import {shouldGenerateAfterSend} from './choices-api.js';

// Party health, enemy moves in the battle round and the Guild rescue after a defeat.
export async function runEnemyAttackTests(){
    const out=[],check=(name,ok)=>{out.push(`${ok?'PASS':'FAIL'} ${name}`);if(!ok)throw Error(out.join('\n'));};
    const host=document.createElement('div');host.style.cssText='position:fixed;left:-200vw';document.body.append(host);const originalRandom=Math.random;let ui;
    const path=new URL('preview-landscape.svg',location.href).pathname;
    const place=(id,label,x,y,extra={})=>({id,label,path,blank:false,residents:[],waypoint:{mapId:'teyvat',x,y},...extra});
    function fixture({element='Pyro',klee=30,solo=false}={}){
        const card=(name,props)=>({name,avatar:name+'.png',data:{extensions:{silly_teyvat:props}}});
        const ctx={name1:'Traveler',characterId:0,groupId:'g',chatId:'enemy-attack-fixture',
            characters:[card('Klee',{role:'character',playable:true,element:'Pyro',maxHp:klee}),card('Slime',{role:'enemy',maxHp:50,element}),card('Katheryne',{role:'character',playable:false})],
            groups:[{id:'g',members:solo?['Slime.png']:['Klee.png','Slime.png'],disabled_members:[]}],
            chat:[{name:'Slime',mes:'“Grr.”',is_user:false,original_avatar:'Slime.png'}],
            chatMetadata:{silly_teyvat_world:{regionId:'wild-region',location:place('wild','Wilds',0,0,{wilderness:true})},silly_teyvat_cast:{core:['Klee.png'],managed:['Slime.png'],placements:{},encounter:{key:'visit-a',locationId:'wild',present:[],travellers:['Klee.png'],enemies:['Slime.png']}}},
            extensionSettings:{genshin_dialogue_ui:{backgroundRegions:[
                {id:'wild-region',name:'Wilds',locations:[place('wild','Wilds',0,0,{wilderness:true})]},
                {id:'far',name:'Far',locations:[place('guild-far',"Adventurers' Guild, Far Harbor",5000,5000)]},
                {id:'near',name:'Near',locations:[place('guild-near',"Adventurers' Guild, Nearby City",300,200),place('shop','Shop',10,10)]}]}},
            extensionPrompts:{},saveChat:async()=>{},saveSettingsDebounced(){},setExtensionPrompt(key,value){this.extensionPrompts[key]={value};},getThumbnailUrl:()=>path};
        return ctx;
    }
    function mount(ctx,{defeats=[],run,result}={}){
        const rolls=[],messages=[];
        const adapter={async append(c,record){messages.push(record);c.chat.push({name:record.name||'Narrator',mes:record.text,is_user:false,extra:{type:'narrator',silly_teyvat_combat:record.event}});},async react(){},async finishSend(){},async defeat(c){const r=resolveDefeat(c);defeats.push(r);return r;}};
        const plans=[],battle=autoBattle({log:plans});
        if(run)battle.run=run;if(result)battle.result=result;
        const instance=mountCombat({instant:true,host,getContext:()=>ctx,adapter,diceAdapter:{async roll(roll,options){rolls.push({roll,options});return true;},cancel(){},dispose(){}},battleAdapter:battle});
        instance.sync({on:true,id:ctx.chat.length-1});ui=instance;return {ui:instance,rolls,messages,defeats,plans};
    }
    try{
        let ctx=fixture();
        check('you and your party members have health from their movesets',partyStatus(ctx).map(m=>`${m.avatar}:${m.hp}/${m.maxHp}`).join()===`${USER_KEY}:34/34,Klee.png:30/30`);
        check('enemies are never part of the party',!partyStatus(ctx).some(m=>m.avatar==='Slime.png'));
        const snap=battleSnapshot(ctx);
        check('the battle snapshot holds you, your ally and the enemy',snap.units.map(u=>`${u.side}:${u.id}`).join()===`party:${USER_KEY},party:Klee.png,enemy:Slime.png`);
        check('an elemental enemy fights with its own element',snap.units.find(u=>u.id==='Slime.png').element==='Pyro');
        check('an enemy without an element is physical',battleSnapshot(fixture({element:'None'})).units.find(u=>u.id==='Slime.png').element==='Physical');
        const round=playScriptedRound(snap,[],{random:()=>.5});
        const strike=round.timeline.find(e=>e.type==='hit'&&e.actor==='Slime.png');
        check('the enemy strikes a party member with its own move',Boolean(strike)&&round.timeline.some(e=>e.type==='act'&&e.actor==='Slime.png'&&e.name==='Strike'));
        check('an enemy attack of a member\'s own element is resisted',strike.target!=='Klee.png'||strike.resisted);
        const event=commitRound(ctx,snap,round,'round-1'),hit=round.state.units.find(u=>u.id===strike.target);
        check('damage reduces the target’s health and is saved in the chat',partyStatus(ctx).find(m=>m.avatar===strike.target).hp===hit.hp&&combatState(ctx).party[strike.target].hp===hit.hp&&hit.hp<hit.maxHp);
        check('the same round cannot be applied twice',commitRound(ctx,snap,round,'round-1')===null&&event.kind==='round');
        let stale=false;try{commitRound(ctx,snap,round,'round-2');}catch{stale=true;}check('a round resolved against old health is rejected',stale);
        healParty(ctx);check('healing restores everyone',partyStatus(ctx).every(m=>m.hp===m.maxHp));
        // Played cards are not used up: they sit out the rest of the battle, then return to the deck.
        {const c=fixture(),bag=partyBag(c),id=Object.keys(partyDeck(c))[0],had=bag[id],inDeck=partyDeck(c)[id];
        const s1=battleSnapshot(c);commitRound(c,s1,playScriptedRound(s1,[],{random:()=>.5}),'card-1',{items:[id]});
        const s2=battleSnapshot(c);
        check('a card played stays in the bag but leaves this battle\'s deck',partyBag(c)[id]===had&&partyDeck(c)[id]===inDeck&&(s2.bag[id] || 0)===inDeck-1);
        commitRound(c,s2,{...playScriptedRound(s2,[],{random:()=>.5}),victory:true},'card-2');
        check('the next battle deals every played card again',(battleSnapshot(c).bag[id] || 0)===inDeck&&partyBag(c)[id]===had);}
        {const statueCtx=fixture(),regions=statueCtx.extensionSettings.genshin_dialogue_ui.backgroundRegions;
        regions[0].locations.push(place('statue','Statue of The Seven',50,50,{wilderness:true,statue:'Anemo'}),place('wilds-2','Deeper Wilds',80,80,{wilderness:true}));
        const hurt=()=>{partyStatus(statueCtx);for(const entry of Object.values(combatState(statueCtx).party))entry.hp=1;};
        hurt();commitTeleportParty(statueCtx,{destination:'wilds-2',decisions:[]});const stillHurt=partyStatus(statueCtx).every(m=>m.hp===1);
        commitTeleportParty(statueCtx,{destination:'statue',decisions:[]});
        check('arriving at a Statue of The Seven heals the party, even one set as wilderness',stillHurt&&partyStatus(statueCtx).every(m=>m.hp===m.maxHp));}
        check('the nearest Adventurers’ Guild is chosen by map distance',nearestGuild(ctx).location.id==='guild-near'&&isGuildLocation(nearestGuild(ctx).location)&&!isGuildLocation({label:'Shop'}));

        // Full flow through the combat UI: round, enemy counterattack, party health HUD.
        Math.random=()=>.5;
        ctx=fixture();let c=mount(ctx);c.ui.setArmed(true);
        const message={name:'Traveler',is_user:true,is_system:false,mes:'“Back off!”'};ctx.chat.push(message);c.ui.sync({on:true,id:ctx.chat.length-1,generating:true});
        await c.ui.onUserMessage(ctx.chat.length-1);
        check('one round rolls the party dice once and plays the round on the board',c.rolls.length===1&&c.rolls[0].roll.kind==='fuel'&&c.plans.length===1&&c.plans[0].state.units.some(u=>u.id==='Slime.png'));
        check('the round is saved as a narrator fact with the enemy\'s move',c.messages.at(-1).event.kind==='round'&&/Slime used Strike/.test(c.messages.at(-1).text));
        const hurt=partyStatus(ctx).find(m=>m.hp<m.maxHp);
        check('a party member\'s health dropped',Boolean(hurt));
        c.ui.sync({on:true,id:ctx.chat.length-1,generating:false});
        check('a party health panel shows you and your allies',!host.querySelector('#gi-party-health').hidden&&host.querySelectorAll('.gi-party-member').length===2&&host.querySelector('#gi-party-health').textContent.includes(`${hurt.hp} / ${hurt.maxHp}`));
        check('the model is told the party’s health',ctx.extensionPrompts.silly_teyvat_combat.value.includes(`${hurt.name}: ${hurt.hp}/${hurt.maxHp} HP`));
        c.ui.dispose();ui=null;

        // Strike-back can be switched off.
        ctx=fixture();ctx.extensionSettings.genshin_dialogue_ui.enemyStrikeBack=false;c=mount(ctx);c.ui.setArmed(true);
        ctx.chat.push({name:'Traveler',is_user:true,is_system:false,mes:'“Hey.”'});c.ui.sync({on:true,id:ctx.chat.length-1,generating:true});await c.ui.onUserMessage(ctx.chat.length-1);
        check('enemies only strike back when enabled',c.rolls.length===1&&partyStatus(ctx).every(m=>m.hp===m.maxHp)&&!/Enemies strike back/.test(c.messages.at(-1).text));c.ui.dispose();ui=null;

        ctx=fixture();combatState(ctx).party={[USER_KEY]:{hp:1,maxHp:34}};
        c=mount(ctx,{run(snapshot){snapshot.active.party=USER_KEY;return playScriptedRound(snapshot,[],{random:()=>.5,enemyFirst:true});}});
        await c.ui.attack('Slime.png',{react:false});
        check('the player can fall without ending a fight with a standing ally',partyStatus(ctx).some(m=>m.avatar===USER_KEY&&m.hp===0)&&partyStatus(ctx).some(m=>m.avatar==='Klee.png'&&m.hp>0)&&!c.defeats.length);
        c.ui.dispose();ui=null;

        {const origin=fixture(),other=fixture(),recorded=[];other.chatId='another-chat';let current=origin;
        const board=autoBattle();board.run=snapshot=>{
            const state=structuredClone(snapshot);state.units.find(unit=>unit.side==='enemy').hp=0;
            return {state,victory:true,wiped:false,fled:false,played:[],timeline:[],stats:{reactions:[]}};
        };
        ui=mountCombat({host,getContext:()=>current,battleAdapter:board,diceAdapter:{cancel(){},dispose(){}},adapter:{async append(c,record){
            recorded.push([c.chatId,record.event.kind]);current=other;
        }}});
        ui.sync({on:true,id:0});await ui.attack('Slime.png',{react:false});
        check('switching away during a round save never writes combat narration to the new chat',recorded.length===1&&recorded[0][0]===origin.chatId&&recorded[0][1]==='round');
        ui.dispose();ui=null;}

        ctx=fixture();
        const trigger=ctx.chat[0];trigger.mes+=` ${combatTrigger(ctx)}`;
        c=mount(ctx,{run(snapshot){
            const state=structuredClone(snapshot);state.units.find(unit=>unit.side==='enemy').hp=0;
            return {state,victory:true,wiped:false,fled:false,played:[],timeline:[],stats:{reactions:[]}};
        }});
        for(let attempt=0;attempt<20&&trigger.extra?.silly_teyvat_forced?.status!=='resolved';attempt++)await new Promise(resolve=>setTimeout(resolve,10));
        c.ui.sync({on:true,id:ctx.chat.length-1});
        check('victory after a hostile enemy attacks ends combat without another message',trigger.extra?.silly_teyvat_forced?.status==='resolved'&&!c.ui.engaged);
        c.ui.dispose();ui=null;

        // Running out of HP.
        ctx=fixture({solo:true});combatState(ctx).party={[USER_KEY]:{hp:2,maxHp:34}};const defeats=[];c=mount(ctx,{defeats});c.ui.setArmed(true);
        const doomed={name:'Traveler',is_user:true,is_system:false,mes:'“Take this!”'};
        ctx.chat.push(doomed);c.ui.sync({on:true,id:ctx.chat.length-1,generating:true});await c.ui.onUserMessage(ctx.chat.length-1);
        const cast=locationCastState(ctx),result=defeats[0];
        check('running out of HP sends you to the nearest Adventurers’ Guild',Boolean(result)&&travelState(ctx).location.id==='guild-near'&&result.from.label==='Wilds');
        check('Katheryne is placed at that Guild and in the scene',cast.placements['Katheryne.png']==='guild-near'&&cast.encounter.present.includes('Katheryne.png')&&cast.encounter.enemies.length===0);
        check('the arrival is a defeat arrival so she can explain how you were found',cast.arrival.kind==='defeat'&&cast.arrival.defeat.from==='Wilds'&&!cast.arrival.handled);
        check('everyone is healed',partyStatus(ctx).every(m=>m.hp===m.maxHp));
        check('the rescue is saved as a narrator message',/ran out of HP/.test(c.messages.at(-1).text)&&c.messages.at(-1).event.kind==='defeat');
        check('a wipe leaves the rescue as the next scene without a suggested-reply generation',doomed.extra.silly_teyvat_send_attack.wiped&&!shouldGenerateAfterSend(doomed));
        c.ui.dispose();ui=null;

        ctx=fixture({solo:true});combatState(ctx).party={[USER_KEY]:{hp:2,maxHp:34}};
        let closeResult,showResult;
        const showing=new Promise(resolve=>{showResult=resolve;});
        c=mount(ctx,{result(){showResult();return new Promise(resolve=>{closeResult=resolve;});}});
        const roundInProgress=c.ui.attack('Slime.png',{react:false});
        await Promise.race([showing,roundInProgress]);
        check('the saved wipe is marked for recovery before the player exits Defeat',closeResult&&combatState(ctx).pendingDefeat&&partyStatus(ctx)[0].hp===0);
        const reopened={...ctx,chat:structuredClone(ctx.chat),chatMetadata:structuredClone(ctx.chatMetadata)};
        c.ui.dispose();closeResult();await roundInProgress;
        c=mount(reopened);
        for(let attempt=0;attempt<20&&c.ui.busy;attempt++)await new Promise(resolve=>setTimeout(resolve,10));
        c.ui.sync({on:true,id:reopened.chat.length-1});
        check('reopening a wiped chat performs Guild recovery once',c.defeats.length===1&&!combatState(reopened).pendingDefeat&&partyStatus(reopened)[0].hp===34&&travelState(reopened).location.id==='guild-near'&&c.messages.filter(m=>m.event.kind==='defeat').length===1);
        c.ui.dispose();ui=null;

        ctx=fixture();ctx.characters.pop();
        check('without a Katheryne card the rescue still works',resolveDefeat(ctx).katheryne===null&&findKatheryne(ctx)===undefined);
    }catch(error){out.push(`ERROR ${error.message}`);}
    finally{Math.random=originalRandom;ui?.dispose();host.remove();}
    return out.join('; ');
}
