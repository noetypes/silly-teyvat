// Tester packages. The extension export is the installed folder plus the player's settings. Game
// data is what SillyTavern stores outside that folder: cards, sprites, uploads, lorebooks, the theme
// and quick replies. Chats and saved journeys are never packaged.
import {hasGenshinTag} from './character-properties.js';
import {createZipWriter,readZip} from './zip-store.js';
import {newUuid} from './local-id.js';
import {isBundledPersona,LOCAL_PERSONA_SETTINGS,ownPersonaSettings,privatePersonaReference,withBundledPersonas} from './bundled-personas.js';
import {cardFileStem as stem,diskFolder,gameCardMatches,gameCardOwned,gameNameKey} from './game-character-ownership.js';
const KEY='genshin_dialogue_ui';
export const FILE_LIST='package-files.json',CONFIG_FILE='configured-settings.json',GAME_MANIFEST='silly-teyvat-game-data.json';
const FOLDER='genshin-dialogue-ui',FORMAT=1,SET_FOLDERS=['Official Art','Chibi'],THEME='Teyvat Slate',QUICK_REPLIES='Teyvat Choices';
// Connections belong to the player's own API setup, the signature is personal, and the installed
// game data release describes this server only.
const PRIVATE_SETTINGS=['choicesProfile','cgProfile','signature','gameData','nativeLook','activatedLorebooks','graphics','promptOrderPlacement','promptOrderSync','soloHintShown','groupTrimmingHeld',...LOCAL_PERSONA_SETTINGS];
const RETIRED_SETTINGS=['combatDamageMin','combatDamageMax','enemyDamageMin','enemyDamageMax','enemyDice','userMaxHp','hudAllButtons','journeysPurged','autoHideSprites','narrationMode','personaIcon','spriteDimOpacity','healthDrawerOpen'];
const extensionRoot=new URL('./',import.meta.url);
const PORTABLE_ROOT='silly-teyvat:/';
// Packaged assignments refer to this extension, regardless of the Git repository's folder name.
// Accept old exports made before paths were portable as well.
export function relocateSettings(value,root=extensionRoot.pathname,portable=false){
    if(typeof value==='string'){
        const legacy=value.replace(/^\/scripts\/extensions\/third-party\/(?:genshin-dialogue-ui|silly-teyvat-dist)\//,PORTABLE_ROOT);
        const relative=legacy.startsWith(PORTABLE_ROOT)?legacy.slice(PORTABLE_ROOT.length):value.startsWith(root)?value.slice(root.length):null;
        return relative===null?value:(portable?PORTABLE_ROOT:root)+relative;
    }
    if(Array.isArray(value))return value.map(item=>relocateSettings(item,root,portable));
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,relocateSettings(item,root,portable)]));
    return value;
}
const segments=path=>path.split('/').map(encodeURIComponent).join('/');
const decoded=part=>{try{return decodeURIComponent(part);}catch{return part;}};
const IMAGE_FILE=/\.(png|webp|jpe?g|gif|avif)$/i;
function packagedSettings(settings){
    const copy=withBundledPersonas(settings || {});
    for(const key of RETIRED_SETTINGS)delete copy[key];
    for(const key of PRIVATE_SETTINGS)delete copy[key];
    return copy;
}
export function shareableSettings(prefs){
    return relocateSettings(packagedSettings(prefs),extensionRoot.pathname,true);
}
export function referencedPaths(text,prefix){
    const found=String(text).match(new RegExp(`${prefix.replace(/[/]/g,'\\/')}[^"\\\\?#]+`,'g')) || [];
    return [...new Set(found)];
}
// Adds what the file has and this player lacks, however deep, so every character's scenes, sets,
// voices and properties arrive without naming them here. Lists match on an entry's identity.
const identity=item=>item?.id ?? item?.folder ?? item?.path ?? (typeof item==='string'?item:JSON.stringify(item));
const isRecord=value=>value&&typeof value==='object'&&!Array.isArray(value);
const UNSAFE_KEYS=new Set(['__proto__','constructor','prototype']);
export function mergeSettings(target,source,replace=false,depth=0){
    for(const [key,value] of Object.entries(source || {})){
        if(UNSAFE_KEYS.has(key))continue;
        const current=Object.hasOwn(target,key)?target[key]:undefined;
        if(isRecord(value)&&isRecord(current))mergeSettings(current,value,replace,depth+1);
        else if(Array.isArray(value)&&Array.isArray(current)){
            const existing=new Map();
            for(let i=0;i<current.length;i++){const id=identity(current[i]);if(!existing.has(id))existing.set(id,i);}
            for(const item of value){
                const id=identity(item),index=existing.get(id);
                if(index===undefined){existing.set(id,current.length);current.push(structuredClone(item));}
                else if(isRecord(item)&&isRecord(current[index]))mergeSettings(current[index],item,replace,depth+1);
            }
        }
        // General preferences stay the player's own; only values under a setting can be replaced.
        else if(current===undefined||(replace&&depth>0))target[key]=structuredClone(value);
    }
    return target;
}
export const gameCards=(ctx,prefs)=>{
    const strings=new Set();
    walkStrings(prefs,value=>strings.add(value));
    return (ctx.characters || []).filter(card=>hasGenshinTag(ctx,card)||strings.has(card.avatar));
};
function walkStrings(value,visit){
    if(typeof value==='string')visit(value);
    else if(Array.isArray(value))for(const item of value)walkStrings(item,visit);
    else if(value&&typeof value==='object')for(const [key,item] of Object.entries(value)){visit(key);walkStrings(item,visit);}
}
// Sets are found from the whole of the settings, not from a list of keys, so a new kind of
// assignment cannot quietly drop out of the export. Any path under a character's folder counts.
export function spriteFolders(ctx,prefs,cards){
    const overrides=ctx.extensionSettings?.expressionOverrides || [],folders=new Set(),personaFolders=Object.values(prefs.personaSprites || {}).map(sprite=>sprite?.folder).filter(Boolean);
    const roots=new Set([...cards.map(card=>card.name),...cards.map(card=>overrides.find(item=>item.name===stem(card.avatar))?.path?.split('/')[0]),...personaFolders.map(folder=>folder.split('/')[0])].filter(Boolean));
    for(const root of roots){folders.add(root);for(const set of SET_FOLDERS)folders.add(`${root}/${set}`);}
    walkStrings([prefs,overrides.filter(item=>roots.has(item.path?.split('/')[0]))],text=>{
        if(text.length>200)return;
        const [root,set]=text.replace(/^\/characters\//,'').replace(/[?#].*$/,'').split('/').map(decoded);
        if(set&&roots.has(root))folders.add(IMAGE_FILE.test(set)?root:`${root}/${set}`);
    });
    return [...new Set([...folders].map(diskFolder))];
}
// Only Aether and Lumine ship; personas made with Play as belong to the player who made them.
export const gamePersonas=prefs=>[...new Set([...Object.keys(prefs.personaCharacters || {}),...Object.keys(prefs.personaSprites || {})])].filter(isBundledPersona);
// Game data from before this rule may carry other personas: leave them out of an install.
export const shippedEntry=path=>!path.startsWith('avatars/')||isBundledPersona(path.slice(8));
export function isSafeEntry(name){return !/^[/\\]|\\|\0/.test(name)&&!name.split('/').some(part=>part==='..'||part==='.'||!part);}
export function spriteUpload(path){
    const parts=path.split('/'),file=parts.pop(),spriteName=stem(file),label=spriteName.toLowerCase().match(/^(.+?)(?:[-\\.].*?)?$/)?.[1] ?? spriteName.toLowerCase();
    return {folder:parts.join('/'),file,spriteName,label};
}
async function ok(response,what){if(!response.ok)throw new Error(`${what} failed (${response.status}).`);return response;}
function api(ctx,signal){
    return async(url,body)=>(await ok(await fetch(url,{method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify(body ?? {}),signal}),url)).json();
}
// Extensions can start while SillyTavern's browser character list is still empty.
export async function withCharacterLibrary(ctx,{signal,post=api(ctx,signal)}={}){
    if(ctx.characters?.length||!ctx.getRequestHeaders)return ctx;
    return {...ctx,characters:await post('/api/characters/all')};
}
// First run after unzipping an export: the package's settings become this player's settings.
export async function applyPackagedSettings(ctx,{loadRelease=async()=>null,fetcher=fetch,post=api(ctx)}={}){
    if(Object.keys(ctx.extensionSettings[KEY] || {}).length)return false;
    const response=await fetcher(new URL(CONFIG_FILE,extensionRoot));
    if(!response.ok)return false;
    const manifest={settings:relocateSettings(packagedSettings((await response.json()).settings))};
    const release=await loadRelease();
    const avatars=release?Object.keys(release.files).filter(path=>path.startsWith('cards/')).map(path=>path.slice(6)):[];
    if(!avatars.length)walkStrings(manifest.settings,value=>{if(/^[^/\\]+\.png$/i.test(value)&&!isBundledPersona(value))avatars.push(value);});
    const groups=await foreignCards(await withCharacterLibrary(ctx,{post}),avatars,{post});
    leaveCharacters(manifest,groups.map(group=>group.avatar));
    if(Object.keys(ctx.extensionSettings[KEY] || {}).length)return false;
    ctx.extensionSettings[KEY]=manifest.settings;
    ctx.saveSettingsDebounced();
    return true;
}
async function exportFiles(zip,files,report,signal){
    const missing=[];let done=0;
    for(const file of files){
        signal?.throwIfAborted();
        const response=await fetch(file.url,{signal});
        if(response.ok)await zip.add(file.name,await response.blob());
        else missing.push(file.name);
        report(++done,files.length);
    }
    return missing;
}
export async function exportExtension({ctx,sink,report=()=>{},signal}){
    const listing=await fetch(new URL(FILE_LIST,extensionRoot),{signal});
    if(!listing.ok)throw new Error('This install has no file list. Reinstall with tools/sync-live.sh.');
    const names=(await listing.json()).files,zip=createZipWriter(sink);
    const paths=names.filter(name=>name!==CONFIG_FILE&&name!==FILE_LIST);
    const files=paths.map(name=>({name:`${FOLDER}/${name}`,url:new URL(segments(name),extensionRoot)}));
    const missing=await exportFiles(zip,files,report,signal);
    if(missing.length)throw new Error(`${missing.length} extension files could not be read, starting with ${missing[0]}.`);
    await zip.add(`${FOLDER}/${CONFIG_FILE}`,JSON.stringify({settings:shareableSettings(ctx.extensionSettings[KEY])}));
    await zip.add(`${FOLDER}/${FILE_LIST}`,JSON.stringify({files:[...paths,CONFIG_FILE].sort()}));
    await zip.close();
    return {files:files.length+2};
}
async function listSprites(ctx,folders,signal){
    const files=[];
    for(const folder of folders){
        const response=await ok(await fetch(`/api/sprites/get?name=${encodeURIComponent(folder)}`,{headers:ctx.getRequestHeaders(),signal}),`Listing sprites for ${folder}`);
        const stored=diskFolder(folder);
        for(const sprite of await response.json()){
            const file=decodeURIComponent(new URL(sprite.path,location.href).pathname.split('/').at(-1));
            files.push({name:`sprites/${stored}/${file}`,url:`/characters/${segments(stored)}/${encodeURIComponent(file)}`});
        }
    }
    return files;
}
const worldSettings=settings=>JSON.parse(settings || '{}').world_info_settings?.world_info || {};
const named=(list,name)=>(list || []).find(item=>item.name===name) || null;
// Quick Replies is a compatibility update for existing presets. New installs use the built-in Choices.
export async function missingPublishedParts(ctx,parts,{signal}={}){
    const post=api(ctx,signal),books=parts.filter(part=>part.startsWith('lorebooks/'));
    const [worlds,server]=await Promise.all([
        books.length?post('/api/worldinfo/list'):[],
        parts.includes('theme')?post('/api/settings/get'):null,
    ]);
    const installed=new Set(worlds.map(world=>world.file_id));
    const missing=books.filter(part=>!installed.has(part.slice(10)));
    if(server&&!named(server.themes,THEME))missing.push('theme');
    return missing;
}
const GAME_LOREBOOKS=new Set(['Genshin Impact Lorebook','Paimon - Companion Notes']);
export async function exportGameData({ctx,sink,report=()=>{},signal,version=''}){
    const post=api(ctx,signal),settings=shareableSettings(ctx.extensionSettings[KEY]),cards=gameCards(ctx,settings),server=await post('/api/settings/get'),world=worldSettings(server.settings);
    const text=JSON.stringify(settings),personas=gamePersonas(settings),power=ctx.powerUserSettings || {},avatars=new Set(cards.map(card=>card.avatar));
    const lorebookNames=new Set([
        ...(server.world_names || []).filter(name=>GAME_LOREBOOKS.has(name)),
        ...cards.map(card=>card.data?.extensions?.world).filter(name=>typeof name==='string'&&name),
    ]);
    const activeLorebooks=(world.globalSelect || []).filter(name=>lorebookNames.has(name));
    // SillyTavern names a character's extra lorebooks by the card's file name without its extension.
    const loreNames=new Set(cards.map(card=>stem(card.avatar)));
    const characterLore=(world.charLore || []).filter(item=>loreNames.has(item.name))
        .map(item=>({...item,extraBooks:(item.extraBooks || []).filter(name=>lorebookNames.has(name))}))
        .filter(item=>item.extraBooks.length);
    const files=[
        ...cards.map(card=>({name:`cards/${card.avatar}`,url:`/characters/${encodeURIComponent(card.avatar)}`})),
        ...await listSprites(ctx,spriteFolders(ctx,settings,cards),signal),
        ...referencedPaths(text,'/user/files/').map(path=>({name:`files/${decoded(path.split('/').at(-1))}`,url:path})),
        ...referencedPaths(text,'/backgrounds/').map(path=>({name:`backgrounds/${decoded(path.split('/').at(-1))}`,url:path})),
        ...personas.map(avatar=>({name:`avatars/${avatar}`,url:`/User%20Avatars/${encodeURIComponent(avatar)}`})),
    ];
    const zip=createZipWriter(sink),missing=await exportFiles(zip,files,report,signal),lorebooks={};
    for(const name of lorebookNames){signal?.throwIfAborted();lorebooks[name]=await post('/api/worldinfo/get',{name});}
    const usedTags=new Set(cards.flatMap(card=>ctx.tagMap?.[card.avatar] || []));
    await zip.add(GAME_MANIFEST,JSON.stringify({
        format:FORMAT,version,lorebooks,activeLorebooks,characterLore,
        theme:named(server.themes,THEME),quickReplies:named(server.quickReplyPresets,QUICK_REPLIES),
        settings,
        expressions:ctx.extensionSettings.expressions?.custom || [],
        overrides:(ctx.extensionSettings.expressionOverrides || []).filter(item=>avatars.has(`${item.name}.png`)),
        tags:(ctx.tags || []).filter(tag=>usedTags.has(tag.id)),
        tagMap:Object.fromEntries(cards.map(card=>[card.avatar,ctx.tagMap?.[card.avatar]]).filter(([,list])=>list?.length)),
        personas:personas.map(avatar=>({avatar,name:power.personas?.[avatar] || stem(avatar),description:power.persona_descriptions?.[avatar] || null})),
    }));
    await zip.close();
    return {cards:cards.length,files:files.length-missing.length,missing};
}
function formFor(fields,file){
    const form=new FormData();for(const [key,value] of Object.entries(fields))form.append(key,value);
    form.append('avatar',file);return form;
}
function asDataBase64(blob){
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(reader.error);reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(blob);});
}
function uploaders(ctx,signal){
    const send=async(url,form,what)=>ok(await fetch(url,{method:'POST',headers:ctx.getRequestHeaders({omitContentType:true}),body:form,signal}),what);
    return {
        async cards(path,blob){
            const response=await send('/api/characters/import',formFor({file_type:'png',preserved_name:path},new File([blob],path)),`Card ${path}`);
            if((await response.json()).error)throw new Error(`Card ${path} was refused.`);
        },
        async sprites(path,blob){
            const {folder,file,spriteName,label}=spriteUpload(path);
            await send('/api/sprites/upload',formFor({name:folder,label,spriteName},new File([blob],file)),`Sprite ${path}`);
        },
        async files(path,blob){
            await ok(await fetch('/api/files/upload',{method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify({name:path,data:await asDataBase64(blob)}),signal}),`File ${path}`);
        },
        async backgrounds(path,blob){await send('/api/backgrounds/upload',formFor({},new File([blob],path)),`Background ${path}`);},
        async avatars(path,blob){await send('/api/avatars/upload',formFor({overwrite_name:path},new File([blob],path)),`Persona ${path}`);},
    };
}
function characterBackupState(card){
    const state={};
    for(const field of ['chat','create_date'])if(typeof card?.[field]==='string')state[field]=card[field];
    if(typeof card?.fav==='boolean'||card?.fav==='true'||card?.fav==='false'){
        state.fav=card.fav===true||card.fav==='true';state.data={extensions:{fav:state.fav}};
    }
    return state;
}
async function restoreCharacterCard(ctx,send,avatar,blob,state,signal){
    await send.cards(avatar,blob);
    const fields=characterBackupState(state);
    // Native PNG import deliberately drops the active chat and favourite flag from imported cards.
    if(Object.keys(fields).length)await ok(await fetch('/api/characters/merge-attributes',{
        method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify({avatar,...fields}),signal,
    }),`Restoring the state of ${avatar}`);
}
async function updateCharacterCard(ctx,card,blob,signal){
    const avatar=card.avatar;
    const before=await (await ok(await fetch(`/characters/${encodeURIComponent(avatar)}`,{cache:'no-store',signal}),`Reading ${avatar}`)).blob();
    signal?.throwIfAborted();
    // Finish both writes once the import starts. Stopping between them loses the local card fields.
    const send=uploaders(ctx);
    try{await restoreCharacterCard(ctx,send,avatar,blob,card);}
    catch(error){
        try{await restoreCharacterCard(ctx,send,avatar,before,card);}
        catch(cause){
            console.warn('[Silly Teyvat] Character update recovery',avatar,cause);
            const recovery=new Error(`Could not fully restore ${avatar} after its update failed.`,{cause:error});
            recovery.name='CharacterRecoveryError';throw recovery;
        }
        throw error;
    }
}
// Names already on this server, so a repeated or interrupted import only adds what is missing.
// File names are compared without regard to case or accent encoding. Windows and macOS treat "klee.png" and
// "Klee.png" as one file, so a card of the player's own must count as present or the game's card would replace it.
class NameSet extends Set{
    has(name){return super.has(gameNameKey(name));}
    add(name){return super.add(gameNameKey(name));}
    delete(name){return super.delete(gameNameKey(name));}
}
export async function existingFiles(ctx,paths,{signal,post=api(ctx,signal)}={}){
    const kinds=new Set(paths.map(path=>path.split('/')[0])),present=new NameSet();
    if(kinds.has('cards'))for(const card of ctx.characters || [])present.add(`cards/${card.avatar}`);
    if(kinds.has('backgrounds'))for(const image of (await post('/api/backgrounds/all')).images || [])present.add(`backgrounds/${image.filename ?? image}`);
    if(kinds.has('avatars'))for(const avatar of await post('/api/avatars/get'))present.add(`avatars/${avatar}`);
    const uploads=paths.filter(path=>path.startsWith('files/')).map(path=>`/user/files/${path.slice(6)}`);
    if(uploads.length)for(const [url,exists] of Object.entries(await post('/api/files/verify',{urls:uploads})))if(exists)present.add(`files/${url.split('/').at(-1)}`);
    const spritePaths=paths.filter(path=>path.startsWith('sprites/'));
    const folders=new Set(spritePaths.map(path=>spriteUpload(path.slice(8)).folder));
    const sprites=await listSprites(ctx,[...folders],signal);
    for(const {name} of sprites)present.add(name);
    // The upload endpoint replaces the sprite stem even across different image formats.
    const existingStems=new NameSet(sprites.map(({name})=>stem(name)));
    for(const path of spritePaths)if(existingStems.has(stem(path)))present.add(path);
    return present;
}
// The player's own characters among the game's. Every game card carries data.extensions.silly_teyvat.
// A card without it that has a game card's file name, or a game character's name (SillyTavern keeps
// sprites in a folder named after the character), would share that card or sprite folder with the
// game's version. Grouped by game card: [{avatar:'Klee.png',cards:[the player's Klee cards]}].
// Characters SillyTavern loaded "shallow" (without their extensions) are read in full.
export async function foreignCards(ctx,avatars,{signal,post=api(ctx,signal),names=new Map()}={}){
    const byName=new Map(),groups=new Map();
    for(const avatar of avatars){
        const name=names.get(avatar);
        for(const alias of [stem(avatar),...(name?[diskFolder(name.trim())]:[])]){
            const key=gameNameKey(alias);
            if(!byName.has(key))byName.set(key,[]);
            byName.get(key).push(avatar);
        }
    }
    for(const card of ctx.characters || []){
        if(card.isPersona)continue;
        const matches=gameCardMatches(card,byName);
        if(!matches.length)continue;
        try{
            if(await gameCardOwned(card,async()=> (await post('/api/characters/get',{avatar_url:card.avatar})).data))continue;
        }catch(error){
            if(signal?.aborted||error?.name==='AbortError')throw error;
            throw new Error(`Could not check ownership of ${card.name || card.avatar}. Try again after refreshing the character list.`,{cause:error});
        }
        for(const avatar of matches){
            if(!groups.has(avatar))groups.set(avatar,[]);
            groups.get(avatar).push(card);
        }
    }
    return [...groups].map(([avatar,cards])=>({avatar,cards}));
}
async function removeSprite(ctx,path,{missingOkay=false}={}){
    const {folder,spriteName,label}=spriteUpload(path.slice(8));
    const response=await fetch('/api/sprites/delete',{method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify({name:folder,label,spriteName})});
    if(!missingOkay||response.status!==404)await ok(response,`Removing ${path}`);
}
async function removeCard(ctx,path){
    const avatar_url=path.slice(6);
    await ok(await fetch('/api/characters/delete',{method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify({avatar_url,delete_chats:false})}),`Removing ${path}`);
}
async function removeIntroducedCard(ctx,path){
    const response=await fetch(`/characters/${encodeURIComponent(path.slice(6))}`,{cache:'no-store'});
    if(response.status===404)return;
    await ok(response,`Looking for ${path}`);
    await removeCard(ctx,path);
}
// Save a recovery ZIP before touching the library. Keep its blobs until the replacement succeeds
// so errors and cancellations can restore the affected original files without asking for an upload.
export async function setAsideCards(ctx,groups,{sink,folders,replacePaths=[],backupName='the character backup ZIP',signal,report=()=>{}}){
    const replacing=new NameSet(replacePaths),groupCards=groups.flatMap(group=>group.cards);
    const cards=[...new Map([...groupCards,...(ctx.characters || []).filter(card=>replacing.has(`cards/${card.avatar}`))].map(card=>[card.avatar,card])).values()];
    const incoming=new Set(replacePaths);
    // An exact filename is replaced by the native importer. Other conflicting filenames must
    // leave the library too, including case variants on case-sensitive servers.
    const duplicates=cards.map(card=>`cards/${card.avatar}`).filter(path=>!incoming.has(path));
    const prefs={...ctx.extensionSettings?.[KEY]};delete prefs.personaSprites;
    // Each exact path can hold different sprites on a case-sensitive server.
    const sameFolders=[...new Set([...spriteFolders(ctx,prefs,cards),...folders])];
    const zip=createZipWriter(sink),sprites=await listSprites(ctx,sameFolders,signal),total=cards.length+sprites.length,originals=new Map();let done=0;
    const replacedFolders=new Set(folders);
    const save=async(name,url,what)=>{
        signal?.throwIfAborted();
        const response=await fetch(url,{cache:'no-store',signal});
        if(!response.ok)throw new Error(`Could not back up ${what} (${response.status}). Nothing was changed.`);
        const blob=await response.blob();originals.set(name,blob);
        await zip.add(name,blob);report(++done,total);
    };
    for(const card of cards)await save(`cards/${card.avatar}`,`/characters/${encodeURIComponent(card.avatar)}`,`${card.name}'s card`);
    for(const sprite of sprites)await save(sprite.name,sprite.url,sprite.name.slice(8));
    const characterState=Object.fromEntries(cards.map(card=>[card.avatar,characterBackupState(card)]));
    await zip.add(GAME_MANIFEST,JSON.stringify({format:FORMAT,characterBackup:true,characterState}));
    await zip.close();signal?.throwIfAborted();
    let download=await sink.close();
    return {
        cards:cards.length,sprites:sprites.length,
        get needsVerification(){return download instanceof Blob;},
        async verifyDownload(file,signal){
            if(!(download instanceof Blob))return;
            const mismatch=()=>new Error(`Choose the saved ${backupName} to verify the backup before replacing characters.`);
            if(file?.size!==download.size)throw mismatch();
            const block=1<<20;
            for(let offset=0;offset<file.size;offset+=block){
                signal?.throwIfAborted();
                const [actual,expected]=await Promise.all([file,download].map(async blob=>new Uint8Array(await blob.slice(offset,offset+block).arrayBuffer())));
                if(actual.some((byte,index)=>byte!==expected[index]))throw mismatch();
            }
            signal?.throwIfAborted();
            download=null;
        },
        async replace(work,signal){
            if(download instanceof Blob)throw new Error('Verify the saved character backup before replacing characters.');
            const removed=new Set(),uploads=new Set();
            const trackUpload=path=>{
                if(!replacing.has(path))return false;
                uploads.add(path);return true;
            };
            try{
                for(const path of duplicates){
                    signal?.throwIfAborted();removed.add(path);
                    await removeCard(ctx,path);
                }
                for(const {name} of sprites){
                    if(!replacedFolders.has(spriteUpload(name.slice(8)).folder))continue;
                    signal?.throwIfAborted();removed.add(name);
                    // Let the current server write settle before checking cancellation or rolling back.
                    await removeSprite(ctx,name);
                }
                signal?.throwIfAborted();
                return await work(trackUpload);
            }catch(error){
                const send=uploaders(ctx),restore=new Set(removed),cardNames=new Map(cards.map(({avatar})=>[gameNameKey(`cards/${avatar}`),`cards/${avatar}`]));
                const failures=[];
                async function recover(path,write){try{await write();}catch(cause){failures.push(path);console.warn('[Silly Teyvat] Character recovery',path,cause);}}
                // Remove incoming sprites first, since native sprite uploads replace filenames of the same stem.
                for(const path of uploads){
                    if(path.startsWith('sprites/'))await recover(path,()=>removeSprite(ctx,path,{missingOkay:true}));
                    else{
                        const original=originals.has(path)?path:cardNames.get(gameNameKey(path));
                        if(original)restore.add(original);
                        if(original!==path)await recover(path,()=>removeIntroducedCard(ctx,path));
                    }
                }
                for(const path of restore){
                    const slash=path.indexOf('/');
                    const kind=path.slice(0,slash),name=path.slice(slash+1),blob=originals.get(path);
                    if(kind==='cards')await recover(path,()=>restoreCharacterCard(ctx,send,name,blob,characterState[name]));
                    else await recover(path,()=>send.sprites(name,blob));
                }
                if(uploads.size||duplicates.some(path=>removed.has(path)))await recover('character list',()=>ctx.getCharacters?.());
                if(failures.length){
                    const recovery=new Error(`Could not fully restore your characters. In Share, enable Replace what I already have and open ${backupName} with Import game data.`,{cause:error});
                    recovery.name='CharacterRecoveryError';throw recovery;
                }
                throw error;
            }
        },
    };
}
function withoutKeys(value,drop){
    const isAvatar=item=>typeof item==='string'&&drop(item);
    if(Array.isArray(value))return value.filter(item=>!isAvatar(item)).map(item=>withoutKeys(item,drop));
    if(!isRecord(value))return value;
    return Object.fromEntries(Object.entries(value).filter(([key,item])=>!drop(key)&&!isAvatar(item)).map(([key,item])=>[key,withoutKeys(item,drop)]));
}
// Characters the player chose to keep as their own (card file names): none of the game's files, tags,
// expression folders or settings for them are installed. Strips them from the manifest and returns
// a test for the archive's paths.
export function leaveCharacters(manifest,avatars){
    const cards=new NameSet(avatars),roots=[...new Set(avatars.map(avatar=>gameNameKey(`${stem(avatar)}/`)))],avatar=name=>cards.has(name);
    const sprite=name=>roots.some(root=>gameNameKey(decoded(name).replace(/^\/characters\//,'')).startsWith(root));
    if(avatars.length){
        manifest.settings=withoutKeys(manifest.settings,name=>avatar(name)||sprite(name));
        manifest.tagMap=withoutKeys(manifest.tagMap || {},avatar);
        manifest.overrides=(manifest.overrides || []).filter(item=>!avatar(`${item.name}.png`));
        manifest.characterLore=(manifest.characterLore || []).filter(item=>!avatar(`${item.name}.png`)&&!avatar(item.name));
    }
    return path=>(path.startsWith('cards/')&&cards.has(path.slice(6)))||(path.startsWith('sprites/')&&sprite(path.slice(8)));
}
function mergeTags(ctx,manifest){
    const ids=new Map();
    for(const tag of manifest.tags || []){
        const same=(ctx.tags || []).find(item=>item.name?.toLowerCase()===tag.name?.toLowerCase());
        if(same)ids.set(tag.id,same.id);
        else{const added={...tag,id:newUuid()};ctx.tags?.push(added);ids.set(tag.id,added.id);}
    }
    if(!ctx.tagMap)return;
    for(const [avatar,list] of Object.entries(manifest.tagMap || {}))ctx.tagMap[avatar]=[...new Set([...(ctx.tagMap[avatar] || []),...list.map(id=>ids.get(id)).filter(Boolean)])];
}
function mergeNative(ctx,manifest,replace){
    const settings=ctx.extensionSettings,power=ctx.powerUserSettings;
    settings.expressions ??= {};settings.expressions.custom=[...new Set([...(settings.expressions.custom || []),...(manifest.expressions || [])])];
    settings.expressionOverrides ??= [];
    for(const item of manifest.overrides || []){
        const current=settings.expressionOverrides.find(x=>x.name===item.name);
        if(!current)settings.expressionOverrides.push(item);
        else if(replace)current.path=item.path;
    }
    mergeTags(ctx,manifest);
    if(!power)return;
    power.personas ??= {};power.persona_descriptions ??= {};
    for(const persona of (manifest.personas || []).filter(item=>isBundledPersona(item.avatar))){
        power.personas[persona.avatar] ??= persona.name;
        if(persona.description)power.persona_descriptions[persona.avatar] ??= persona.description;
    }
}
// Use the live lists after SillyTavern has refreshed its lorebook picker.
function mergeLorebookSettings(manifest,info,activateDefaults){
    const world=info.world_info,selected=info.selected_world_info;
    // What this switched on is remembered, so that removing the extension can switch it off again.
    const tracked=manifest.ownSettings.activatedLorebooks ??= [];
    if(activateDefaults)for(const name of manifest.activeLorebooks || []){
        if(selected.includes(name))continue;
        selected.push(name);
        if(!tracked.includes(name))tracked.push(name);
    }
    world.globalSelect=selected;
    world.charLore ??= [];
    for(const lore of manifest.characterLore || []){
        const current=world.charLore.find(item=>item.name===lore.name);
        if(current)current.extraBooks=[...new Set([...(current.extraBooks || []),...(lore.extraBooks || [])])];
        else world.charLore.push(structuredClone(lore));
    }
}
// The look the player had before the game's theme was switched on: the theme's name and every value the
// game's theme is about to replace. Kept once, in the player's own settings, and never exported.
function rememberLook(ctx,look){
    const prefs=ctx.extensionSettings[KEY] ??= {},power=ctx.powerUserSettings;
    if(prefs.nativeLook||power.theme===THEME)return;
    prefs.nativeLook={theme:power.theme ?? '',values:Object.fromEntries(Object.keys(look).map(key=>[key,power[key] ?? null])),applied:structuredClone(look)};
}
// Gives SillyTavern back as it was before the game data: the player's own look in place of the game's
// theme, and the game's lorebooks no longer sent with every chat. Run when the extension is deleted,
// which cannot clean up after itself later, and from Settings > Share. Cards, sprites and other files
// are the player's to keep or delete. A player who has since chosen another theme keeps it.
export async function restoreSillyTavern(ctx,{loadWorldInfo=()=>import('/scripts/world-info.js')}={}){
    const power=ctx.powerUserSettings,prefs=ctx.extensionSettings?.[KEY] || {},done={look:false,lorebooks:[]};
    const saved=prefs.nativeLook;
    // Only undo the theme we applied, and keep the preset available in SillyTavern.
    if(saved&&power?.theme===THEME&&Object.entries(saved.applied || {}).every(([key,value])=>JSON.stringify(power[key])===JSON.stringify(value))){
        for(const [key,value] of Object.entries(saved.values || {})){if(value==null)delete power[key];else power[key]=value;}
        power.theme=saved.theme || '';
        done.look=true;
    }
    delete prefs.nativeLook;
    // Older installs may have no ownership record. The player could have enabled those books.
    const names=new Set(prefs.activatedLorebooks || []);
    if(names.size){
        try{
            const info=await loadWorldInfo(),selected=info.selected_world_info || [];
            for(let i=selected.length-1;i>=0;i--)if(names.has(selected[i])){done.lorebooks.push(selected[i]);selected.splice(i,1);}
            if(info.world_info)info.world_info.globalSelect=selected;
            prefs.activatedLorebooks=[];
        }catch(error){console.warn('[Silly Teyvat] Lorebooks',error);}
    }
    return done;
}
// Native saveSettings catches HTTP errors and can defer while settings or generation are busy.
// Its exported settings binding is replaced only after the server acknowledges a save.
export async function saveShareSettings(script){
    script ??= await import('/script.js');
    const before=script.settings;
    await script.saveSettings();
    if(script.settings===before)throw new Error('SillyTavern did not save the settings. Try again when the server and chat are ready.');
}

function preserveFields(target,keys){
    if(!target)return ()=>{};
    const before=new Map(keys.filter(key=>Object.hasOwn(target,key)).map(key=>[key,structuredClone(target[key])]));
    return ()=>{for(const key of keys)if(before.has(key))target[key]=before.get(key);else delete target[key];};
}

function preserveImportSettings(ctx,manifest,info,look){
    const undoExtension=preserveFields(ctx.extensionSettings,[KEY,'expressions','expressionOverrides']);
    const undoPower=preserveFields(ctx.powerUserSettings,['theme','personas','persona_descriptions',...Object.keys(look || {}).filter(key=>key!=='name')]);
    const undoTags=preserveFields(ctx.tagMap,Object.keys(manifest.tagMap || {})),tagCount=ctx.tags?.length;
    const selected=info.selected_world_info,choices=[...selected],previousGlobal=info.world_info.globalSelect,hadGlobal=Object.hasOwn(info.world_info,'globalSelect');
    const undoBooks=preserveFields(info.world_info,['charLore']);
    return ()=>{
        undoExtension();undoPower();undoTags();undoBooks();
        if(tagCount!=null)ctx.tags.splice(tagCount);
        selected.splice(0,selected.length,...choices);
        if(hadGlobal)info.world_info.globalSelect=previousGlobal;else delete info.world_info.globalSelect;
    };
}
const KINDS=['cards','sprites','files','backgrounds','avatars'];
// SillyTavern stores a card's display name in a PNG text chunk. A saved filename may
// have been renamed or numbered, while the card still uses the original sprite folder.
async function archivedCardName(blob){
    const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);
    if(bytes.length<8||view.getUint32(0)!==0x89504e47||view.getUint32(4)!==0x0d0a1a0a)return '';
    const text=new TextDecoder(),metadata={};
    for(let offset=8;offset+12<=bytes.length;){
        const end=offset+8+view.getUint32(offset);
        if(end+4>bytes.length)break;
        const kind=view.getUint32(offset+4);
        if(kind===0x49454e44)break; // IEND
        if(kind===0x74455874){ // tEXt
            const start=offset+8,zero=bytes.indexOf(0,start);
            const key=zero>=start&&zero<end?text.decode(bytes.subarray(start,zero)).toLowerCase():'';
            if((key==='chara'||key==='ccv3')&&!metadata[key])metadata[key]=text.decode(bytes.subarray(zero+1,end));
        }
        offset=end+4;
    }
    const record=metadata.ccv3 || metadata.chara;
    if(!record)return '';
    try{
        const card=JSON.parse(text.decode(Uint8Array.from(atob(record),char=>char.charCodeAt(0))));
        const name=card.data?.name || card.name;
        return typeof name==='string'?name:'';
    }catch{return '';}
}

export async function importGameData({file,...options}){return importArchive({...options,zip:await readZip(file),checkCharacterConflicts:true});}
// zip is readZip's result or anything shaped like it. Paths in overwrite (and lorebooks/<name>,
// theme and quick-replies) replace the player's copies even when replace is off: a published update
// uses it for what changed since the release this player has. Characters in leave (card file names)
// are the player's own and are not touched.
export async function importArchive({ctx,zip,replace=false,overwrite=new Set(),leave=[],useSettings=false,report=()=>{},signal,trackUpload,checkCharacterConflicts=false,activateDefaults=true,finishSettings}){
    const manifestEntry=[...zip.entries.values()].find(entry=>entry.name.split('/').at(-1)===GAME_MANIFEST);
    if(!manifestEntry)throw new Error('This file is not a Silly Teyvat game data export.');
    const root=manifestEntry.name.slice(0,-GAME_MANIFEST.length),manifest=JSON.parse(await (await zip.read(manifestEntry)).text());
    if(manifest.format!==FORMAT)throw new Error('This game data was made by a different version of Silly Teyvat.');
    const backup=manifest.characterBackup===true;
    const rawSettings=manifest.settings || {},privatePersona=privatePersonaReference(rawSettings);
    manifest.settings=relocateSettings(packagedSettings(rawSettings));
    const privateMedia=new Set();
    for(const [kind,prefix] of [['files','/user/files/'],['backgrounds','/backgrounds/']]){
        const shared=new Set(referencedPaths(JSON.stringify(manifest.settings),prefix));
        for(const url of referencedPaths(JSON.stringify(rawSettings),prefix))if(!shared.has(url))privateMedia.add(`${kind}/${decoded(url.split('/').at(-1))}`);
    }
    const post=api(ctx,signal),send=uploaders(ctx,signal),protectedSend=trackUpload?uploaders(ctx):null;
    const kinds=backup?['cards','sprites']:KINDS;
    const entries=[...zip.entries.values()].filter(entry=>entry!==manifestEntry&&entry.name.startsWith(root))
        .map(entry=>({entry,path:entry.name.slice(root.length)}))
        .filter(({path})=>isSafeEntry(path)&&kinds.includes(path.split('/')[0])&&shippedEntry(path)
            &&!privateMedia.has(path)&&!(path.startsWith('sprites/')&&privatePersona(path.slice(8))));
    let conflicts=[];
    const names=new Map();
    if(checkCharacterConflicts&&!backup&&!replace&&ctx.characters?.length){
        const avatars=new Set();
        for(const {entry,path} of entries){
            signal?.throwIfAborted();
            if(path.startsWith('cards/')){
                const avatar=path.slice(6);
                avatars.add(avatar);
                const name=await archivedCardName(await zip.read(entry));
                if(name)names.set(avatar,name);
            }else if(path.startsWith('sprites/'))avatars.add(`${path.split('/')[1]}.png`);
        }
        conflicts=await foreignCards(ctx,[...avatars],{post,signal,names});
    }
    const blocked=conflicts.flatMap(({avatar})=>{
        const name=names.get(avatar);
        return name?[avatar,`${diskFolder(name.trim())}.png`]:[avatar];
    });
    const kept=leaveCharacters(manifest,[...leave,...blocked]);
    const usable=entries.filter(({path})=>!kept(path));
    const present=replace?new Set():await existingFiles(ctx,usable.map(item=>item.path),{signal,post});
    const existingCards=new Map(),cardAliases=new Map();
    for(const card of ctx.characters || []){
        existingCards.set(card.avatar,card);
        const alias=gameNameKey(card.avatar);
        cardAliases.set(alias,cardAliases.has(alias)?null:card);
    }
    for(const {entry,path} of usable)if(overwrite.has(path)||overwrite.has(entry.name))present.delete(path);
    const failed=[],failures=new Map();let added=0,skipped=0,done=0;
    for(const {entry,path} of usable){
        signal?.throwIfAborted();
        const slash=path.indexOf('/'),kind=path.slice(0,slash),name=path.slice(slash+1);
        if(present.has(path))skipped++;
        else try{
            const blob=await zip.read(entry);
            signal?.throwIfAborted();
            const protectedUpload=trackUpload?.(path);
            const uploader=protectedUpload?protectedSend:send;
            if(backup&&kind==='cards')await restoreCharacterCard(ctx,uploader,name,blob,manifest.characterState?.[name],signal);
            else if(kind==='cards'&&!protectedUpload){
                const card=existingCards.get(name) ?? cardAliases.get(gameNameKey(name));
                if(card===null)throw new Error(`More than one existing character matches ${name}.`);
                if(card)await updateCharacterCard(ctx,card,blob,signal);
                else await uploader.cards(name,blob);
            }
            else await uploader[kind](name,blob);
            added++;
        }
        catch(error){
            if(signal?.aborted||error.name==='CharacterRecoveryError')throw error;
            failed.push(path);
            if(!failures.has(error))failures.set(error,[]);
            failures.get(error).push(path);
        }
        report(++done,usable.length,{added,skipped,failed:failed.length});
    }
    for(const [error,paths] of failures)console.warn('[Silly Teyvat] Import',paths.join(', '),error);
    signal?.throwIfAborted();
    if(backup){await ctx.getCharacters?.();return {added,skipped,failed,restored:true};}
    if((trackUpload||finishSettings)&&failed.length)return {added,skipped,failed};
    const worlds=new Set((await post('/api/worldinfo/list')).map(world=>world.file_id));
    for(const [name,data] of Object.entries(manifest.lorebooks || {}))if(replace||!worlds.has(name)||overwrite.has(`lorebooks/${name}`))await post('/api/worldinfo/edit',{name,data});
    // During a replacement the active character may have been set aside. Native
    // getCharacters would then reload the page before these settings can be saved.
    // The successful replacement already offers a reload after the save.
    if(!trackUpload)await ctx.getCharacters?.();
    const [info,script]=await Promise.all([import('/scripts/world-info.js'),import('/script.js')]);
    await info.updateWorldInfoList();
    const server=await post('/api/settings/get');
    const saved=async(url,body)=>ok(await fetch(url,{method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify(body)}),url);
    const preset=manifest.theme,newPreset=preset&&!named(server.themes,preset.name);
    // Only activate a preset when it first arrives, so later imports respect the player's choice.
    const theme=activateDefaults&&newPreset&&ctx.powerUserSettings?preset:null;
    signal?.throwIfAborted();
    const undo=preserveImportSettings(ctx,manifest,info,theme);
    let presetCreated=false;
    try{
        // Built-in Choices replaces the scripts in an old Quick Replies preset.
        if(manifest.quickReplies&&named(server.quickReplyPresets,manifest.quickReplies.name)&&(replace||overwrite.has('quick-replies'))){
            await saved('/api/quick-replies/save',manifest.quickReplies);
        }
        if(preset&&(newPreset||replace||overwrite.has('theme'))){
            await saved('/api/themes/save',preset);
            presetCreated=newPreset;
        }
        signal?.throwIfAborted();
        if(theme){
            const {name,...look}=theme;rememberLook(ctx,look);Object.assign(ctx.powerUserSettings,look,{theme:name});
        }
        mergeNative(ctx,manifest,replace);
        const prefs=ctx.extensionSettings[KEY] ??= {};
        if(useSettings&&!conflicts.length){
            const own=ownPersonaSettings(prefs),next={...manifest.settings,...Object.fromEntries(PRIVATE_SETTINGS.filter(key=>key in prefs).map(key=>[key,prefs[key]]))};
            for(const [key,map] of Object.entries(own))next[key]={...next[key],...map};
            ctx.extensionSettings[KEY]=next;
        }
        else{
            // A merge keeps the existing assignments of same-named cards when importing preferences.
            mergeSettings(prefs,manifest.settings,replace||useSettings,useSettings?1:0);
        }
        mergeLorebookSettings({...manifest,ownSettings:ctx.extensionSettings[KEY]},info,activateDefaults);
        finishSettings?.(ctx.extensionSettings[KEY]);
        await saveShareSettings(script);
    }catch(error){
        undo();
        // Let a retry activate the preset even if the first attempt already wrote its file.
        if(presetCreated)try{
            const current=named((await api(ctx)('/api/settings/get')).themes,preset.name);
            if(JSON.stringify(current)===JSON.stringify(preset))await saved('/api/themes/delete',{name:preset.name});
        }catch(cause){console.warn('[Silly Teyvat] Theme recovery',cause);}
        throw error;
    }
    return {added,skipped,failed,...(conflicts.length?{keptCharacters:[...new Set(conflicts.flatMap(group=>group.cards.map(card=>card.name || card.avatar)))]}:{})};
}
