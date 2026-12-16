import {activeGroup} from './party.js';
import {splitBlock} from './group-reply.js';
import {castIdentity} from './location-cast.js';
import {cardByName,cardPosition} from './card-index.js';
// Use the normal chat generation path, retaining the active model and settings.
// A reply split into speaker parts (group-reply.js) is regenerated as a whole: from its first part,
// for the character it was written for.
export function regenerationState(ctx, {id, generating=false, editing=false, busy=false}={}) {
    const message=ctx.chat?.[id];
    if(!message || message.is_user || message.is_system)return {visible:false,allowed:false,reason:'No character reply selected.'};
    const block=splitBlock(ctx,id),targetId=block?.first ?? id;
    if(!block&&id!==ctx.chat.length-1)return {visible:true,allowed:false,reason:'Go to the latest character reply to regenerate it.'};
    if(generating || busy)return {visible:true,allowed:false,reason:'Wait for the current response to finish.'};
    if(editing)return {visible:true,allowed:false,reason:'Finish editing the message first.'};
    if(ctx.onlineStatus==='no_connection')return {visible:true,allowed:false,reason:'Connect an API before regenerating.'};
    const target=ctx.chat[targetId],owner=target.silly_teyvat_owner;
    let characterId;
    if(ctx.groupId){
        const avatar=owner?.avatar || target.original_avatar || cardByName(ctx,owner?.name || target.name)?.avatar;
        characterId=avatar?cardPosition(ctx,avatar):-1;
        const group=activeGroup(ctx),card=ctx.characters[characterId]?.avatar;
        if(!card || !group?.members.includes(card) || group.disabled_members?.includes(card))return {visible:true,allowed:false,reason:'Enable this character in the group before regenerating.'};
    }
    const reason=block&&block.last>block.first?'Regenerate this reply, with everyone who spoke in it':'Regenerate this character’s latest reply';
    return {visible:true,allowed:true,reason,characterId,targetId,partsAfter:block?block.last-block.first:0};
}
// The later parts of a split reply are taken off before the new reply is written, and put back if
// no new reply comes.
const deleteTail=ctx=>typeof ctx.deleteLastMessage==='function'?ctx.deleteLastMessage():ctx.chat.pop();
function returnParts(ctx,parts){
    for(const part of parts){ctx.chat.push(part);ctx.addOneMessage?.(part,{scroll:false});}
}
const hasReply=message=>message&&!message.is_user&&!message.is_system
    &&(String(message.mes ?? '').trim()||message.extra?.media?.length||message.extra?.image);
export async function regenerateReply(ctx,state,getContext=()=>ctx) {
    if(!state.allowed)throw new Error(state.reason);
    if(typeof ctx.generate!=='function')throw new Error('Chat generation is unavailable. Refresh SillyTavern and try again.');
    const identity=castIdentity(ctx),target=ctx.chat[state.targetId],before=ctx.chat[state.targetId-1];
    const isCurrent=()=>{const current=getContext();return current.chat===ctx.chat&&castIdentity(current)===identity;};
    const atReply=()=>isCurrent()&&ctx.chat[state.targetId-1]===before;
    const parts=ctx.chat.slice(state.targetId+1);
    while(atReply()&&ctx.chat[state.targetId]===target&&ctx.chat.length>state.targetId+1){
        const prevLen=ctx.chat.length;
        await deleteTail(ctx);
        if(ctx.chat.length>=prevLen)break;
    }
    if(!atReply()||ctx.chat.at(-1)!==target)return;
    if(!ctx.groupId){
        // SillyTavern's regenerate deletes the reply's first part before it asks the model, and does not put
        // it back. A failed, stopped or empty request restores it here, with the reply's other parts.
        const length=ctx.chat.length;let failure=null;
        try{await ctx.generate('regenerate',{});}catch(error){failure=error;}
        if(!atReply())return;
        // Inspect the original reply's slot. The preceding message can be a legitimate media-only message.
        const replacement=ctx.chat[state.targetId],replied=replacement!==target&&hasReply(replacement);
        if(!replied){
            if(replacement&&replacement!==target&&ctx.chat.length===length&&!replacement.is_user&&!replacement.is_system)await deleteTail(ctx);
            if(!atReply())return;
            if(ctx.chat.length===state.targetId)returnParts(ctx,[target]);
            if(ctx.chat.at(-1)!==target)return;
            returnParts(ctx,parts);await ctx.saveChat?.();
            if(!failure)throw new Error('No new reply came back, so the previous one was kept. Try again.');
        }
        if(failure)throw failure;
        return;
    }
    // The group wrapper maps regenerate to normal, which would append a reply
    // and consume a draft. A new swipe is preserved by the wrapper and excludes
    // only the final reply from the model's context, leaving its neighbors intact.
    const id=ctx.chat.length-1,message=ctx.chat[id],original=structuredClone(message);
    const oldId=message.swipe_id ?? 0;
    message.swipes ??= [message.mes];message.swipe_info ??= [];
    message.swipes[oldId]=message.mes;
    message.swipe_info[oldId]={send_date:message.send_date,gen_started:message.gen_started,gen_finished:message.gen_finished,extra:structuredClone(message.extra || {})};
    message.swipe_id=message.swipes.length;message.mes='';message.extra={};
    const speaker=ctx.characters[state.characterId];
    const speakerChanged=speaker.name!==original.name||speaker.avatar!==original.original_avatar;
    message.name=speaker.name;
    message.original_avatar=speaker.avatar;
    message.force_avatar=ctx.getThumbnailUrl?.('avatar',speaker.avatar) || `/characters/${encodeURIComponent(speaker.avatar)}`;
    const repaint=()=>{
        if(speakerChanged&&typeof ctx.addOneMessage==='function'&&typeof document!=='undefined'){
            document.querySelector(`#chat .mes[mesid="${id}"]`)?.remove();
            ctx.addOneMessage(message,{forceId:id,scroll:false});
            return;
        }
        ctx.updateMessageBlock?.(id,message);
    };
    repaint();
    let restored=false;
    try{await ctx.generate('swipe',{force_chid:state.characterId});}
    finally{
        // An unreachable API, canceled request or empty reply must not strand
        // the chat on a blank variant. Restore its complete previous metadata,
        // and the reply's other speaker parts.
        if(atReply()&&ctx.chat[id]===message&&!hasReply(message)&&ctx.chat.length===id+1){
            for(const key of Object.keys(message))delete message[key];Object.assign(message,original);
            repaint();returnParts(ctx,parts);await ctx.saveChat?.();restored=true;
        }
        if(isCurrent())ctx.swipe?.refresh?.();
    }
    if(restored)throw new Error('No new reply came back, so the previous one was kept. Try again.');
}
