import {mediaSettings,localMediaPath} from './media-store.js';
import {pageSignature} from './page-sprites.js';

export function backgroundRegions(ctx){return mediaSettings(ctx).backgroundRegions ??= [];}
export function travelState(ctx){ctx.chatMetadata ??= {};return ctx.chatMetadata.silly_teyvat_world ??= {regionId:'',epoch:'',location:null};}
export function saveTravel(ctx){if(ctx.saveMetadataDebounced)ctx.saveMetadataDebounced();else void ctx.saveChat?.();}
export function mountBackgrounds({host,getContext,onChange=()=>{}}){
    const layer=document.createElement('div');layer.id='gi-background-stage';layer.hidden=true;layer.setAttribute('aria-hidden','true');host.append(layer);
    let chatKey='',active=false,current=null,paintKey='',lastHidden=true,lastBg='',lastLabel='';
    const identity=ctx=>`${ctx.groupId || ctx.characterId}:${ctx.getCurrentChatId?.() || ctx.chatId || ''}`;
    const cached=(message)=>message?.extra?.silly_teyvat?.backgrounds?.[String(message.swipe_id ?? 0)];
    const freshFor=(record,state)=>!record?.location?.id||record.location.id!==state.location?.id||(record.location.path===state.location.path&&record.location.label===state.location.label);
    function paint(location,regionId=getContext().chatMetadata?.silly_teyvat_world?.regionId){
        const path=localMediaPath(location?.path),hidden=!active||!path,bg=path?`url(${JSON.stringify(path)})`:'',label=location?.label || '';
        if(hidden!==lastHidden){lastHidden=hidden;layer.hidden=hidden;}
        if(bg!==lastBg){lastBg=bg;layer.style.backgroundImage=bg;}
        if(label!==lastLabel){lastLabel=label;layer.dataset.location=label;}
        current=active&&location?{location,regionId}:null;
        const key=current?`${regionId || ''}\0${location.id || ''}\0${location.path || ''}\0${label}`:'';
        if(key!==paintKey){paintKey=key;onChange();}
    }
    function previous(ctx,id,state){
        const latest=id===ctx.chat.length-1,travel=i=>ctx.chat[i]?.extra?.silly_teyvat_travel;
        if(!latest&&travel(id)?.to)return travel(id).to;
        for(let i=id-1;i>=0;i--){
            const record=cached(ctx.chat[i]);if(record&&(!latest||(record.epoch===state.epoch&&freshFor(record,state)))&&record.signature===pageSignature(ctx.chat[i].mes || ''))return record.location;
            if(!latest&&travel(i)?.to)return travel(i).to;
        }
        // A message skipped by a teleport was never drawn, so the journey record says where it happened.
        if(!latest)for(let i=id+1;i<ctx.chat.length;i++)if(travel(i)?.from)return travel(i).from;
        return latest ? state.location : state.entry;
    }
    function save(ctx,message,data){
        message.extra ??= {};message.extra.silly_teyvat ??= {version:1,swipes:{}};message.extra.silly_teyvat.backgrounds ??= {};
        message.extra.silly_teyvat.backgrounds[String(message.swipe_id ?? 0)]=data;
        const swipe=message.swipe_info?.[message.swipe_id ?? 0];if(swipe){swipe.extra ??= {};swipe.extra.silly_teyvat=structuredClone(message.extra.silly_teyvat);}
        Promise.resolve(ctx.saveChat?.()).catch(error=>console.warn('[Silly Teyvat] Could not save background history',error));
    }
    const api={
        get current(){return current;},
        sync({on,id,generating}){
            const ctx=getContext(),prefs=mediaSettings(ctx),nextChat=identity(ctx);
            if(nextChat!==chatKey){api.reset();chatKey=nextChat;}
            active=on&&prefs.backgroundsEnabled!==false;
            if(!active){paint(null);return;}
            const state=travelState(ctx);
            const message=ctx.chat[id];if(!message){paint(state.location);return;}
            const signature=pageSignature(message.mes || '');
            const record=cached(message),latest=id===ctx.chat.length-1;
            if(latest&&state.manualAt?.id===id&&state.manualAt.swipe===String(message.swipe_id ?? 0)&&state.manualAt.signature===signature){paint(state.location);return;}
            if(record?.signature===signature&&(!latest||(record.epoch===state.epoch&&freshFor(record,state)))){paint(record.location,record.regionId);return;}
            const region=backgroundRegions(ctx).find(r=>r.id===state.regionId),base=previous(ctx,id,state);
            paint(region?base:null);
            // Locations only change through the player. Record where this message happened.
            if(region&&latest&&!generating&&!message.is_system&&message.mes?.trim())save(ctx,message,{signature,regionId:region.id,epoch:state.epoch,location:structuredClone(base)});
        },
        reset(){chatKey='';paint(null);},
        dispose(){active=false;api.reset();layer.remove();},
    };return api;
}
