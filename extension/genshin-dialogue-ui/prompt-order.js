// Silly Teyvat prompts in SillyTavern's prompt order (AI Config → Prompts).
// With Chat Completion, each prompt meant for the roleplay model is a prompt-manager entry, so
// users can drag it, toggle it and edit it there; the extension writes the text instead of
// injecting hidden extension prompts. Writing style, Characterization and Game systems are
// two-way: an edit in AI Config becomes the Silly Teyvat setting and the other way round.
// World scale, Combat state, Trust and Twin roles are rewritten every turn; only their place and toggle are the user's.
// Text Completion has no prompt order, so it keeps the extension-prompt injections.
import {FEATURE_KEYS} from './feature-switches.js';

export const ORDERED = [
    {key:'silly_teyvat_rp_character',name:'Silly Teyvat: Characterization',editable:'character',after:'main'},
    {key:'silly_teyvat_rp_systems',name:'Silly Teyvat: Game systems',editable:'systems',after:'silly_teyvat_rp_character'},
    {key:'silly_teyvat_trust',name:'Silly Teyvat: Trust (updates each turn)',after:'silly_teyvat_rp_systems'},
    {key:'silly_teyvat_twins',name:'Silly Teyvat: Twin roles (updates each turn)',after:'silly_teyvat_trust'},
    {key:'silly_teyvat_enemy_persona',name:'Silly Teyvat: Enemy persona (updates each turn)',after:'silly_teyvat_twins'},
    {key:'silly_teyvat_rp_style',name:'Silly Teyvat: Writing style',editable:'style',after:'chatHistory'},
    {key:'silly_teyvat_world_scale',name:'Silly Teyvat: World scale (updates each turn)',after:'silly_teyvat_rp_style'},
    {key:'silly_teyvat_combat',name:'Silly Teyvat: Combat state (updates each turn)',after:'silly_teyvat_world_scale'},
];
const GLOBAL_ORDER_ID = 100001;
const written = new WeakMap();
const ownKeys=new Set(ORDERED.map(item=>item.key));
const editableKeys=new Set(ORDERED.filter(item=>item.editable).map(item=>item.key));
const isOurs=entry=>ownKeys.has(entry?.identifier);
const prefsOf=ctx=>ctx.extensionSettings?.genshin_dialogue_ui;
const sessionPlacement=new WeakMap();
let quietOnly=false;

// Lightweight FNV-1a fingerprint so a bundled default update across page reloads is not mistaken for an AI Config edit.
function fingerprint(text){
    let hash=0x811c9dc5;
    for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,0x01000193);}
    return `${text.length}:${(hash>>>0).toString(36)}`;
}

export function noteGeneration(type,params={}){
    quietOnly=type==='quiet'&&!params?.quietToLoud;
}
export const generationPrompt=text=>quietOnly?'':text;

// The manager still owns placement and enable switches. Filter by identifier before
// it builds messages, when Teyvat entries are distinct from the player's native text.
export function installPromptFilter(manager,getContext){
    const shouldTrigger=manager?.shouldTrigger;
    if(typeof shouldTrigger!=='function')return;
    const hadOwnTrigger=Object.hasOwn(manager,'shouldTrigger');
    let active=true;
    function filter(prompt,type){
        if(active&&isOurs(prompt)){
            if(type==='quiet'&&quietOnly)return false;
            if(editableKeys.has(prompt.identifier)&&prefsOf(getContext())?.roleplayPromptsEnabled===false)return false;
        }
        return shouldTrigger.call(this,prompt,type);
    }
    manager.shouldTrigger=filter;
    return ()=>{
        active=false;
        if(manager.shouldTrigger!==filter)return;
        if(hadOwnTrigger)manager.shouldTrigger=shouldTrigger;
        else delete manager.shouldTrigger;
    };
}

const settingsOf = ctx => ctx?.chatCompletionSettings;
const hasPromptOrder=settings=>Array.isArray(settings?.prompts)&&Array.isArray(settings?.prompt_order);
const presetKey=settings=>`preset:${settings.preset_settings_openai || ''}`;

function restorePlacement(ctx,settings){
    const prefs=prefsOf(ctx),key=presetKey(settings),saved=prefs?.promptOrderPlacement?.[key] || sessionPlacement.get(settings);
    if(!Array.isArray(saved?.prompts)||!Array.isArray(saved?.orders))return false;
    for(const prompt of saved.prompts){
        if(!isOurs(prompt)||promptOf(settings,prompt.identifier))continue;
        settings.prompts.push(prompt);
        written.set(prompt,prompt.content);
    }
    for(const {id,entries} of saved.orders){
        let list=settings.prompt_order.find(item=>item.character_id===id);
        if(!list){list={character_id:id,order:[]};settings.prompt_order.push(list);}
        for(const {entry,index,next} of [...entries].reverse()){
            if(!isOurs(entry)||list.order.some(item=>item.identifier===entry.identifier))continue;
            const anchor=list.order.findIndex(item=>item.identifier===next);
            list.order.splice(anchor<0?index:anchor,0,entry);
        }
    }
    if(prefs?.promptOrderPlacement){
        delete prefs.promptOrderPlacement[key];
        if(!Object.keys(prefs.promptOrderPlacement).length)delete prefs.promptOrderPlacement;
    }
    sessionPlacement.delete(settings);
    return true;
}

