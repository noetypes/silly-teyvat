// A sprite is its folder and its name. The file's extension is not part of that: a sprite saved as joy.png
// and the same sprite re-encoded as joy.webp are one sprite, so anything remembered about it (voice lines,
// size, a place in a saved scene) survives the file being converted.
//
// SillyTavern already works this way: uploading joy.webp replaces joy.png, and an expression label is the name
// without its extension. These helpers give the extension's own records the same rule.
const IMAGE_EXTENSION=/\.(png|webp|jpe?g|gif|avif)$/i;

export const spriteStem=filename=>String(filename ?? '').replace(IMAGE_EXTENSION,'');
const lastSegment=path=>{
    const raw=String(path).split('?')[0].split('#')[0].split('/').at(-1) || '';
    try{return decodeURIComponent(raw);}catch{return raw;}
};
const pathCache=new Map();
function urlPathname(src){
    if(typeof src!=='string'||!src)return '';
    let pathname=pathCache.get(src);
    if(pathname===undefined){
        try{pathname=new URL(src,location.href).pathname;}catch{pathname='';}
        if(pathCache.size>=4000)pathCache.clear();
        pathCache.set(src,pathname);
    }
    return pathname;
}

// Key for per-sprite settings (voice lines, size): "Folder/name", whatever the file's extension.
export function spriteAudioKey(folder,src){
    return `${folder}/${spriteStem(lastSegment(urlPathname(src)))}`;
}

// The voice lines a sprite plays, by its key ("Klee/Blossoming Starlight/joy"). A sprite with none of its own
// borrows the same expression's lines from the character's other sprite sets, its main set first, so a new
// outfit speaks like the old one. A player who turned that off for the sprite (spriteAudioMuted) hears nothing.
// Returns {files, from}: from is the key the lines were borrowed from, or '' for the sprite's own.
// ignoreMuted finds the lines a muted sprite would borrow, for the wardrobe to offer them again.
export function spriteVoiceLines(prefs,key,{ignoreMuted=false}={}){
    const table=prefs?.spriteAudioFiles || {},own=table[key];
    if(own?.length||!ignoreMuted&&prefs?.spriteAudioMuted?.[key])return {files:own || [],from:''};
    const parts=key.split('/'),character=parts[0],stem=parts.at(-1);
    if(parts.length<2)return {files:[],from:''};
    const sets=Object.keys(table).filter(other=>other!==key&&other.split('/')[0]===character&&table[other]?.length)
        .sort((a,b)=>a.split('/').length-b.split('/').length||a.localeCompare(b));
    // An exact expression first, then the plain one for a numbered variant (love-1 borrows love).
    for(const want of [stem,stem.replace(/-\d+$/,'')]){
        const from=sets.find(other=>other.split('/').at(-1)===want);
        if(from)return {files:table[from],from};
    }
    return {files:[],from:''};
}

// "/characters/Aether/Traveler%20Persona/neutral.png?t=1" -> {folder:'Aether/Traveler Persona', stem:'neutral'}, or null
// when the address is not a sprite in SillyTavern's characters folder.
export function spriteLocation(src){
    const raw=urlPathname(src);
    if(!raw)return null;
    let pathname;
    try{pathname=decodeURIComponent(raw);}catch{return null;}
    const match=/^\/characters\/(.+)\/([^/]+)$/.exec(pathname);
    return match&&IMAGE_EXTENSION.test(match[2])?{folder:match[1],stem:spriteStem(match[2])}:null;
}

// Rewrites settings keyed by "Folder/name.ext" to "Folder/name". If two keys end up the same (a sprite
// recorded under both extensions) their lists are joined without repeating an entry. Returns true when it changed anything.
export function normalizeSpriteKeys(prefs){
    let changed=false;
    for(const field of ['spriteAudioFiles','spriteScales','spriteTrust']){
        const table=prefs?.[field];
        if(!table||typeof table!=='object')continue;
        for(const key of Object.keys(table)){
            const stem=spriteStem(key);
            if(stem===key)continue;
            const value=table[key];delete table[key];changed=true;
            const existing=table[stem];
            if(existing===undefined)table[stem]=value;
            else if(Array.isArray(existing)&&Array.isArray(value)){
                const seen=new Set(existing.map(item=>item?.id ?? JSON.stringify(item)));
                for(const item of value)if(!seen.has(item?.id ?? JSON.stringify(item)))existing.push(item);
            }
            // A size set under both: the one already under the plain name wins.
        }
    }
    return changed;
}

// Points a saved scene's sprites at the files that exist now. Scenes saved before a sprite was converted
// still name joy.png; the folder lists joy.webp. `inventoryFor(folder)` returns the folder's listing if it is
// already loaded, or undefined (the caller loads it and draws again). Entries whose listing is unknown and whose
// extension may have changed are left out for now; entries that already match a listed file, or that are not
// sprites of the characters folder, pass unchanged.
export function healSceneSources(scene,inventoryFor){
    const pending=new Set(),healed=[];
    for(const sprite of scene){
        const where=spriteLocation(sprite?.src);
        if(!where){healed.push(sprite);continue;}
        const listing=inventoryFor(where.folder);
        if(!listing){pending.add(where.folder);continue;}
        const path=urlPathname(sprite.src);
        if(listing.some(file=>urlPathname(file.path)===path)){healed.push(sprite);continue;}
        const match=listing.find(file=>spriteLocation(file.path)?.stem===where.stem);
        // No file by that name any more: keep the old address, which is what happened before.
        healed.push(match?{...sprite,src:match.path}:sprite);
    }
    return {scene:healed,pending:[...pending]};
}
