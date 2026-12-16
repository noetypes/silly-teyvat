// Settings > Share: one long job at a time, with progress and a way to stop it.
import {exportExtension,exportGameData,foreignCards,importArchive,importGameData,restoreSillyTavern,saveShareSettings,setAsideCards,withCharacterLibrary} from './share-package.js';
import {openDownload} from './zip-store.js';
import {gameNameKey} from './game-character-ownership.js';
import {adjustPlan,characterFolders,checkLocal,compareVersions,formatBytes,loadRelease,missingCards,releaseArchive,repairPublishedSettings,updatePlan} from './game-data-update.js';
const stamp=()=>new Date().toISOString().slice(0,10),KEY='genshin_dialogue_ui',files=n=>`${n} ${n===1?'file':'files'}`;
// Names in a sentence: "Klee, Venti and 3 more".
function listed(names,shown=5){
    const head=names.slice(0,shown),rest=names.length-head.length;
    if(rest)return `${head.join(', ')} and ${rest} more`;
    return head.length>1?`${head.slice(0,-1).join(', ')} and ${head.at(-1)}`:head.join('');
}
const partNames=parts=>listed(parts.map(part=>part==='theme'?'the Teyvat Slate theme':part.slice(10)));
const affirmative=(ctx,result)=>result===true||result===(ctx.POPUP_RESULT?.AFFIRMATIVE ?? 1);
const negative=(ctx,result)=>result===false||result===(ctx.POPUP_RESULT?.NEGATIVE ?? 0);
export function mountShare({getContext,announce,signal:mountSignal}){
    const $=selector=>document.querySelector(selector);
    let job=null;
    mountSignal?.addEventListener('abort',()=>job?.abort(),{once:true});
    // The game data popup mirrors the Share page, which may be closed while a download runs.
    function paint(message,value=null,max=1){
        if(mountSignal?.aborted)return;
        document.querySelectorAll('#gi-share-status, #gi-game-data-status').forEach(status=>{status.textContent=message;});
        document.querySelectorAll('#gi-share-progress, #gi-game-data-progress').forEach(bar=>{bar.hidden=value===null;bar.max=max;bar.value=value ?? 0;});
    }
    function setBusy(busy){
        document.querySelectorAll('#gi-settings [data-gi-share]').forEach(button=>{button.disabled=busy;});
        const cancel=$('[data-gi-action="share-cancel"]');if(cancel)cancel.hidden=!busy;
    }
    async function run(label,task){
        if(job||mountSignal?.aborted)return;
        const controller=new AbortController(),{signal}=controller;
        job=controller;setBusy(true);if(label)paint(`${label}...`);
        const report=(done,total)=>paint(`${label}: ${done} of ${total}`,done,total);
        try{await task({report,signal});}
        catch(error){
            if(error?.name!=='CharacterRecoveryError'&&(error?.name==='AbortError'||signal.aborted))paint('Stopped.');
            else if(mountSignal?.aborted)console.error('[Silly Teyvat] Share',error);
            else{console.error('[Silly Teyvat] Share',error);paint(error.message);globalThis.toastr?.error?.(error.message,'Silly Teyvat');}
        }finally{job=null;if(!mountSignal?.aborted)setBusy(false);}
    }
    async function openSink(name,signal,onCancel){
        signal.throwIfAborted();
        let sink;
        try{sink=await openDownload(name);}
        catch(error){if(error?.name==='AbortError'&&!signal.aborted){onCancel?.();return null;}throw error;}
        if(signal.aborted){await sink.abort().catch(()=>{});signal.throwIfAborted();}
        return sink;
    }
    async function showPopup(ctx,body,type,options,signal){
        signal.throwIfAborted();
        if(typeof ctx.Popup?.prototype?.completeCancelled==='function'){
            const popup=new ctx.Popup(body,type,'',options);
            const close=()=>{void popup.completeCancelled();};
            signal.addEventListener('abort',close,{once:true});
            try{const result=await popup.show();signal.throwIfAborted();return result;}
            finally{signal.removeEventListener('abort',close);}
        }
        const result=await ctx.callGenericPopup(body,type,'',options);
        signal.throwIfAborted();
        return result;
    }
    function ask(text,okButton,cancelButton,signal){
        const ctx=getContext(),body=document.createElement('p');body.textContent=text;
        return showPopup(ctx,body,ctx.POPUP_TYPE.CONFIRM,{okButton,cancelButton},signal);
    }
    // The popup counts files as they go and tallies what was added and what this player already had.
    function counts({added=0,have=0,failed=0}={}){
        const tally=document.querySelector('#gi-game-data-tally');if(!tally||mountSignal?.aborted)return;
        tally.replaceChildren(...[['Added',added,'added'],['Already have it',have,'have'],['Failed',failed,'failed']].filter(([,n,kind])=>n||kind!=='failed').map(([label,n,kind])=>{
            const item=document.createElement('li');item.dataset.kind=kind;const value=document.createElement('strong');value.textContent=String(n);item.append(value,` ${label}`);return item;
        }));
    }
    function step(text){const line=document.querySelector('#gi-game-data-count');if(line&&!mountSignal?.aborted)line.textContent=text;}
    // Stop in the popup stops the job; the popup closes itself when the job ends.
    function progressPopup(title){
        const ctx=getContext(),body=document.createElement('div');body.className='gi-game-data-popup';
        body.innerHTML='<h3></h3><p id="gi-game-data-status" role="status"></p><progress id="gi-game-data-progress" class="gi-share-progress"></progress><p id="gi-game-data-count" aria-live="off"></p><ul id="gi-game-data-tally" aria-label="Files"></ul>';
        body.querySelector('h3').textContent=title;
        const popup=new ctx.Popup(body,ctx.POPUP_TYPE.TEXT,'',{okButton:false,cancelButton:'Stop'});
        const controller=job;
        let open=true,closing=false;
        popup.show().then(()=>{open=false;if(!closing)controller.abort();},()=>{open=false;if(!closing)controller.abort();});
        return async()=>{closing=true;if(open)await popup.completeAffirmative();};
    }
    // The installed release, and the characters this player keeps as their own instead of the game's.
    const kept=()=>getContext().extensionSettings[KEY]?.gameData?.kept || [];
    function record(prefs,version,keep=kept()){
        if(compareVersions(prefs.gameData?.version,version)>0)return;
        repairPublishedSettings(prefs,version);
        const repaired=prefs.gameData?.fischlGiftRepaired||compareVersions(version,'1.87.1')>=0;
        prefs.gameData={version,...(keep.length?{kept:keep}:{}),...(repaired?{fischlGiftRepaired:true}:{})};
    }
    async function saveRelease(ctx,version){
        const prefs=ctx.extensionSettings[KEY];
        const hadGameData=Object.hasOwn(prefs,'gameData'),beforeGameData=hadGameData?structuredClone(prefs.gameData):undefined;
        const hadGiftTrust=Object.hasOwn(prefs,'giftTrust'),beforeGiftTrust=hadGiftTrust?structuredClone(prefs.giftTrust):undefined;
        const before=JSON.stringify([beforeGameData,beforeGiftTrust]);
        record(prefs,version);
        if(JSON.stringify([prefs.gameData,prefs.giftTrust])===before)return;
        try{await saveShareSettings();}
        catch(error){
            if(hadGameData)prefs.gameData=beforeGameData;else delete prefs.gameData;
            if(hadGiftTrust)prefs.giftTrust=beforeGiftTrust;else delete prefs.giftTrust;
            throw error;
        }
    }
    // Nothing to download: the release is recorded, and the player sees that they already have it.
    async function alreadyHave(release,plan,{startup,signal}){
        const ctx=getContext();await saveRelease(ctx,release.version);
        const text=`Game data ${release.version}: already have it. Every file is on this server (${files(plan.files)}).`;
        paint(text);
        if(startup){globalThis.toastr?.success?.(text,'Game data');return;}
        const body=document.createElement('div');body.className='gi-game-data-popup gi-game-data-have';
        body.innerHTML='<h3><span aria-hidden="true">✓</span> Already have it</h3><p></p>';body.querySelector('p').textContent=`Every file in game data ${release.version} is already on this server (${files(plan.files)}).`;
        await showPopup(ctx,body,ctx.POPUP_TYPE.TEXT,{okButton:'OK'},signal);
    }
    async function installGameData(release,plan,signal){
        signal.throwIfAborted();
        const title=plan.kind==='install'?'Downloading game data':plan.kind==='repair'?'Restoring game data':`Updating game data to ${release.version}`;
        const close=progressPopup(title);
        const have=plan.have.length,total=plan.need.length+have;
        counts({have});step(`${have} of ${files(total)} already here`);
        try{
            paint('Downloading game data...');
            const ctx=getContext(),leave=kept(),overwrite=new Set([...(plan.kind==='update'?[...plan.paths,...plan.parts]:[]),...(plan.overwrite || [])]);
            // The import also finds files that are already here when it reads a whole download.
            const installing=(done,_total,tally={})=>{
                const kept=have+(tally.skipped || 0),added=tally.added || 0;
                paint('Installing game data',kept+added+(tally.failed || 0),total);
                step(`${kept+added+(tally.failed || 0)} of ${files(total)}`);counts({added,have:kept,failed:tally.failed});
            };
            const install=async trackUpload=>{
                const library=plan.need.some(path=>path.startsWith('cards/'))?await withCharacterLibrary(ctx,{signal}):ctx;
                const settings={ctx:library,overwrite,leave,report:installing,signal,trackUpload,activateDefaults:plan.kind!=='repair',
                    finishSettings:prefs=>record(prefs,release.version,leave)};
                const report=(done,size)=>{paint('Downloading game data',done,size);step(`${formatBytes(done)} of ${formatBytes(size)}`);};
                const zip=await releaseArchive(release,plan,{signal,report},error=>console.info('[Silly Teyvat]',error.message,'Downloading whole parts instead.'));
                const imported=await importArchive({...settings,zip});
                if(imported.failed.length){
                    console.warn('[Silly Teyvat] Game data failures',imported.failed);
                    throw new Error(`${imported.failed.length} game data files could not be installed. Choose Check for game data in Share to try again.`);
                }
                return imported;
            };
            const result=plan.backup?await plan.backup.replace(install,signal):await install();
            signal.throwIfAborted();
            const restored=plan.missingParts.length?` Restored ${partNames(plan.missingParts)}.`:'';
            paint(`Game data ${release.version} is installed: ${files(result.added)} added, ${have+result.skipped} already here.${restored} Reload the page to finish.`);
        }finally{await close();}
        const answer=await ask(`Game data ${release.version} is installed. Reload SillyTavern now to finish?`,'Reload','Later',signal);
        if(affirmative(getContext(),answer))location.reload();
    }
    // The player's own cards with a game character's file name or name. Installing beside them would mix
    // the game's sprites into their sprite folders, so they choose: back theirs up and use the game's,
    // or keep theirs and leave those game characters out. Returns the plan to install, or null to stop.
    async function settleSameNames(release,plan,groups,signal){
        const ctx=getContext(),names=[...new Set(groups.flatMap(group=>group.cards.map(card=>card.name || card.avatar)))];
        const body=document.createElement('div');body.className='gi-game-data-popup gi-game-data-names';
        body.innerHTML='<h3>Characters with the same names</h3><p></p><p><strong>Back up and use the game’s:</strong> <span></span></p><p><strong>Keep mine:</strong> <span></span></p>';
        const [intro,useGame,keepMine]=body.querySelectorAll('p');
        intro.textContent=`You already have ${names.length===1?'a character':`${names.length} characters`} of your own with the same ${names.length===1?'name':'names'} as Silly Teyvat’s: ${listed(names)}. Installing beside ${names.length===1?'it':'them'} would mix the game’s sprites and settings into ${names.length===1?'your character':'your characters'}.`;
        useGame.querySelector('span').textContent='your conflicting cards and their sprites are saved to a ZIP on this computer. The cards are set aside when the game’s versions are installed. Your chats are kept.';
        keepMine.querySelector('span').textContent='your characters stay exactly as they are, and the game leaves its versions of them out.';
        const replace=await showPopup(ctx,body,ctx.POPUP_TYPE.CONFIRM,{okButton:'Back up and use the game’s',cancelButton:'Keep mine'},signal);
        const avatars=groups.map(group=>group.avatar);
        if(negative(ctx,replace)){
            const prefs=ctx.extensionSettings[KEY];prefs.gameData={...prefs.gameData,kept:[...new Set([...kept(),...avatars])]};ctx.saveSettingsDebounced();
            return adjustPlan(release,plan,avatars,'keep');
        }
        if(!affirmative(ctx,replace)){paint('Nothing was changed.');return null;}
        const backupName=`silly-teyvat-backup-${stamp()}.zip`,label='Backing up your characters';
        const replacement=adjustPlan(release,plan,avatars,'replace');
        const sink=await openSink(backupName,signal,()=>paint('Nothing was changed.'));
        if(!sink)return null;
        let saved;const close=progressPopup(label);
        const report=(done,total)=>paint(`${label}: ${done} of ${total}`,done,total);
        try{saved=await setAsideCards(ctx,groups,{sink,folders:avatars.flatMap(avatar=>characterFolders(release,avatar)),replacePaths:replacement.overwrite,backupName,signal,report});}
        catch(error){await sink.abort().catch(()=>{});throw error;}
        finally{await close();}
        signal.throwIfAborted();
        if(saved.needsVerification){
            const label=document.createElement('label'),input=document.createElement('input');
            input.type='file';input.accept='.zip,application/zip';
            label.append(`Select the downloaded ${backupName} to verify your backup before replacing characters. `,input);
            const verified=await showPopup(ctx,label,ctx.POPUP_TYPE.CONFIRM,{okButton:'Verify backup',cancelButton:'Cancel'},signal);
            if(!affirmative(ctx,verified)){paint('Nothing was changed.');return null;}
            await saved.verifyDownload(input.files?.[0],signal);
        }
        paint(`Saved ${saved.cards} ${saved.cards===1?'card':'cards'} and ${saved.sprites} ${saved.sprites===1?'sprite':'sprites'} to your backup ZIP.`);
        return {...replacement,backup:saved};
    }
    // At startup, a release this player turned down is not offered again; Check for game data always asks.
    // Check for game data also finds game files deleted since they were installed, and so does startup
    // when most of the game's characters are gone from the character list.
    async function checkGameData({startup=false}={}){
        const initial=getContext();
        if(job||mountSignal?.aborted||!initial.callGenericPopup||!initial.Popup)return;
        await run('',async({signal})=>{
            const release=await loadRelease((url,init)=>fetch(url,{...init,signal}));
            signal.throwIfAborted();
            const ctx=getContext(),prefs=ctx.extensionSettings[KEY] ??= {},installed=prefs.gameData?.version;
            if(!release){if(!startup)paint('This copy of Silly Teyvat has no published game data.');return;}
            if(compareVersions(installed,'1.87.1')>=0&&repairPublishedSettings(prefs,release.version))ctx.saveSettingsDebounced();
            if(startup&&prefs.gameData?.declined===release.version)return;
            const avatars=Object.keys(release.files).filter(name=>name.startsWith('cards/')).map(name=>name.slice(6));
            const library=avatars.length&&compareVersions(installed,release.version)<=0?await withCharacterLibrary(ctx,{signal}):ctx;
            let plan=updatePlan(release,installed,{complete:!startup||Boolean(installed)&&missingCards(library,release,kept())>.5});
            if(plan.kind==='none'){if(!startup)paint(`Game data ${installed} is up to date.`);return;}
            // Files are checked against the release with SubtleCrypto, which a page served over plain http (a phone on the home network) does not have.
            if(!globalThis.crypto?.subtle){if(!startup)paint('Game data can only be downloaded and checked on a secure page. Open SillyTavern at https:// or localhost, or import an exported game data ZIP.');return;}
            paint('Checking your game data...');
            plan=adjustPlan(release,await checkLocal(library,release,plan,{signal,report:(done,total)=>paint('Checking your game data',done,total)}),kept(),'keep');
            const leave=new Set(kept().map(gameNameKey));
            const conflicts=await foreignCards(library,avatars,{signal});
            const groups=conflicts.filter(group=>!leave.has(gameNameKey(group.avatar)));
            signal.throwIfAborted();
            if(!plan.paths.length&&!groups.length){await alreadyHave(release,plan,{startup,signal});return;}
            if(!plan.need.length&&!groups.length&&plan.kind==='install'&&plan.files){
                // Everything is here already; only the settings and lorebooks in the export's manifest are read.
                await installGameData(release,plan,signal);return;
            }
            const have=plan.have.length?` You already have ${plan.have.length} of the ${files(plan.files)}, so ${plan.have.length===1?'it is':'they are'} skipped.`:'';
            const same=groups.length?` ${groups.length===1?'One of your own characters has':`${groups.length} of your own characters have`} the same name as one of the game’s; you choose what happens to ${groups.length===1?'it':'them'} next.`:'';
            const missing=plan.missingParts.length?` Missing from the server: ${partNames(plan.missingParts)}.`:'';
            const text=plan.kind==='install'
                ?`Silly Teyvat's game data has the characters, sprites, scenes, music and lorebooks. Download it now? It is ${formatBytes(plan.bytes)}.${have}${same}`
                :plan.kind==='repair'
                    ?(plan.need.length?`${plan.need.length} of the ${files(plan.files)} in Silly Teyvat's game data ${release.version} ${plan.need.length===1?'is':'are'} missing from this server. Download ${plan.need.length===1?'it':'them'} again? It is ${formatBytes(plan.bytes)}.${missing}${same}`:`Silly Teyvat game data ${release.version}.${missing}${same}`)
                    :`Silly Teyvat game data ${release.version} is available. Download the update now? It is ${formatBytes(plan.bytes)}.${have} Updated characters, sprites and lorebooks replace your copies; everything else is kept.${missing}${same}`;
            const answer=await ask(text,plan.paths.length?(plan.kind==='repair'&&!plan.need.length?'Restore':'Download'):'Continue','Not now',signal);
            if(affirmative(getContext(),answer)){
                if(groups.length){
                    plan=await settleSameNames(release,plan,groups,signal);
                    if(!plan)return;
                    if(!plan.paths.length){await saveRelease(getContext(),release.version);paint(`Game data ${release.version} is installed. Your own characters are kept.`);return;}
                }
                await installGameData(release,plan,signal);return;
            }
            if(negative(getContext(),answer)){
                prefs.gameData={...prefs.gameData,declined:release.version};ctx.saveSettingsDebounced();
                paint('You can download the game data later with Check for game data.');
                if(startup)globalThis.toastr?.info?.('You can download it later from Silly Teyvat settings, under Share.','Game data');
                return;
            }
            paint('Nothing was changed.');
        });
    }
    async function version(signal){try{return (await (await fetch(new URL('manifest.json',import.meta.url),{signal})).json()).version || '';}catch(error){if(error?.name==='AbortError'||signal?.aborted)throw error;return '';}}
    async function runDownload(fileName,label,write){
        await run('',async({signal})=>{
            const name=typeof fileName==='function'?await fileName(signal):fileName;
            const sink=await openSink(name,signal);
            if(!sink)return;
            paint(`${label}...`);
            const report=(done,total)=>paint(`${label}: ${done} of ${total}`,done,total);
            try{await write(sink,{report,signal});signal.throwIfAborted();await sink.close();}
            catch(error){await sink.abort().catch(()=>{});throw error;}
        });
    }
    return {
        async exportExtension(){
            await runDownload(async signal=>`silly-teyvat-${await version(signal)}.zip`,'Exporting extension',async(sink,options)=>{
                const result=await exportExtension({ctx:getContext(),sink,...options});
                paint(`Exported ${result.files} files.`);
            });
        },
        async exportGameData(){
            let number='';
            await runDownload(async signal=>{number=await version(signal);return `silly-teyvat-game-data-${stamp()}.zip`;},'Exporting game data',async(sink,options)=>{
                const result=await exportGameData({ctx:getContext(),sink,version:number,...options});
                const skipped=result.missing.length?` ${result.missing.length} referenced files were not found and were left out.`:'';
                paint(`Exported ${result.cards} characters and ${result.files} files.${skipped}`);
                if(result.missing.length)console.warn('[Silly Teyvat] Missing from export',result.missing);
            });
        },
        chooseImport(){if(!job&&!mountSignal?.aborted)$('#gi-share-file')?.click();},
        // The same undo that deleting the extension runs, for a player who wants their own look back and to keep playing.
        async restoreSillyTavern(){
            await run('Restoring SillyTavern',async({signal})=>{
                const ctx=getContext(),prefs=ctx.extensionSettings?.[KEY] || {},power=ctx.powerUserSettings;
                const savedLook=Object.hasOwn(prefs,'nativeLook')?structuredClone(prefs.nativeLook):undefined;
                const hadLook=Object.hasOwn(prefs,'nativeLook');
                const savedBooks=Object.hasOwn(prefs,'activatedLorebooks')?structuredClone(prefs.activatedLorebooks):undefined;
                const hadBooks=Object.hasOwn(prefs,'activatedLorebooks');
                const lookKeys=['theme',...Object.keys(savedLook?.values || {})];
                const savedPower=power?new Map(lookKeys.filter(key=>Object.hasOwn(power,key)).map(key=>[key,structuredClone(power[key])])):null;
                let info=null,savedSelected=null,savedGlobal=null,hadGlobal=false;
                if(prefs.activatedLorebooks?.length){
                    try{
                        info=await import('/scripts/world-info.js');
                        savedSelected=[...(info.selected_world_info || [])];
                        hadGlobal=Boolean(info.world_info&&Object.hasOwn(info.world_info,'globalSelect'));
                        savedGlobal=hadGlobal?structuredClone(info.world_info.globalSelect):undefined;
                    }catch{}
                }
                const rollback=()=>{
                    if(power&&savedPower)for(const key of lookKeys)if(savedPower.has(key))power[key]=savedPower.get(key);else delete power[key];
                    if(hadLook)prefs.nativeLook=savedLook;else delete prefs.nativeLook;
                    if(hadBooks)prefs.activatedLorebooks=savedBooks;else delete prefs.activatedLorebooks;
                    if(info&&savedSelected){
                        info.selected_world_info?.splice(0,info.selected_world_info.length,...savedSelected);
                        if(info.world_info){if(hadGlobal)info.world_info.globalSelect=savedGlobal;else delete info.world_info.globalSelect;}
                    }
                };
                const done=await restoreSillyTavern(ctx,info?{loadWorldInfo:async()=>info}:{});
                try{
                    signal.throwIfAborted();
                    if(!done.look&&!done.lorebooks.length){paint('Nothing to restore: the Teyvat Slate theme is not in use and the game\u2019s lorebooks are not switched on for every chat.');return;}
                    await saveShareSettings();
                }catch(error){rollback();throw error;}
                const parts=[done.look&&'your previous theme is back',done.lorebooks.length&&`${done.lorebooks.join(' and ')} ${done.lorebooks.length===1?'is':'are'} no longer sent with every chat`].filter(Boolean);
                paint(`Done: ${parts.join(', and ')}. Reload the page to finish.`);announce('SillyTavern restored. Reload the page to finish.');
            });
        },
        checkGameData,
        cancel(){job?.abort();},
        bind(){
            $('#gi-share-file')?.addEventListener('change',event=>{
                const input=event.target,file=input.files?.[0];input.value='';
                if(!file)return;
                void run('Importing game data',async options=>{
                    const result=await importGameData({ctx:getContext(),file,replace:Boolean($('#gi-share-replace')?.checked),useSettings:Boolean($('#gi-share-settings')?.checked),...options});
                    const failed=result.failed.length?` ${result.failed.length} could not be imported; run it again to retry.`:'';
                    const kept=result.keptCharacters?.length?` Kept your versions of ${listed(result.keptCharacters)}.`:'';
                    paint(`${result.restored?`Restored ${files(result.added)} from your character backup and kept ${result.skipped} existing files.`:`Added ${result.added} files and kept ${result.skipped} you already had.`}${failed}${kept} Reload the page to finish.`);
                    announce(result.restored?'Character backup imported. Reload the page to finish.':'Game data imported. Reload the page to finish.');
                    if(result.failed.length)console.warn('[Silly Teyvat] Import failures',result.failed);
                });
            },{signal:mountSignal});
        },
    };
}
