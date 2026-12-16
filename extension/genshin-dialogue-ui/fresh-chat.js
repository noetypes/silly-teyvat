import {activeGroup} from './party.js';
import {cardPosition} from './card-index.js';

// "New chat" inside a travel party creates another chat of the same native group, and a group's
// members belong to the group rather than to one chat. That would put every enemy and companion
// from the old scene into the new conversation, so a fresh journey chat is replaced with a new
// solo chat of the card the journey started from. The old chat stays in the group untouched.
export function freshJourneySource(ctx){
    const group=activeGroup(ctx),journey=group?.silly_teyvat_journey;
    // Every chat the extension builds for a journey carries its origin in the cast marker. A chat without
    // it was started afterwards (New Chat, or Review after deleting the open chat), whatever else the
    // extension has already written into its metadata by now.
    if(!journey?.managed||ctx.chatMetadata?.silly_teyvat_cast?.source||(ctx.chat || []).some(m=>m.is_user))return null;
    return journey.source?.avatar || null;
}
export async function openFreshSoloChat(ctx,avatar,{loadScript=()=>import('/script.js'),isCurrent=()=>true,isEnabled=()=>true}={}){
    const id=cardPosition(ctx,avatar);if(id<0)return false;
    const script=await loadScript();
    if(!isCurrent())return false;
    await script.selectCharacterById(id);
    if(isEnabled())await script.doNewChat();
    return true;
}

// A new solo chat opens on the card's first greeting with the alternates as swipes. Start on a
// random one instead. Returns whether the greeting changed, so the caller can redraw the chat.
export function randomizeGreeting(ctx,random=Math.random){
    if(ctx.groupId||(ctx.chat || []).length!==1)return false;
    const message=ctx.chat[0],swipes=message.swipes;
    if(message.is_user||message.is_system||!Array.isArray(swipes)||swipes.length<2||(message.swipe_id ?? 0)!==0)return false;
    const index=Math.floor(random()*swipes.length);if(!index)return false;
    message.swipe_id=index;message.mes=swipes[index];
    return true;
}
