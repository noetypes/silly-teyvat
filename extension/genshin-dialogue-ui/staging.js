import {activeGroup,inPartyChat} from './party.js';
// Native Silly Teyvat scene staging. Prome's documented feature set informed
// these independently written controls; no Prome modules or tint filters run here.
import {openingCharacter} from './opening-scene.js';
import { mediaSettings, spriteAudioKey } from './media-store.js';
import { characterProperties } from './character-properties.js';
import {personaCard,personaSpriteSettings,stageCharacter} from './persona-wardrobe.js';
import {playedAvatars} from './persona-link.js';
import {NARRATOR_AVATAR} from './narrator.js';
import {cardByAvatar,cardByName} from './card-index.js';
// Relative standing heights of Genshin's body models. In every scene the tallest
// model's sprite reaches the Sprite height line and the others scale against it.
export const MODEL_HEIGHTS = Object.freeze({'small female':.72,'medium female':.86,'medium male':.89,'tall female':.94,'tall male':1});
const UNSPECIFIED_HEIGHT = .9;
export function modelHeight(ctx,character){if(!character)return UNSPECIFIED_HEIGHT;const props=characterProperties(ctx,character);return props.modelType==='custom'?props.modelScale/100:MODEL_HEIGHTS[props.modelType] ?? UNSPECIFIED_HEIGHT;}
export const stagingDefaults = Object.freeze({nativeStaging:true,expressionMode:'page',spriteFocusMode:'page',spriteGlobalScale:100,spriteBaseHeight:88,spriteFocus:true,spriteFocusScale:105,spriteFocusDuration:.6,spriteFocusEasing:'ease',spriteDim:true,spriteDimBrightness:.55,spriteIdle:true,spriteCrowd:'auto',soloEnemySprite:false,soloCompanionSprite:false,spriteShadow:true,shadowX:15,shadowY:5,shadowBlur:9,spriteShake:false,spriteEmulation:false,maxViewableCharacters:5,personaSprite:false,personaSpriteFolder:'',personaSpriteExpression:'neutral',letterbox:'none',letterboxSize:8,letterboxColor:'#000000'});
export const bounded = (value,min,max,fallback) => { if (value === null || value === undefined || value === '') return fallback; const n = Number(value); return Number.isFinite(n) ? Math.min(max,Math.max(min,n)) : fallback; };
export function characterPreferences(ctx,avatar){const p=mediaSettings(ctx);p.characterSprites ??= {};return p.characterSprites[avatar] ??= {};}
export function expressionMode(ctx,message){const avatar=message.original_avatar || cardByName(ctx,message.name)?.avatar;const mode=ctx.extensionSettings.genshin_dialogue_ui?.characterSprites?.[avatar]?.expressionMode;return ['page','message'].includes(mode)?mode:ctx.extensionSettings.genshin_dialogue_ui?.expressionMode==='message'?'message':'page';}
export function speakerAvatar(ctx,message){return message?.is_user?'__user__':message?.original_avatar || cardByName(ctx,message?.name)?.avatar || (!ctx.groupId?ctx.characters?.[ctx.characterId]?.avatar:'');}
export function roster(ctx){
    const group=activeGroup(ctx);
    const members=inPartyChat(ctx)?(group?.members || []).filter(a=>!group.disabled_members?.includes(a) && a!=='prome-user'): [ctx.characters?.[ctx.characterId]?.avatar];
    const played=playedAvatars(ctx);
    return members.filter(a=>!played.has(a)&&a!==NARRATOR_AVATAR).map(a=>cardByAvatar(ctx,a)).filter(Boolean);
}
// Global × character × exact-sprite percentages, read from current settings so a
// Wardrobe size change also applies to scenes already saved in earlier messages.
export function liveSpriteScale(ctx,s,character=stageCharacter(ctx,s),raw=ctx.extensionSettings?.genshin_dialogue_ui){
    const cp=raw?.characterSprites?.[character?.avatar || s.avatar] || {};
    const percent=raw?.spriteScales?.[spriteAudioKey(s.folder,s.src)] ?? 100;
    return bounded(raw?.spriteGlobalScale ?? stagingDefaults.spriteGlobalScale,10,300,100)*bounded(cp.scale,10,300,100)*bounded(percent,10,300,100)/1000000;
}
export function stageScene(ctx,input,message){
    const prefs={...stagingDefaults,...ctx.extensionSettings.genshin_dialogue_ui},native=prefs.nativeStaging;
    // Who is shown is decided when the page is drawn (stage-layout.js), since a phone shows
    // fewer listeners than a desktop; the saved scene keeps everyone present.
    const scene=structuredClone(input);
    const speaker=speakerAvatar(ctx,message),width=scene.length;
    const cards=scene.map(s=>stageCharacter(ctx,s));
    const heights=cards.map(c=>modelHeight(ctx,c)),tallest=Math.max(...heights,.01);
    scene.forEach((s,i)=>{
        const character=cards[i];
        const cp=prefs.characterSprites?.[character?.avatar || s.avatar] || {};
        const focus=s.avatar===speaker || !s.avatar && character?.avatar===speaker;
        if(native){
            const centre=cp.positionX==null?(i+.5)/width:bounded(cp.positionX,0,100,50)/100;
            const baseH=bounded(prefs.spriteBaseHeight,20,100,88)/100,h=baseH*heights[i]/tallest;
            Object.assign(s,{model:heights[i],baseH,x:centre-.3,y:1-h-bounded(cp.offsetY,-40,50,0)/100,w:.6,h,centre,aspect:2/3,z:focus?width+1:i+1,opacity:1,filter:'none',fit:'contain',position:'center bottom'});
        }
        const scale=liveSpriteScale(ctx,s,character);
        s.presentation={scale,focus,focusScale:prefs.spriteFocus&&focus?bounded(prefs.spriteFocusScale,100,125,105)/100:1,opacity:1,dim:prefs.spriteDim&&!focus?bounded(prefs.spriteDimBrightness,.15,1,.55):1,shadow:prefs.spriteShadow?`drop-shadow(${bounded(prefs.shadowX,-100,100,15)}px ${bounded(prefs.shadowY,-100,100,5)}px ${bounded(prefs.shadowBlur,0,80,9)}px #1119)`:'',duration:bounded(prefs.spriteFocusDuration,0,2,.6),easing:['ease','ease-in','ease-out','ease-in-out','linear'].includes(prefs.spriteFocusEasing)?prefs.spriteFocusEasing:'ease',shake:Boolean(prefs.spriteShake&&focus)};
    });
    return scene;
}
// Re-fit body-model heights to the sprites actually on screen: the tallest model
// drawn gets the full height, even when others in the staged scene are hidden
// (opening scene, missing art), so a lone small model is never left undersized.
// Saved page scenes keep the body model they were staged with, so refresh it from the character's current properties.
export function refreshModels(ctx,scene){return scene.map(s=>{if(!(s.model>0))return s;const card=stageCharacter(ctx,s);return card?{...s,model:modelHeight(ctx,card)}:s;});}
export function fitModelHeights(scene){
    const drawn=scene.filter(s=>s.model>0&&s.baseH>0);
    if(!drawn.length)return scene;
    const tallest=Math.max(...drawn.map(s=>s.model));
    return scene.map(s=>{if(!(s.model>0&&s.baseH>0))return s;const lift=1-s.h-s.y,h=s.baseH*s.model/tallest;return {...s,h,y:1-h-lift};});
}
export function createStageRoster(inventory){
    return async function prepare(ctx,base,isCurrent,{onlyPersona=false}={}){
        const prefs={...stagingDefaults,...ctx.extensionSettings.genshin_dialogue_ui};
        const opening=openingCharacter(ctx);
        const entries=onlyPersona?[]:roster(ctx).filter(c=>!opening||c.avatar===opening).map(c=>({avatar:c.avatar,name:c.name,folder:ctx.extensionSettings.expressionOverrides?.find(x=>x.name===c.avatar.replace(/\.[^.]+$/,''))?.path || c.name}));
        const persona=personaCard(ctx),user=personaSpriteSettings(ctx);
        if(user.enabled&&user.folder?.trim())entries.push({avatar:'__user__',personaAvatar:persona?.personaAvatar,name:persona?.name || ctx.name1 || 'Player',folder:user.folder.trim()});
        const result=await Promise.all(entries.map(async c=>{
            const prior=base.find(s=>s.avatar?s.avatar===c.avatar && (c.avatar!=='__user__'||!s.personaAvatar||s.personaAvatar===c.personaAvatar):s.folder===c.folder);
            const list=await inventory(c.folder);
            if(!isCurrent())return null;
            const pathOf = src => { try { return new URL(src,location.href).pathname; } catch { return ''; } };
            const stemOf = src => { try { return decodeURIComponent(pathOf(src).split('/').at(-1)).replace(/\.[^.]+$/,'').toLowerCase(); } catch { return ''; } };
            const priorPath = prior?.folder===c.folder ? pathOf(prior.src) : '';
            const current=priorPath&&list.find(x=>pathOf(x.path)===priorPath);
            const preferred=c.avatar==='__user__'?user.expression:'neutral';
            const exact=c.avatar==='__user__'&&list.find(s=>stemOf(s.path)===preferred.toLowerCase());
            const file=exact || (c.avatar==='__user__'?null:current) || list.find(s=>s.label===preferred) || list.find(s=>s.label===(ctx.extensionSettings.expressions?.fallback_expression || 'joy')) || list[0];
            let src=file?.path;
            if(!src&&prefs.spriteEmulation&&c.avatar!=='__user__')src=ctx.getThumbnailUrl?.('avatar',c.avatar) || `/characters/${encodeURIComponent(c.avatar)}`;
            if(!src)return null;
            return {...prior,avatar:c.avatar,...(c.personaAvatar?{personaAvatar:c.personaAvatar}:{}),folder:c.folder,src,expression:file?.label || '',x:prior?.x ?? .2,y:prior?.y ?? .1,w:prior?.w ?? .6,h:prior?.h ?? .88,z:prior?.z ?? 1,opacity:1,filter:'none',fit:'contain',position:'center bottom'};
        }));
        return result.filter(Boolean);
    };
}
export function mountStageEffects({host,getContext}){
    const bars=document.createElement('div');bars.id='gi-letterbox';bars.setAttribute('aria-hidden','true');bars.innerHTML='<i></i><i></i>';host.append(bars);
    let lastMode='',lastSize='',lastColor='',lastHidden=null,lastSpeaking=null;
    return {sync(on,animated){
        const p=getContext().extensionSettings.genshin_dialogue_ui || {};
        const mode=p.letterbox ?? stagingDefaults.letterbox,hidden=!on||mode==='none';
        const size=`${bounded(p.letterboxSize ?? stagingDefaults.letterboxSize,1,30,8)}v${mode==='vertical'?'w':'h'}`;
        const rawColor=p.letterboxColor ?? stagingDefaults.letterboxColor,color=/^#[a-f0-9]{6}$/i.test(rawColor)?rawColor:'#000000';
        const speaking=Boolean(on&&animated);
        if(hidden!==lastHidden){lastHidden=hidden;bars.hidden=hidden;}
        if(mode!==lastMode){lastMode=mode;bars.dataset.mode=mode;}
        if(size!==lastSize){lastSize=size;bars.style.setProperty('--gi-letterbox-size',size);}
        if(color!==lastColor){lastColor=color;bars.style.setProperty('--gi-letterbox-color',color);}
        if(speaking!==lastSpeaking){lastSpeaking=speaking;document.body.classList.toggle('gi-sprite-speaking',speaking);}
    },dispose(){bars.remove();document.body.classList.remove('gi-sprite-speaking');}};
}
