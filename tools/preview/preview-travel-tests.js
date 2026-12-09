import {mountLocationCast,locationCastState} from './location-cast.js';
import {backgroundRegions,travelState,mountBackgrounds} from './backgrounds.js';
import {mediaSettings} from './media-store.js';
import {teleportTo,worldScalePrompt} from './world-data.js';
import {startCharacterAtHome} from './character-location.js';
import {mountWorldMap} from './world-map.js';
import {travelHistoryText} from './travel-history.js';

export async function runTravelTests(){
 const results=[],check=(name,ok)=>{results.push(`${ok?'PASS':'FAIL'} ${name}`);if(!ok)throw Error(name);},pause=()=>new Promise(r=>setTimeout(r,35));
 const host=document.createElement('div');document.body.append(host);let cast,background,map;
 const characters=['Kachina','Xilonen','Qiqi','Baizhu'].map(name=>({name,avatar:name+'.png'}));
 const path=new URL('preview-landscape.svg',location.href).pathname;
 const old={id:'echoes',label:'Children of Echoes',path,residents:['Kachina.png'],waypoint:{mapId:'teyvat',x:0,y:0}},bubu={id:'bubu',label:'Bubu Pharmacy',path,residents:['Qiqi.png','Baizhu.png'],waypoint:{mapId:'teyvat',x:300,y:400}},road={id:'road',label:'Liyue road',path,residents:[],waypoint:{mapId:'teyvat',x:600,y:800}};
 const ctx={characters,characterId:0,groupId:'g',groups:[{id:'g',members:['Kachina.png'],disabled_members:[]}],chatId:'travel-fixture',name1:'Traveler',chat:[{name:'Kachina',mes:'"Hello."'}],chatMetadata:{},extensionSettings:{},saveChat(){},saveSettingsDebounced(){},saveMetadataDebounced(){},setExtensionPrompt(){}};
 mediaSettings(ctx).randomEncounters=false;backgroundRegions(ctx).push({id:'natlan',name:'Natlan',locations:[old]},{id:'liyue',name:'Liyue',locations:[bubu,road]});
 const reset=(members=['Kachina.png'])=>{ctx.chatMetadata={};ctx.groups[0].members=members;Object.assign(travelState(ctx),{regionId:'natlan',location:structuredClone(old)});};
 const sync=()=>cast.sync({on:true,generating:false}),click=answer=>host.querySelector(`[data-party="${answer}"]`).click();
 try{
  mediaSettings(ctx).allowMainDeparture=true;reset();cast=mountLocationCast({host,getContext:()=>ctx,adapter:{async apply(c,plan,current){if(!current())return false;c.groups[0].members=plan.members;return true;}}});sync();await pause();
  let pending=cast.prepareTeleport(bubu);await pause();
  check('main-character departure opens the native companion question',host.querySelector('#gi-travel-party').open&&host.querySelector('h2').textContent==='Take Kachina with you?');click('no');let plan=await pending;
  check('companion answers remain a draft until Teleport commits',travelState(ctx).location.id==='echoes'&&ctx.groups[0].members.join()==='Kachina.png'&&!Object.keys(locationCastState(ctx).placements).length);
  cast.commitTeleport(plan);teleportTo(ctx,'bubu',{avatars:plan.travellers});sync();await pause();
  check('Bubu residents replace the declined main card in the party',ctx.groups[0].members.join()==='Qiqi.png,Baizhu.png');
  check('saved travel text names who was found at the destination and leaves out the left-behind character',/^Traveler travelled 500 m from Children of Echoes to Bubu Pharmacy and found (Qiqi and Baizhu|Baizhu and Qiqi)\.$/.test(ctx.chat.at(-1).mes));
  check('three people found are listed with a serial comma, and travellers are not listed as found',travelHistoryText(ctx,old,bubu,['Kachina.png'],['Kachina.png','Xilonen.png','Qiqi.png','Baizhu.png'])==='Traveler and Kachina travelled 500 m from Children of Echoes to Bubu Pharmacy and found Xilonen, Qiqi, and Baizhu.');
  check('an empty destination keeps the plain travel text',travelHistoryText(ctx,old,road,[],[])==='Traveler travelled 1.00 km from Children of Echoes to Liyue road.');
  reset(['Kachina.png','Xilonen.png']);ctx.chatId='second';sync();await pause();pending=cast.prepareTeleport(road);await pause();
  check('other companions are asked before the main card',host.querySelector('h2').textContent==='Take Xilonen with you?');click('yes');await pause();check('taking another speaker unlocks the main-character choice',host.querySelector('h2').textContent==='Take Kachina with you?');click('no');plan=await pending;cast.commitTeleport(plan);teleportTo(ctx,'road',{avatars:plan.travellers});sync();await pause();
  check('Xilonen can become the sole remaining character',ctx.groups[0].members.join()==='Xilonen.png');
  reset();ctx.chatId='last-speaker';sync();await pause();pending=cast.prepareTeleport(road);await pause();check('the last companion is offered the same choice',host.querySelector('#gi-travel-party').open);click('no');plan=await pending;
  check('the final character may stay at home while the player travels alone',plan.travellers.length===0&&!host.querySelector('#gi-travel-party').open);
  pending=cast.prepareTeleport(bubu);await pause();click('cancel');check('cancel leaves the current location and roster intact',await pending===null&&travelState(ctx).location.id==='echoes'&&ctx.groups[0].members.join()==='Kachina.png');
  cast.dispose();cast=null;
  ctx.groupId=null;mediaSettings(ctx).defaultCharacterLocations={'Kachina.png':'echoes'};teleportTo(ctx,'bubu',{record:false});const count=ctx.chat.length;startCharacterAtHome(ctx);
  check('reopening a chat with a saved location resumes there instead of going home',travelState(ctx).location.id==='bubu'&&ctx.chat.length===count);
  travelState(ctx).location=null;startCharacterAtHome(ctx);
  check('opening a new solo chat starts at the card’s tied home without a travel message',travelState(ctx).location.id==='echoes'&&ctx.chat.length===count);
  check('default World scale omits other-region waypoint names',!worldScalePrompt(ctx).includes('Bubu Pharmacy'));
  mediaSettings(ctx).worldPromptAllRegions=true;check('entire-world option includes other regions',worldScalePrompt(ctx).includes('Bubu Pharmacy'));mediaSettings(ctx).worldPromptAllRegions=false;
  map=mountWorldMap({host,getContext:()=>ctx});map.sync({on:true});map.open();await pause();
  check('map settings expose main-departure and prompt-scope toggles',!!host.querySelector('#gi-map-main-departure')&&!!host.querySelector('#gi-map-world-scope'));map.dispose();map=null;
  // SillyTavern's welcome page: no chat is open, so the map browses instead of starting a journey on its own.
  const openChar=ctx.characterId,groupCount=ctx.groups.length,placeBefore=travelState(ctx).location?.id,started=[];let startResult=false;ctx.characterId=undefined;
  ctx.groups.push({id:'saved',name:'Teyvat journey: Traveler',chat_id:'Silly-Teyvat-saved',chats:['Silly-Teyvat-saved'],members:[],silly_teyvat_journey:{version:1,managed:true}});
  // A journey's own placements are not where people live: with no chat open, everyone is at their default.
  const chatMetaBefore=ctx.chatMetadata;check('browsing leaves the last chat’s place alone',travelState(ctx).location?.id===placeBefore);ctx.chatMetadata={silly_teyvat_cast:{core:null,managed:[],placements:{'Qiqi.png':'road'}}};
  map=mountWorldMap({host,getContext:()=>ctx,startJourney:async(id,avatar)=>{started.push(avatar?`${id}:${avatar}`:id);return startResult;}});map.sync({on:true});map.open();await pause();
  check('with no chat open the map opens on Saved journeys without starting one',host.querySelector('.gi-saved-journeys').open&&host.querySelector('.gi-saved-journeys select').value==='saved'&&!started.length);
  host.querySelector('[data-map="select"][data-location="bubu"]').click();await pause();
  check('with no chat open the map shows everyone where they live, not where a journey moved them',/Qiqi/.test(host.querySelector('.gi-map-sidebar .gi-map-residents').textContent));
  const startButton=host.querySelector('.gi-map-sidebar [data-map="teleport"]');
  check('a waypoint offers Start journey here and nothing that writes to a chat',startButton?.textContent==='Start journey here'&&!host.querySelector('.gi-map-sidebar [data-map="bypass"]')&&!host.querySelector('.gi-map-sidebar [data-map="card-search"]'));
  startButton.click();await pause();const chooser=host.querySelector('#gi-journey-start');
  check('where several characters live, Start journey here asks who to begin with',chooser?.open&&[...chooser.querySelectorAll('[data-journey="character"]')].map(b=>b.dataset.character).sort().join()==='Baizhu.png,Qiqi.png'&&!started.length);
  chooser.querySelector('[data-journey="cancel"]').click();await pause();
  check('cancelling the choice starts nothing and leaves the map open on the waypoint',!chooser.open&&!started.length&&host.querySelector('#gi-world-map').open&&host.querySelector('.gi-map-sidebar [data-map="teleport"]'));
  host.querySelector('.gi-map-sidebar [data-map="teleport"]').click();await pause();chooser.querySelector('[data-character="Qiqi.png"]').click();await pause();
  check('the chosen character begins the journey at that waypoint, and the map reopens on it if none started',started.join()==='bubu:Qiqi.png'&&host.querySelector('#gi-world-map').open&&host.querySelector('.gi-map-sidebar [data-map="teleport"]')?.textContent==='Start journey here'&&!travelState(ctx).location);
  host.querySelector('[data-map="select"][data-location="echoes"]').click();await pause();host.querySelector('.gi-map-sidebar [data-map="teleport"]').click();await pause();
  check('where one character lives, the journey begins with them without asking',started.at(-1)==='echoes:Kachina.png'&&!chooser.open);
  host.querySelector('[data-map="select"][data-location="road"]').click();await pause();
  startResult=true;host.querySelector('.gi-map-sidebar [data-map="teleport"]').click();await pause();
  check('where nobody lives a solo journey begins, and once it starts the map stays closed',started.at(-1)==='road'&&!chooser.open&&!host.querySelector('#gi-world-map').open);
  startResult=false;await map.teleport('road');await pause();
  check('a start from the Backgrounds menu that fails does not open the map',started.length===4&&started.at(-1)==='road'&&!host.querySelector('#gi-world-map').open);
  // With no chat open the character picker changes where a character lives, their default for every journey.
  map.open({locationId:'road'});await pause();host.querySelector('.gi-map-sidebar [data-map="residents"]').click();await pause();
  const picker=host.querySelector('#gi-location-characters');picker.querySelector('[data-character="Kachina.png"]').click();picker.querySelector('[data-picker="confirm"]')?.click();await pause();
  check('moving a character with no chat open changes where they live',road.residents.includes('Kachina.png')&&!old.residents.includes('Kachina.png')&&mediaSettings(ctx).defaultCharacterLocations['Kachina.png']==='road'&&!Object.hasOwn(ctx.chatMetadata.silly_teyvat_cast.placements,'Kachina.png'));
  picker.querySelector('[data-picker="close"]').click();
  road.residents=road.residents.filter(a=>a!=='Kachina.png');old.residents.push('Kachina.png');mediaSettings(ctx).defaultCharacterLocations['Kachina.png']='echoes';ctx.chatMetadata=chatMetaBefore;
  map.dispose();map=null;ctx.characterId=openChar;ctx.groups.length=groupCount;
  map=mountWorldMap({host,getContext:()=>ctx,startJourney:async id=>{started.push(id);return true;}});map.sync({on:true});map.open();await pause();
  check('with a chat open the map keeps Teleport',!host.querySelector('.gi-saved-journeys').open);
  host.querySelector('[data-map="select"][data-location="bubu"]').click();await pause();
  check('and its usual waypoint actions',host.querySelector('.gi-map-sidebar [data-map="teleport"]')?.textContent==='Teleport'&&!!host.querySelector('.gi-map-sidebar [data-map="bypass"]'));map.dispose();map=null;
  ctx.chat=[{name:'Kachina',mes:'"We reached Bubu."'}];Object.assign(travelState(ctx),{regionId:'liyue',location:structuredClone(road),manualAt:null});
  background=mountBackgrounds({host,getContext:()=>ctx,adapter:{}});background.sync({on:true,id:0,generating:false});await pause();
  check('dialogue mentioning a place neither moves the party nor adds a travel record',ctx.chat.length===1&&travelState(ctx).location.id===road.id);
  background.sync({on:true,id:0,generating:false});await pause();check('viewing dialogue never moves the live party',ctx.chat.length===1&&travelState(ctx).location.id===road.id);
 }catch(error){results.push(`ERROR ${error.stack || error.message}`);}finally{cast?.dispose();background?.dispose();map?.dispose();host.remove();}
 return results.join('; ');
}
