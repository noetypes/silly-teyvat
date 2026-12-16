// Equipment and elemental gift preferences extend each character's written tastes. These are
// gameplay preferences, not additional canon claims. Explicit likes/dislikes always win.
import {tastesOf} from './character-tastes.js';
import {ITEMS} from './battle-items.js';
import {characterProperties,ELEMENTS} from './character-properties.js';
import {defaultKit,hasBundledKit,kitOverrideFor,WEAPONS} from './combat-kits.js';
import {mediaSettings} from './media-store.js';
import {baseName} from './card-name.js';
import {bundledCharacterName} from './game-character-ownership.js';
import {TRUST_MAX} from './relationship-trust.js';
import {cardByName} from './card-index.js';

// Opposites for gift gameplay; other off-element dice and summons remain neutral.
const OPPOSING={Pyro:['Hydro','Cryo'],Hydro:['Pyro'],Cryo:['Pyro'],Electro:['Cryo'],Dendro:['Pyro'],Anemo:['Geo'],Geo:['Anemo']};
const RESONANCE={
    'fervent-flames':'Pyro','soothing-water':'Hydro','impetuous-winds':'Anemo',
    'high-voltage':'Electro','verdant-gift':'Dendro','shattering-ice':'Cryo','enduring-rock':'Geo',
};
function giftElement(id,item){
    if(RESONANCE[id])return RESONANCE[id];
    if(item.kind==='dice')return item.element;
    if(item.kind==='artifact')return item.equip?.find(stat=>ELEMENTS.includes(stat.element))?.element;
    if(item.kind==='summon')return item.effects?.find(effect=>ELEMENTS.includes(effect.element))?.element;
}
// How far a gift moves trust. Written tastes give each liked or disliked card its own change, from +0.3
// up to +1 for the character's favourite (see character-tastes.js). Likes worked out from element and
// weapon give +0.3 for a 3★ card, +0.4 for 4★ and +0.6 for 5★. The Gifts menu in
// Character Customization can set any card's change for one character, from -TRUST_MAX to +TRUST_MAX.
// A card nobody feels strongly about. Anything set above it counts as liked, anything below zero as disliked.
export const GIFT_CHANGE={neutral:.1};
const INFERRED={liked:{1:.3,2:.4,3:.6},disliked:-.3};
const tenth=n=>Math.round(n*10)/10;
export const cleanGiftChange=value=>{const n=Number(value);return value===null||value===''||!Number.isFinite(n)?null:Math.max(-TRUST_MAX,Math.min(TRUST_MAX,tenth(n)));};
const verdictOfChange=change=>change>GIFT_CHANGE.neutral?'liked':change<0?'disliked':'neutral';
const resolve=(ctx,card)=>typeof card==='string'?cardByName(ctx,card) || {name:card}:card;
// Only cards that exist and only numbers survive, so an imported settings file cannot add anything else.
export function giftTrustOverrides(ctx,card){
    const saved=ctx&&card?.avatar?mediaSettings(ctx).giftTrust?.[card.avatar]:null,out={};
    for(const [id,value] of Object.entries(saved && typeof saved==='object'?saved:{})){const change=cleanGiftChange(value);if(ITEMS[id]&&change!==null)out[id]=change;}
    return out;
}
// Precomputed base tastes for one character, for bulk lookups (such as the Gifts drawer).
export function giftBaseTastes(ctx,card){
    const tastes=baseTastes(ctx,resolve(ctx,card));
    const likes=new Set(tastes?.likes),dislikes=new Set(tastes?.dislikes),written=tastes?.change;
    const verdict=id=>likes.has(id)?'liked':dislikes.has(id)?'disliked':'neutral';
    const change=id=>{
        const w=written?.[id];
        if(Number.isFinite(w))return w;
        const v=verdict(id);
        return v==='liked'?INFERRED.liked[ITEMS[id]?.rarity] ?? INFERRED.liked[1]:v==='disliked'?INFERRED.disliked:GIFT_CHANGE.neutral;
    };
    return {verdict,change};
}
// Tastes as written and worked out from element and weapon, before any change set in the Gifts menu.
export function defaultGiftVerdict(ctx,card,id){
    return giftBaseTastes(ctx,card).verdict(id);
}
// The change a card gives before anything set in the Gifts menu.
export function defaultGiftChange(ctx,card,id){
    return giftBaseTastes(ctx,card).change(id);
}
export function giftChange(ctx,card,id){
    card=resolve(ctx,card);
    return giftTrustOverrides(ctx,card)[id] ?? defaultGiftChange(ctx,card,id);
}
export function setGiftTrust(ctx,card,id,value){
    if(!card?.avatar||!ITEMS[id])throw new Error('That card cannot be given as a gift.');
    const prefs=mediaSettings(ctx),change=cleanGiftChange(value);
    if(value!==null&&change===null)throw new Error(`Choose a change from -${TRUST_MAX} to +${TRUST_MAX}.`);
    // Choosing the default again removes the entry, so later changes to the default still reach it.
    if(change===null||change===defaultGiftChange(ctx,card,id)){
        const list=prefs.giftTrust?.[card.avatar];if(list){delete list[id];if(!Object.keys(list).length)delete prefs.giftTrust[card.avatar];}
    }else ((prefs.giftTrust ??= {})[card.avatar] ??= {})[id]=change;
    ctx.saveSettingsDebounced?.();
}
export function resetGiftTrust(ctx,card){
    delete mediaSettings(ctx).giftTrust?.[card?.avatar];ctx.saveSettingsDebounced?.();
}
// What the model and the gift reply are told: a card set to raise trust more than a neutral gift is
// liked, one set to lower it is disliked, anything between is neither.
export function giftTastes(ctx,card){
    card=resolve(ctx,card);
    const tastes=baseTastes(ctx,card),overrides=Object.entries(giftTrustOverrides(ctx,card));
    if(!overrides.length)return tastes;
    const likes=new Set(tastes?.likes),dislikes=new Set(tastes?.dislikes);
    for(const [id,change] of overrides){likes.delete(id);dislikes.delete(id);const verdict=verdictOfChange(change);if(verdict==='liked')likes.add(id);else if(verdict==='disliked')dislikes.add(id);}
    return likes.size||dislikes.size||tastes?{...tastes,likes:[...likes],dislikes:[...dislikes],note:tastes?.note || ''}:null;
}
function baseTastes(ctx,card){
    if(!card)return null;
    // Catalog lookups by name are also used without a card in the library.
    const known=card.avatar?bundledCharacterName(ctx,card):baseName(card);
    const base=tastesOf(known),likes=new Set(base?.likes),dislikes=new Set(base?.dislikes);
    const element=ctx?characterProperties(ctx,card).element:'None';
    const saved=ctx&&card.avatar?kitOverrideFor(ctx,card.avatar,known,element):null;
    // Unknown characters do not inherit the generic fallback's sword preference.
    const weapon=WEAPONS.includes(saved?.weapon)?saved.weapon:hasBundledKit(known)?defaultKit(known,{element}).weapon:null;
    for(const [id,item] of Object.entries(ITEMS)){
        if(likes.has(id)||dislikes.has(id))continue;
        if(item.kind==='weapon'&&weapon){
            (item.weapon===weapon?likes:dislikes).add(id);
            continue;
        }
        const affinity=giftElement(id,item);
        if(!ELEMENTS.includes(element)||!ELEMENTS.includes(affinity))continue;
        if(affinity===element)likes.add(id);
        else if(item.kind==='artifact'||OPPOSING[element]?.includes(affinity))dislikes.add(id);
    }
    const notes=[base?.note];
    if(weapon)notes.push(weapon==='none'?'Has no usable weapon type; weapon gifts are unwelcome.':`Likes usable ${weapon} weapons and dislikes weapons of other types.`);
    if(ELEMENTS.includes(element))notes.push(`Likes ${element} artifacts, dice, resonances and summons; dislikes artifacts for other elements and ${OPPOSING[element].join('/')} elemental gifts.`);
    return base||likes.size||dislikes.size?{...base,likes:[...likes],dislikes:[...dislikes],change:{...base?.change},note:notes.filter(Boolean).join(' ')}:null;
}
