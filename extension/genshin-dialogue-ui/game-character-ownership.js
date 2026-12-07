const KEY='genshin_dialogue_ui';
export const gameNameKey=name=>String(name).normalize('NFC').toLowerCase();
export const cardFileStem=name=>String(name).replace(/\.[^.]+$/,'');
// SillyTavern uses the sanitized name for sprite directories.
export const diskFolder=folder=>folder.split('/').map(part=>part.replace(/[?<>\\:*|"\x00-\x1f]/g,'')).join('/');
const cardKeys=card=>[gameNameKey(cardFileStem(card.avatar)),gameNameKey(diskFolder(String(card.name ?? '').trim()))];

export function gameCardMatches(card,byStem){
    return [...new Set(cardKeys(card).flatMap(key=>byStem.get(key) || []))];
}

// The character list may omit extensions. Cache the server's metadata on the card object so
// replacing or reloading a card does not transfer ownership to the new object.
const ownership=new WeakMap(),pending=new WeakMap();
export const gameCardMetadata=card=>card?.shallow&&ownership.has(card)?ownership.get(card):card?.data?.extensions?.silly_teyvat;
// Bundled cards declare a gameplay role. The Profile editor also writes to this block
// for player cards when it saves an original name or greeting scenes.
const hasGameRole=data=>data?.role==='character'||data?.role==='enemy';
export async function gameCardOwned(card,read){
    if((!card.shallow&&card.data)||ownership.has(card))return hasGameRole(gameCardMetadata(card));
    if(!pending.has(card)){
        const task=Promise.resolve().then(read).then(data=>{
            if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('The server did not return the card data.');
            const metadata=data.extensions?.silly_teyvat || null;
            ownership.set(card,metadata);
            return hasGameRole(metadata);
        }).finally(()=>pending.delete(card));
        pending.set(card,task);
    }
    return pending.get(card);
}

export async function verifyGameCards(ctx,names){
    if(!ctx.getRequestHeaders)return;
    const allowed=new Set(names.map(name=>gameNameKey(diskFolder(name))));
    const cards=(ctx.characters || []).filter(card=>card.shallow&&!ownership.has(card)&&cardKeys(card).some(key=>allowed.has(key)));
    let next=0,errors=0;
    await Promise.all(Array.from({length:Math.min(8,cards.length)},async()=>{
        for(let card;(card=cards[next++]);){
            try{
                await gameCardOwned(card,async()=>{
                    const response=await fetch('/api/characters/get',{method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify({avatar_url:card.avatar})});
                    if(!response.ok)throw new Error(`Character lookup failed (${response.status}).`);
                    return (await response.json()).data;
                });
            }catch{errors++;}
        }
    }));
    if(errors)console.warn(`[Silly Teyvat] Could not verify ${errors} character cards. Their game defaults will wait for a retry.`);
}

export function mayAssignGameContent(ctx,card){
    if(!card)return false;
    const metadata=gameCardMetadata(card);
    if(metadata||ownership.has(card))return hasGameRole(metadata);
    // The disposable preview's fixture cards omit native card data.
    if(!ctx||ctx.getRequestHeaders||card.shallow||card.data?.extensions)return false;
    const kept=ctx.extensionSettings?.[KEY]?.gameData?.kept;
    return !kept?.some(avatar=>cardKeys(card).includes(gameNameKey(cardFileStem(avatar))));
}

export const bundledCharacterName=(ctx,card)=>mayAssignGameContent(ctx,card)
    ?String(gameCardMetadata(card)?.baseName || card.name || ''):'';

