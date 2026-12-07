// The only personas Silly Teyvat ships: the two Travelers, linked to their cards from the start.
// Every other persona is the player's own, made when they choose "Play as {{char}}" in Character
// Customization, so game data exports, imports and first-run settings leave those out.
export const BUNDLED_PERSONAS=Object.freeze({'teyvat-persona-aether.png':'Aether.png','teyvat-persona-lumine.png':'Lumine.png'});
export const isBundledPersona=avatar=>Object.hasOwn(BUNDLED_PERSONAS,avatar);
const PERSONA_SETTINGS=['personaCharacters','personaSprites','personaPortraitVersions'];
export const LOCAL_PERSONA_SETTINGS=['personaSprite','personaSpriteFolder','personaSpriteExpression','personaWardrobeMigrated','unifiedPersonasVersion'];

export function privatePersonaReference(settings){
    const shared=Object.keys(BUNDLED_PERSONAS).map(avatar=>settings?.personaSprites?.[avatar]?.folder).filter(Boolean);
    const characterFolders=Object.entries(settings?.outfits || {}).filter(([key])=>!key.startsWith('persona:'))
        .flatMap(([avatar,sets])=>[avatar.replace(/\.[^.]+$/,''),...(Array.isArray(sets)?sets.map(set=>set?.folder).filter(Boolean):[])]);
    const standalone=Object.entries(settings?.personaSprites || {}).filter(([avatar])=>!isBundledPersona(avatar)&&!settings.personaCharacters?.[avatar])
        .map(([,sprite])=>sprite?.folder).filter(Boolean);
    const inside=(path,folders)=>folders.some(folder=>path===folder||path.startsWith(folder+'/'));
    return value=>{
        if(typeof value!=='string')return false;
        if(value.startsWith('persona:'))return !isBundledPersona(value.slice(8));
        let path=value.replace(/^\/characters\//,'').replace(/[?#].*$/,'');
        try{path=decodeURIComponent(path);}catch{}
        if(inside(path,shared))return false;
        return path.startsWith('Personas/')||inside(path,standalone)&&!inside(path,characterFolders);
    };
}

// Copy both the persona maps and settings addressed by persona identity or sprite folder.
export function withBundledPersonas(settings){
    const drop=privatePersonaReference(settings);
    function clean(value){
        if(Array.isArray(value))return value.filter(item=>!drop(item)).map(clean);
        if(!value||typeof value!=='object')return value;
        return Object.fromEntries(Object.entries(value).filter(([key,item])=>!drop(key)&&!drop(item)).map(([key,item])=>[key,clean(item)]));
    }
    const copy=clean(settings || {});
    for(const key of LOCAL_PERSONA_SETTINGS)delete copy[key];
    for(const key of PERSONA_SETTINGS){
        const map=copy[key];
        if(map&&typeof map==='object')copy[key]=Object.fromEntries(Object.entries(map).filter(([avatar])=>isBundledPersona(avatar)));
    }
    return copy;
}
// The player's own persona entries, which a settings replacement must keep.
export function ownPersonaSettings(settings){
    const own={},drop=privatePersonaReference(settings);
    for(const [key,map] of Object.entries(settings || {})){
        if(!map||typeof map!=='object'||Array.isArray(map))continue;
        const isOwn=PERSONA_SETTINGS.includes(key)?avatar=>!isBundledPersona(avatar):drop;
        const entries=Object.entries(map).filter(([entry])=>isOwn(entry));
        if(entries.length)own[key]=Object.fromEntries(entries);
    }
    return own;
}