function orderList(settings) {
    let list = settings.prompt_order.find(entry => String(entry.character_id) === String(GLOBAL_ORDER_ID));
    if (!list) { list = {character_id: GLOBAL_ORDER_ID, order: []}; settings.prompt_order.push(list); }
    return list.order;
}
// Adds missing entries once, next to their anchor; never moves or re-enables what the user arranged.
function ensureEntries(settings) {
    let changed = false;
    const order = orderList(settings);
    for (const item of ORDERED) {
        if (!settings.prompts.some(p => p.identifier === item.key)) {
            settings.prompts.push({identifier:item.key,name:item.name,role:'system',content:'',system_prompt:false,marker:false,injection_position:0,injection_depth:4,forbid_overrides:false});
            changed = true;
        }
        if (!order.some(entry => entry.identifier === item.key)) {
            const anchor = order.findIndex(entry => entry.identifier === item.after);
            order.splice(anchor < 0 ? order.length : anchor + 1, 0, {identifier:item.key,enabled:true});
            changed = true;
        }
    }
    return changed;
}
const promptOf = (settings, key) => settings.prompts.find(p => p.identifier === key);

/**
 * Brings the prompt order up to date. `values` maps keys to the text Silly Teyvat wants there;
 * `editable` reads and writes the editable prompts ({read(id), write(id, text)}).
 * Returns true when the prompt order is in use (callers then blank their extension prompts).
 */
export function syncPromptOrder(ctx, values = {}, editable = null, {preferLocal = false} = {}) {
    const prefs=prefsOf(ctx);
    if(prefs&&(prefs.master===false||FEATURE_KEYS.every(key=>prefs[key]===false))){
        clearPromptOrder(ctx);
        return true;
    }
    const settings = settingsOf(ctx);
    if(ctx?.mainApi!=='openai'||!hasPromptOrder(settings))return false;
    const restored=restorePlacement(ctx,settings);
    let changed = ensureEntries(settings)||restored;
    const synced = prefs?.promptOrderSync && typeof prefs.promptOrderSync === 'object' ? prefs.promptOrderSync : null;
    const record = (prompt, key, text) => {
        written.set(prompt, text);
        if (prefs) {
            const store = prefs.promptOrderSync ??= {};
            const mark = fingerprint(text);
            if (store[key] !== mark) { store[key] = mark; changed = true; }
        }
    };
    for (const item of ORDERED) {
        const prompt = promptOf(settings, item.key);
        if (!prompt) continue;
        if (item.editable && editable) {
            const mine = editable.read(item.editable), theirs = typeof prompt.content === 'string' ? prompt.content : '';
            const last = written.get(prompt);
            const saved = synced?.[item.key];
            // Edited in AI Config since we last wrote it (or a preset brought its own text): adopt it.
            // Skip adoption when the edit originated in Silly Teyvat's Settings panel (preferLocal),
            // or when theirs still matches the fingerprint of what Silly Teyvat last wrote (bundled default updated).
            const unchangedSinceWrite = last !== undefined ? theirs === last : (saved !== undefined && fingerprint(theirs) === saved);
            if (!preferLocal && theirs !== mine && !unchangedSinceWrite && (last !== undefined || theirs !== '')) {
                editable.write(item.editable, theirs);
                record(prompt, item.key, theirs);
                continue;
            }
            if (theirs !== mine) { prompt.content = mine; changed = true; }
            record(prompt, item.key, mine);
        } else if (item.key in values && prompt.content !== values[item.key]) {
            prompt.content = values[item.key]; changed = true;
        }
    }
    if (changed) ctx.saveSettingsDebounced?.();
    return true;
}

// Keep the player's placement and enable switches in extension settings while the native entries are absent.
export function clearPromptOrder(ctx) {
    for(const key of ownKeys)if(ctx.extensionPrompts)delete ctx.extensionPrompts[key];
    const settings=settingsOf(ctx);
    if(!hasPromptOrder(settings))return;
    const prompts=settings.prompts.filter(isOurs).map(prompt=>({...prompt,content:ORDERED.some(item=>item.key===prompt.identifier&&item.editable)?prompt.content:''}));
    const orders=settings.prompt_order.map(({character_id:id,order})=>({id,entries:order.flatMap((entry,index)=>isOurs(entry)?[{entry:{...entry},index,next:order[index+1]?.identifier}]:[])})).filter(item=>item.entries.length);
    if(!prompts.length&&!orders.length)return;
    const saved={prompts,orders},prefs=prefsOf(ctx);
    if(prefs)(prefs.promptOrderPlacement ??= {})[presetKey(settings)]=saved;
    else sessionPlacement.set(settings,saved);
    settings.prompts.splice(0,settings.prompts.length,...settings.prompts.filter(entry=>!isOurs(entry)));
    for(const {order} of settings.prompt_order)order.splice(0,order.length,...order.filter(entry=>!isOurs(entry)));
    ctx.saveSettingsDebounced?.();
}
