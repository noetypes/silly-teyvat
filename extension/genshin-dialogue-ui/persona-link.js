import {mediaSettings} from './media-store.js';
import {activePersonaAvatar} from './persona-wardrobe.js';
import {isEnemy} from './character-properties.js';
import {BUNDLED_PERSONAS} from './bundled-personas.js';
import {cardByAvatar,cardsByName,hasCard,libraryMemo} from './card-index.js';
import {newUuid} from './local-id.js';
// A persona can be a character card taken over by the player. The linked card
// then shares its sprites and outfits with the persona and leaves the world's
// random encounters while that persona is active. The two Traveler personas
// that ship with Silly Teyvat are linked to their cards from the start.
export const personaLinks = ctx => ({...BUNDLED_PERSONAS,...mediaSettings(ctx).personaCharacters});
const takeoverStem=(avatar,length)=>String(avatar || '').replace(/\.[^.]+$/,'').replace(/[^\p{L}\p{N}_-]/gu,'_').slice(0,length) || 'character';
const personaName=name=>String(name ?? '').trim().toLocaleLowerCase();
export function linkedCardAvatar(ctx, personaAvatar = activePersonaAvatar(ctx)) {
    // Asked on every refresh: read the one link rather than copying the whole table.
    const saved = mediaSettings(ctx).personaCharacters, avatar = saved && Object.hasOwn(saved, personaAvatar) ? saved[personaAvatar] : BUNDLED_PERSONAS[personaAvatar];
    if(avatar && hasCard(ctx, avatar))return avatar;
    // Existing native personas can already embody a card without a legacy link.
    // Only an unambiguous exact name match is eligible; never guess from substrings.
    const name=personaName(ctx.powerUserSettings?.personas?.[personaAvatar]),matches=name?cardsByName(ctx,name,personaName):[];
    if(matches.length===1)return matches[0].avatar;
    // A Play as persona is named after its card's file, so it still finds the card after losing its link or name.
    const uniqueName=/^takeover-(.+)-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.png$/i.exec(personaAvatar)?.[1];
    const stem=uniqueName || /^takeover-(.+)\.png$/.exec(personaAvatar)?.[1];
    if(!stem)return '';
    const length=uniqueName?48:80;
    const recover=()=>libraryMemo(ctx,`personaAvatar:${length}`,cards=>{
        const index=new Map();
        for(const {avatar} of cards){
            const key=takeoverStem(avatar,length);
            index.set(key,index.has(key)?null:avatar);
        }
        return index;
    }).get(stem);
    const recovered=recover();
    return (recovered&&!hasCard(ctx,recovered)?recover():recovered) || '';
}
// Keep the readable prefix for recovery, with a unique suffix to avoid overwriting any native avatar.
export const takeoverAvatar=cardAvatar=>`takeover-${takeoverStem(cardAvatar,48)}-${newUuid()}.png`;
export const linkedCard = (ctx, personaAvatar) => { const avatar = linkedCardAvatar(ctx, personaAvatar); return avatar ? cardByAvatar(ctx, avatar) : undefined; };
// Cards currently played by the active persona.
// An enemy card is the exception: playing a Hilichurl does not remove the others from the wilds, so its kin still
// appear in encounters (friendly to the player, see enemy-persona.js).
export function playedAvatars(ctx) {
    const avatar = linkedCardAvatar(ctx);
    if (!avatar) return new Set();
    return isEnemy(ctx, avatar) ? new Set() : new Set([avatar]);
}
export const linkedPersonaAvatars = (ctx, cardAvatar) => Object.entries(personaLinks(ctx)).filter(([, card]) => card === cardAvatar).map(([persona]) => persona);
export function linkPersona(ctx, personaAvatar, cardAvatar) {
    const prefs = mediaSettings(ctx);
    prefs.personaCharacters ??= {};
    prefs.personaCharacters[personaAvatar] = cardAvatar;
    ctx.saveSettingsDebounced?.();
}
