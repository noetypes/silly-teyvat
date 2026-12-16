import {activeGroup,inPartyChat,noChatOpen} from './party.js';
import {createMachine} from './machine.js';
import {normalizeSpriteKeys} from './sprite-files.js';
import {loadCharacterProperties,loadCharacterOwnership,registerGenshinTags} from './character-properties.js';
import {cardByAvatar,cardPosition,invalidateCardLibrary} from './card-index.js';
import {registerOfficialArt} from './official-art.js';
import {mountCombat} from './combat.js';
import {syncCombatPrompt,activeEnemies,defeatedHere} from './combat-state.js';
import {mountLocationMusic} from './location-music.js';
import {migrateVolumes,volumeLevel} from './audio-levels.js';
/* Silly Teyvat, integrated suggested replies and native drawer presentation. */
import { createTextReveal } from './text-reveal.js';
import { mountPageSprites } from './page-sprites.js';
import { mountChoices } from './choices.js';
import { syncHudIcons, disposeHudIcons, iconAsset, ST_DRAWERS, drawerIcon } from './hud-icons.js';
import { dialoguePages } from './narration.js';
import { dialoguePresentation } from './dialogue-formatting.js';
import { mountWardrobe } from './wardrobe.js';
import { createUiSound, mountUiSound } from './ui-sound.js';
import { mountSceneMedia } from './scene-media.js';
import { stagingDefaults, mountStageEffects } from './staging.js';
import { regenerationState, regenerateReply } from './regeneration.js';
import {holdGroupReply,releaseGroupReply,forgetGroupReply,repairGroupTrimming,startGroupRound,draftGroupMember,endGroupRound,skipSpokenMember,splitReceivedReply,finishSplitReply,discardSplitReplies,restoreSwipedSpeaker,rewriteGroupNudge} from './group-reply.js';
import { CG_DISPLAY_MODES, defaultCGPrompt, localMediaPath, mediaSettings, migrateCGDisplay } from './media-store.js';
import {clearPromptOrder,installPromptFilter,noteGeneration} from './prompt-order.js';
import {syncRoleplayPrompts,paintRoleplayPrompts,bindRoleplayPrompts,renderPromptLibrary} from './roleplay-prompts.js';
import { mountBackgrounds, backgroundRegions, travelState } from './backgrounds.js';
import {mountBackgroundMenu} from './background-menu.js';
import {worldWaypoints} from './world-data.js';
import { mountWorldMap } from './world-map.js';
import { mountStatueResonance } from './statue-resonance.js';
import {beginOpeningScene} from './opening-scene.js';
import {enemySpeaker} from './enemy-actions.js';
import {hostileSpeaker,syncEnemyPersonaPrompt} from './enemy-persona.js';
import { mountLocationCast, castIdentity, defaultCharacterLocation } from './location-cast.js';
import { loadCharacterHomes } from './character-homes.js';
import { followGreeting, startCharacterAtHome, startGreetingAt } from './character-location.js';
import { loadStarterLocations } from './starter-locations.js';
import { loadStarterCGs } from './starter-cgs.js';
import { alignEnemyPools, addNewEnemies } from './enemy-regions.js';
import { setLocationCharacterLimit } from './location-capacity.js';
import { createJourneyLibraryAdapter } from './journey-library.js';
import { mountCardArt } from './card-art.js';
import { mountInventory } from './inventory.js';
import { mountCardSearch, QUEST_MENU_ICON } from './card-search.js';
import {trustEnabled,presentCharacters,syncTrustPrompt,stripPromptTrustTags} from './trust.js';
import {maskRenderedTrustTags,restoreRenderedTrustTags} from './trust-tags.js';
import {abyssGreeting,freshenTwinPersonas,keepAbyssGreeting,restoreTwinCards,syncTwinPrompt,wearTwinCards} from './twin-roles.js';
import {mountTrust} from './trust-ui.js';
import {giveGift} from './gifts.js';
import {namecardsReady,namecards,namecardUrl,chooseNamecard} from './namecards.js';
import {structureSettings,paintResets,resetSection,bindSettingsSearch,clearSettingsSearch} from './settings-ui.js';
import {renderFeatureSwitches,paintFeatureSwitches,setGroup,setSettings,paimonKeys,paimonOn,paimonValues,linkPaimon,PAIMON_LINKS,featureState,anyFeatureOn} from './feature-switches.js';
import {loadPersonaSupport,personaCard,syncPersonaSettings,setPersonaSpriteSetting,adoptActivePersona} from './persona-wardrobe.js';
import {circularCharacterAvatar,characterAvatarsReady,personaMenuIcon} from './character-avatars.js';
import {createPersonaSession,repairSoloPortraits} from './persona-session.js';
import {mountSoloChat} from './solo-chat.js';
import {ensureNarrator,narratorMessage,soloHintFor,tagNarratorMessage} from './narrator.js';
import {freshJourneySource,openFreshSoloChat,randomizeGreeting} from './fresh-chat.js';
import {createLoadingScreen} from './loading-screen.js';
import {nameTagNames,cleanMessageNameTags,ownTagNames,guestNamesFor} from './name-tags.js';
import {createKeyboardFrame} from './keyboard-frame.js';
import {applyPackagedSettings,restoreSillyTavern} from './share-package.js';
import {loadRelease} from './game-data-update.js';
import {mountShare} from './share-ui.js';
import * as fullscreen from './fullscreen.js';
import {FRAME_CAP_OPTIONS,FRAME_CAP_MIN,FRAME_CAP_MAX,frameCapFps,setFrameCap} from './frame-rate.js';
import {GRAPHICS_OPTIONS,GRAPHICS_LABELS,applyGraphics,removeGraphics,detectGraphics} from './graphics.js';
const KEY = 'genshin_dialogue_ui';
// A GitHub install takes the repository's name, so the folder is read from where this file is served.
const FOLDER = `third-party/${decodeURIComponent(new URL('./', import.meta.url).pathname.split('/').filter(Boolean).at(-1))}`;
const defaults = Object.freeze({ ...stagingDefaults, enabled: false, choices: true, hud: true, shell: true, worldEnabled: true, battles: true, groupReplies: true, composer: true, frameCap: 'unlimited', frameCapCustom: 90, graphics: 'auto', textScale: 1, scrim: 0.8, revealSpeed: 45, tapAdvance: true, pageExpressions: true, narration: false, narrationKeyword: 'Narrator:', hideDialogueQuotes:false, nameTagFilter:true, nameTagScope:'all', nameTagExtra:'', guestSpeakers:false, wardrobe: true, locationEncounters:true, locationCharacterLimit:5, randomEncounters:true, encounterRate:40, allowMainDeparture:false, worldPromptAllRegions:false, roleplayPromptsEnabled:true, wildernessEncounters:true, maxEnemies:3, enemyStrikeBack:true,combatTriggerPhrase:'[start_combat]', combatDifficulty:'normal', battleEffects:true, battleSound:true,uiSound:true,uiSoundVolume:.7,masterVolume:1,locationMusicEnabled:true,locationMusicVolume:.45,voiceVolume:.8,cgVolume:.8,effectsVolume:.8, personaSpriteClassify:false, soloGreeting:'standard', personaIconMode:'auto', hudTopIcons:'auto', namecard:'', signature:'', trimSprites:true, cgEnabled:true, cgClassifier:'main', cgProfile:'', choicesProfile:'', cgBypassReasoning:true, choicesBypassReasoning:true, cgPrompt:defaultCGPrompt, cgDisplayMode:'each', cgCooldown:10, cgAudio:true, spriteAudio:true, burstAudio:true, diceSound:true, trustSystem:false, travelerTwin:'Aether', master:true, cardArt:true, paimonLinks:PAIMON_LINKS, paimonLinksVersion:2, paimonRestore:{} });
const DEFAULT_ENTRIES = Object.entries(defaults);
const bodyClasses = ['gi-menu-open', 'gi-modal-open', 'gi-enabled', 'gi-scene', 'gi-history', 'gi-hidden', 'gi-compose', 'gi-generating', 'gi-reading', 'gi-hud-enabled', 'gi-native-staging', 'gi-sprite-idle', 'gi-hud-top-off', 'gi-welcome', 'gi-classic'];
const icons = {
    compass: '<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z"/><path d="m12 8 4 4-4 4-4-4Z"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',
    history: '<path d="M7 4h13v16H7M3 7h9M3 12h9M3 17h9M15 8h2M15 12h2M15 16h2"/>',
    regenerate: '<path d="M20 8a8 8 0 1 0 0 8M20 3v6h-6"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    previous: '<path d="m14 5-7 7 7 7"/>',
    next: '<path d="m10 5 7 7-7 7"/>',
    latest: '<path d="m12 2 10 10-10 10L2 12Z"/><path d="m8 10 4 5 4-5"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[name] || icons.compass}</svg>`;
const button = (action, label, icon = action, tooltip = true) => `<button type="button" data-gi-action="${action}" aria-label="${label}"${tooltip ? ` title="${label}"` : ''}>${svg(icon)}<span>${label}</span></button>`;
// Paimon menu tiles and rail use the game's own menu icons (tools/build-menu-icons.py).
const MENU_ICONS = new Set(['auto', 'book', 'wardrobe', 'map', 'compose', 'hide', 'back', 'settings', 'bag', 'cg']);
const iconMenuButton = (action, label, src, attrs = '') => `<button type="button" data-gi-action="${action}" aria-label="${label}"${attrs}><img class="gi-pm-icon" src="${src}" alt="" aria-hidden="true" draggable="false" loading="lazy" decoding="async"><span>${label}</span></button>`;
const menuButton = (action, label, icon = action) => MENU_ICONS.has(icon)
    ? iconMenuButton(action, label, new URL(`assets/menu/${icon}.webp`, import.meta.url).href)
    : button(action, label, icon, false);
// Trust has no icon in the game, so its heart is drawn to match them: their white, their outline.
const TRUST_ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 21.2 3.6 12.8a5.4 5.4 0 0 1 7.6-7.6l.8.8.8-.8a5.4 5.4 0 0 1 7.6 7.6Z" fill="#fff" stroke="#1c1c1c" stroke-width="1" stroke-linejoin="round"/></svg>')}`;
// Full Screen has no icon in the game either: corner brackets in the same white and outline,
// pointing out to enter and in to leave.
const cornerIcon = path => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${path}" stroke="#1c1c1c" stroke-width="4.2"/><path d="${path}" stroke="#fff" stroke-width="2.4"/></svg>`)}`;
const FULLSCREEN_ICONS = { enter: cornerIcon('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'), exit: cornerIcon('M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5') };
const fullscreenButton = () => iconMenuButton('fullscreen', 'Full Screen', FULLSCREEN_ICONS.enter, ' aria-pressed="false"');
// Story view has its own tile: the speech bubble the map uses for a waypoint where someone is waiting.
const STORY_ICON = iconAsset('map-badge-people');
const storyButton = () => iconMenuButton('story', 'Story view', STORY_ICON, ' aria-pressed="false"');
// Card Search is available throughout a chat, with the game's Quests icon.
const questButton = () => iconMenuButton('card-search', 'Card Search', QUEST_MENU_ICON, ' hidden');
const trustButton = () => iconMenuButton('trust', 'Trust', TRUST_ICON);
let mounted = false;
let removeJourneyFilter;
let backgroundUI;
let worldMapUI,cardArtUI,statueUI;
let locationCastUI;
let groupGenerating=false;
let openingHome=true,homeOpenRevision=0;
let mountVersion = 0;
let abort;
let observer;
let generationObserver;
let resizeObserver;
let settingsObserver;
let frame = 0;
let timer;
let readyTimer;
let subscriptions = [];
let current = null;
let followLatest = true;
// What the player is looking at: the dialogue page (reading), the whole transcript (review) or only the scene
// (hidden). These exclude one another, which a pair of booleans could not promise. SHOW only lifts the scene
// back in; RESET returns to the dialogue page; OPEN_REVIEW is what editing or deleting a message forces.
const view = createMachine({ name: 'view', initial: 'reading', states: {
    reading: { on: { REVIEW: 'review', OPEN_REVIEW: 'review', HIDE: 'hidden', SHOW: { target: 'reading', internal: true }, RESET: { target: 'reading', internal: true } } },
    review: { on: { REVIEW: 'reading', OPEN_REVIEW: { target: 'review', internal: true }, HIDE: 'hidden', SHOW: { target: 'review', internal: true }, RESET: 'reading' } },
    hidden: { on: { HIDE: 'reading', REVIEW: 'review', OPEN_REVIEW: 'review', SHOW: 'reading', RESET: 'reading' } },
}, onChange: () => stopAuto() });
// The Paimon menu: shut, open, or open with the namecard picker showing. Closing leaves the picker too.
const menu = createMachine({ name: 'menu', initial: 'closed', states: {
    closed: { on: { TOGGLE: 'open', OPEN: 'open', CLOSE: { target: 'closed', internal: true } } },
    open: { on: { TOGGLE: 'closed', OPEN: { target: 'open', internal: true }, CLOSE: 'closed', NAMECARDS: 'namecards' } },
    namecards: { on: { TOGGLE: 'closed', OPEN: 'open', CLOSE: 'closed', NAMECARDS: 'open', BACK: 'open' } },
} });
const inReview = () => view.is('review'), uiHidden = () => view.is('hidden');
const menuIsOpen = () => !menu.is('closed'), pickingNamecard = () => menu.is('namecards');
let composing = true;
let generating = false;
let regenerating = false;
let auto = false;
let dismissedNotice = '';
let pageStates = new WeakMap();
let choiceUI;
let combatUI;
let locationMusicUI;
let spriteUI;
let wardrobeUI,inventoryUI,trustUI,cardSearchUI;
let personaSession,soloChatUI,loadingUI,keyboardFrame,lastPlaceId='',backgroundMenuUI,openPlace=async()=>{};
let mediaUI,shareUI,uiSound;
let stageEffects;
let trustTagsMasked=false;
let visit = 0;
let settingsVisible = false;
let ui = null;
let frameCtx = null;
let chatMesDirty = true, cachedMes = [], cachedMesChildLen = -1, cachedMesChatLen = -1, cachedMesOwn = null;
let chatEditDirty = true, cachedEditing = false, pendingTextOnly = false;
let lastSelectedEl = null, lastSelectedIdx = -1;
const INLINE_STREAM_TAGS = new Set(['P', 'EM', 'STRONG', 'SPAN', 'BR', 'Q', 'I', 'B', 'CODE', 'DEL', 'SUB', 'SUP']);
let metricsMeasured = false, lastMetricsKey = '', lastDialogueState = { active: false, history: false, classic: false, selected: null };
const reveal = createTextReveal(() => schedule(reveal.revealing));
const rootVars = new Map();
const actionCache = new Map();
function setRootVar(name, value) {
    const next = String(value);
    if (rootVars.get(name) === next) return;
    rootVars.set(name, next);
    document.body.style.setProperty(name, next);
}
function setAttr(el, name, value) {
    const next = String(value);
    if (el.getAttribute(name) !== next) el.setAttribute(name, next);
}
function setText(el, value) {
    if (el.textContent !== value) el.textContent = value;
}
function setHidden(el, value) {
    const next = Boolean(value);
    if (el.hidden !== next) el.hidden = next;
}
function setDisabled(el, value) {
    const next = Boolean(value);
    if (el.disabled !== next) el.disabled = next;
}

function hideChatTrustTags(id){
    if(!trustEnabled(context()))return;
    const chat=document.querySelector('#chat');
    if(!chat)return;
    if(id!=null&&/^\d+$/.test(String(id))){
        const text=chat.querySelector(`:scope > .mes[mesid="${id}"]:not([is_user="true"]) .mes_text`);
        if(text)maskRenderedTrustTags(text);
        return;
    }
    for(const el of chat.children){
        if(!el.classList.contains('mes')||el.getAttribute('is_user')==='true')continue;
        const text=el.querySelector('.mes_text');
        if(text)maskRenderedTrustTags(text);
    }
}
function pageState(message, prefs = preferences(), ctx = context()) {
    const source = message?.querySelector('.mes_text');
    if (!source) return { index: 0, pages: [], source: null };
    const isUser = message.getAttribute('is_user') === 'true';
    if (prefs.trustSystem && !isUser) maskRenderedTrustTags(source);
    let state = pageStates.get(source);
    if (!state) { state = { source, index: 0 }; pageStates.set(source, state); }
    const entry = ctx.chat?.[Number(message.getAttribute('mesid'))], hint = soloHintFor(entry);
    const tagKey = isUser ? 'u' : `${(ctx.characters || []).length}:${ctx.groupId || ''}:${entry?.name || ''}:${entry?.original_avatar || ''}:${prefs.nameTagFilter?1:0}:${prefs.nameTagScope}:${prefs.nameTagExtra}:${prefs.guestSpeakers?1:0}`;
    if (state.tagKey !== tagKey) {
        state.tagKey = tagKey;
        state.nameTags = isUser ? [] : nameTagNames(ctx, entry, prefs);
        state.guestNames = prefs.guestSpeakers && !isUser && entry ? guestNamesFor(ownTagNames(ctx, entry, prefs), prefs) : null;
        state.tagSig = `${state.nameTags.join('|')}:${state.guestNames ? state.guestNames.own.join('|') : ''}`;
    }
    const mode = `${prefs.narration}:${prefs.narrationKeyword}:${prefs.combatTriggerPhrase}:${prefs.trustSystem}:${hint}:${state.tagSig}`;
    const content = source.firstElementChild === null ? `T:${source.textContent}` : `H:${source.innerHTML}`;
    if (state.html !== content || state.mode !== mode) {
        state.mode = mode;
        state.html = content;
        state.pages = dialoguePages(source, prefs, { is_user: isUser, is_system: message.getAttribute('is_system') === 'true', is_narrator:entry?.extra?.type==='narrator'||narratorMessage(entry),is_enemy:Boolean(enemySpeaker(ctx,entry)||hostileSpeaker(ctx,entry)), nameTags: state.nameTags, guestNames: state.guestNames });
        if (hint) { const page = document.createDocumentFragment(); page.append(hint); page.giNarration = true; state.pages.push(page); }
        state.index = Math.max(0, Math.min(state.index, state.pages.length - 1));
    }
    return state;
}
function showGuestName(selected, guest) {
    const guests = chatWith('gi-guest');
    if (guests.length && (guests.length > 1 || guests[0] !== selected || !guest)) {
        for (const el of Array.from(guests)) if (el !== selected || !guest) { el.classList.remove('gi-guest'); el.querySelector('.gi-guest-name')?.remove(); }
    }
    const name = selected?.querySelector('.name_text');
    if (!guest || !name) return;
    if (!selected.classList.contains('gi-guest')) selected.classList.add('gi-guest');
    let plate = selected.querySelector('.gi-guest-name');
    if (!plate) { plate = document.createElement('span'); plate.className = 'gi-guest-name'; name.after(plate); }
    if (plate.textContent !== guest) plate.textContent = guest;
}
function pageSignature(fragment) {
    if (fragment._giSig !== undefined) return fragment._giSig;
    if (!fragment.firstElementChild) return fragment._giSig = `T:${fragment.textContent}`;
    let sig = 'H:';
    for (const node of fragment.childNodes) {
        sig += node.nodeType === 1 ? node.outerHTML : node.data;
    }
    return fragment._giSig = sig;
}
function presentPage(selected, state, active, prefs = preferences(), isLast = false) {
    const paginated = chatWith('gi-paginated');
    if (paginated.length && (paginated.length > 1 || paginated[0] !== selected || !active)) {
        for (const el of Array.from(paginated)) {
            if (el !== selected || !active) {
                el.classList.remove('gi-paginated');
                el.querySelector('.gi-page')?.remove();
            }
        }
    }
    if (!active || !state.source) { reveal.reset(); return; }
    if (!selected.classList.contains('gi-paginated')) selected.classList.add('gi-paginated');
    let view = state.shownView?.isConnected && state.shownView.parentElement === selected ? state.shownView : selected.querySelector('.gi-page');
    if (!view) {
        view = document.createElement('div');
        view.className = 'gi-page';
        view.setAttribute('role', 'group');
        view.tabIndex = 0;
        state.source.after(view);
    }
    const original = state.pages[state.index];
    if (!original) return;
    const hideQuotes = prefs.hideDialogueQuotes, streaming = generating && isLast && state.index === state.pages.length - 1;
    const identity = `${selected.getAttribute('mesid')}:${state.index}:${visit}`;
    const pageSig = pageSignature(original);
    if (state.shownPageSig !== pageSig || state.shownHide !== hideQuotes || state.shownStreaming !== streaming || state.shownIdentity !== identity || state.shownSpeed !== prefs.revealSpeed || state.shownView !== view) {
        const fragment = dialoguePresentation(original, { hideDialogueQuotes: hideQuotes, streaming });
        const htmlKey = `${pageSig}|${hideQuotes ? 1 : 0}|${streaming ? 1 : 0}`;
        state.shownPage = original; state.shownPageSig = pageSig; state.shownHide = hideQuotes; state.shownStreaming = streaming; state.shownIdentity = identity; state.shownSpeed = prefs.revealSpeed; state.shownView = view;
        reveal.show(view, fragment, identity, {
            html: htmlKey,
            speed: prefs.revealSpeed,
            instant: selected.getAttribute('is_user') === 'true',
        });
    }
    setAttr(view, 'aria-label', `Dialogue page ${state.index + 1} of ${state.pages.length}`);

}
function announcePage(selected) {
    const state = pageState(selected);
    announce(`${state.pages[state.index]?.giGuest || selected?.querySelector('.name_text')?.textContent || 'Message'}, page ${state.index + 1} of ${state.pages.length}.`);
}

function context() { return frameCtx || SillyTavern.getContext(); }
// Buttons live in the extension's own roots, so look there rather than through the whole page.
function uiActions(name) {
    let cached = actionCache.get(name);
    if (!cached) {
        cached = ['#gi-root', '#gi-settings'].flatMap(root => [...(document.querySelector(root)?.querySelectorAll(`[data-gi-action="${name}"]`) || [])]);
        actionCache.set(name, cached);
    }
    return cached;
}
function otherDialogOpen() {
    for (const d of document.getElementsByTagName('dialog')) if (d.open && d.id !== 'gi-statue') return true;
    return false;
}
// Auto hides the top-right SillyTavern icons on phones, upright or on their side; every panel is also in the Paimon menu.
const compactHudQuery = globalThis.matchMedia?.('(max-width: 768px), (max-height: 500px)');
const topIconsHidden = prefs => prefs.hudTopIcons === 'off' || prefs.hudTopIcons === 'auto' && Boolean(compactHudQuery?.matches);
function preferences(ctx = context()) {
    const store = ctx.extensionSettings;
    if (!store[KEY] || typeof store[KEY] !== 'object') store[KEY] = { ...defaults };
    if (!['auto', 'recent', 'all'].includes(store[KEY].spriteCrowd ?? 'auto')) store[KEY].spriteCrowd = 'auto';
    migrateVolumes(store[KEY]);
    // Teyvat Choices and the HUD icons were once one switch (choices). Each player keeps the HUD as the shared switch left it,
    // and a Paimon menu switch linked to Choices & HUD stays linked to both.
    if (store[KEY].hud === undefined && typeof store[KEY].choices === 'boolean') {
        store[KEY].hud = store[KEY].choices;
        const links = store[KEY].paimonLinks;
        if (Array.isArray(links) && links.includes('choices') && !links.includes('hud')) links.splice(links.indexOf('choices') + 1, 0, 'hud');
    }
    // 0.68a: the Paimon menu switch turns every set off by default, leaving only the menu. Links chosen before then are replaced once.
    if (store[KEY].paimonLinksVersion !== 2) { store[KEY].paimonLinks = [...PAIMON_LINKS]; store[KEY].paimonRestore = {}; store[KEY].paimonLinksVersion = 2; }
    for (const [key, value] of DEFAULT_ENTRIES) {
        if (typeof store[KEY][key] !== typeof value) store[KEY][key] = value;
    }
    if (!['auto','Aether','Lumine'].includes(store[KEY].personaIconMode)) store[KEY].personaIconMode = 'auto';
    if (!['main','profile','webllm'].includes(store[KEY].cgClassifier)) store[KEY].cgClassifier = 'main';
    if (!CG_DISPLAY_MODES.includes(store[KEY].cgDisplayMode)) store[KEY].cgDisplayMode = 'each';
    if (!['auto','on','off'].includes(store[KEY].hudTopIcons)) store[KEY].hudTopIcons = 'auto';
    if (!FRAME_CAP_OPTIONS.includes(store[KEY].frameCap)) store[KEY].frameCap = 'unlimited';
    store[KEY].frameCapCustom = Math.max(FRAME_CAP_MIN,Math.min(FRAME_CAP_MAX,Math.round(Number(store[KEY].frameCapCustom) || 90)));
    if (!GRAPHICS_OPTIONS.includes(store[KEY].graphics)) store[KEY].graphics = 'auto';
    // Graphics quality can lower the frame cap, and marks <body> for performance.css. Switched off, nothing is marked.
    if (mounted && store[KEY].master !== false && anyFeatureOn(store[KEY])) applyGraphics(store[KEY]);
    else { removeGraphics(); setFrameCap(frameCapFps(store[KEY])); }
    store[KEY].textScale = Math.min(1.4, Math.max(0.85, Number(store[KEY].textScale) || 1));
    store[KEY].revealSpeed = Math.min(150, Math.max(0, Number(store[KEY].revealSpeed) || 0));
    store[KEY].scrim = Math.min(0.95, Math.max(0.4, Number(store[KEY].scrim) || 0.8));
    return store[KEY];
}
function messages(prefs = preferences(), ctx = context(), { passive = false } = {}) {
    const chatEl = ui?.chatEl?.isConnected ? ui.chatEl : document.querySelector('#chat');
    if (!chatEl) return [];
    // Native staging reads the full transcript without mutating another extension's classes.
    const own = prefs.nativeStaging;
    const chat = ctx.chat || [];
    const childLen = chatEl.children.length;
    if (passive && !chatMesDirty && cachedMesChildLen === childLen && cachedMesChatLen === chat.length && cachedMesOwn === own && (!cachedMes.length || cachedMes[cachedMes.length - 1].parentElement === chatEl)) {
        return cachedMes;
    }
    const result = [];
    for (const el of chatEl.children) {
        if (!el.classList.contains('mes')) continue;
        const mesid = el.getAttribute('mesid');
        if (!mesid || !/^\d+$/.test(mesid)) continue;
        if (!own && el.classList.contains('displayNone')) continue;
        const log = combatLog(chat[Number(mesid)]);
        if (el.classList.contains('gi-combat-log') !== log) el.classList.toggle('gi-combat-log', log);
        if (!log) result.push(el);
    }
    chatMesDirty = false;
    cachedMes = result;
    cachedMesChildLen = childLen;
    cachedMesChatLen = chat.length;
    cachedMesOwn = own;
    return result;
}
// Battle round summaries stay in the chat for the roleplay model to read, but are not shown as dialogue.
const combatLog = message => message?.extra?.silly_teyvat_combat?.kind === 'round';
// Class lookups on #chat come from the browser's cached index; a descendant selector would walk every message each refresh.
const chatWith = name => (ui?.chatEl?.isConnected ? ui.chatEl : document.querySelector('#chat'))?.getElementsByClassName(name) || [];
function editing(passive = false) {
    if (passive && !chatEditDirty) return cachedEditing;
    cachedEditing = chatWith('edit_textarea').length > 0 || chatWith('reasoning_edit_textarea').length > 0;
    chatEditDirty = false;
    return cachedEditing;
}
function deleting() {
    const panel = ui?.delPanel?.isConnected ? ui.delPanel : document.querySelector('#dialogue_del_mes');
    if (!panel || panel.hidden || panel.style.display === 'none') return false;
    return getComputedStyle(panel).display !== 'none';
}
function announce(text) {
    const status = ui?.statusEl?.isConnected ? ui.statusEl : document.querySelector('#gi-status');
    if (status && status.textContent !== text) status.textContent = text;
}
// announce() reaches screen readers only. When something the player asked for fails, everyone sees it, as in combat and Share.
function fail(error) {
    const text = error?.message || String(error);
    announce(text);
    globalThis.toastr?.error?.(text, 'Silly Teyvat');
}
function stopAuto() {
    auto = false;
    clearTimeout(timer);
    timer = undefined;
}
// The loading screen names the place the chat will open at: its saved location, or the character's home.
function loadingPlace(ctx,avatar,locationId=''){
    const regions=backgroundRegions(ctx),savedId=locationId || (avatar?'':travelState(ctx).location?.id);
    const location=regions.flatMap(r=>r.locations).find(l=>l.id===savedId) || defaultCharacterLocation(ctx,avatar || ctx.characters?.[ctx.characterId]?.avatar) || null;
    return {region:regions.find(r=>r.locations.some(l=>l.id===location?.id))?.name || '',location};
}
// The loading screen fades once the scene is ready: the place's background has loaded and every
// sprite on stage has decoded.
const loadedImages=new Map();
function imageLoaded(path){
    if(!path)return true;
    let entry=loadedImages.get(path);
    if(!entry){
        if(loadedImages.size>200)loadedImages.clear();
        entry={done:false};loadedImages.set(path,entry);
        const image=new Image();image.onload=image.onerror=()=>{entry.done=true;};image.src=path;
    }
    return entry.done;
}
function stageReady(){
    if(openingHome)return false;
    const ctx=context(),inChat=!noChatOpen(ctx);
    if(!inChat||!featureState(preferences(),inChat).scene)return true;
    const place=backgroundUI?.current;
    if(place&&!imageLoaded(localMediaPath(place.location.path)))return false;
    return (document.body.classList.contains('gi-scene')||document.body.classList.contains('gi-classic'))&&spriteUI?.settled !== false;
}
// Moving to another place covers the stage until its background and sprites have loaded. While the
// screen is already up (a chat still opening), this only updates the emblem and the place.
function holdTravelLoad(place){
    const ctx=context(),region=backgroundRegions(ctx).find(r=>r.id===place.regionId);
    const release=loadingUI?.hold({region:region?.name || '',location:place.location});
    if(release)setTimeout(release,50);
}
// Held from the moment SillyTavern clears the chat until CHAT_CHANGED takes its own hold.
// SillyTavern also clears and redraws the same chat in place, for example when it saves a card
// while the chat holds only the greeting (as it does after the open chat is deleted). The messages
// then return under the same chat id with no CHAT_CHANGED, so their return ends the hold.
let bridgeRelease=null,bridgeChatId=null;
function bridgeChatSwitch(){
    if(bridgeRelease||!loadingUI||!preferences().worldEnabled)return;
    bridgeChatId=context().getCurrentChatId?.() ?? null;
    const release=loadingUI.hold(loadingPlace(context()),{instant:true}),timer=setTimeout(()=>bridgeRelease?.(),3000);
    bridgeRelease=(options)=>{clearTimeout(timer);bridgeRelease=null;release(options);};
}
// SillyTavern's Backgrounds menu lists every location while World map & travel is on; choosing one in a journey teleports there.
function syncBackgroundMenu(on) {
    if (on && !backgroundMenuUI) backgroundMenuUI = mountBackgroundMenu({getContext:context,announce,
        inJourney:()=>{const ctx=context();return Boolean(ctx.characterId!=null||ctx.groupId);},
        canTeleport:id=>worldWaypoints(context()).some(w=>w.location.id===id),
        currentLocation:()=>travelState(context()).location,
        teleport:id=>worldMapUI.teleport(id)});
    else if (!on && backgroundMenuUI) { backgroundMenuUI.dispose(); backgroundMenuUI = undefined; }
}
function schedule(textOnly = false) {
    if (!mounted) return;
    const isTextOnly = textOnly === true;
    if (!frame) {
        pendingTextOnly = isTextOnly;
        frame = requestAnimationFrame(() => {
            const fast = pendingTextOnly;
            frame = 0; pendingTextOnly = false;
            refresh({ passive: true, textOnly: fast });
        });
    } else if (!isTextOnly) {
        pendingTextOnly = false;
    }
}
function conflictText(prefs = preferences(), ctx = context()) {
    const settings = ctx.extensionSettings;
    const prome = settings['Prome-VN-Extension'];
    const issues = [];
    if (!prefs.nativeStaging && prome?.hideSheld) issues.push('Prome VN: turn off Hide Sheld to see dialogue and replies.');
    if (!prefs.nativeStaging && prome?.showOnlyLastMessage) issues.push('Prome VN: turn off Show Only Last Message to browse the full history.');
    if (settings['Guinevere-UI-Extension']?.enabled) issues.push('Guinevere is also replacing the interface. Turn off its replacement layout if controls overlap.');
    return issues.join(' ');
}
// A closed settings drawer is not worth painting. checkVisibility() also covers a collapsed SillyTavern drawer around it.
// The panel's drawer is open and on screen, not just its header.
function settingsShown() {
    const content = document.querySelector('#gi-settings .inline-drawer-content');
    return Boolean(content) && (content.checkVisibility ? content.checkVisibility() : content.getClientRects().length > 0);
}
function syncSettings(force=true, prefs = preferences(), ctx = context()) {
    const profiles=ctx.extensionSettings.connectionManager?.profiles || [];
    // A profile deleted in Connection Manager falls back to the main API rather than failing every time.
    if(prefs.choicesProfile&&profiles.length&&!profiles.some(p=>p.id===prefs.choicesProfile)){prefs.choicesProfile='';ctx.saveSettingsDebounced();}
    // The panel's inputs are painted only while it can be seen, or when a change was made on purpose (force).
    // Chat mutations and streaming call this every frame, and the panel is closed almost all of the time.
    if(!force&&!(settingsObserver?settingsVisible:settingsShown()))return;
    // Saved Connection Manager profiles that can answer a chat prompt, for the CG classifier and Teyvat Choices.
    const usable=profiles.filter(p=>{const api=ctx.CONNECT_API_MAP?.[p.api];return api ? api.selected==='openai'&&api.source || api.selected==='textgenerationwebui'&&api.type : Boolean(p.api);});
    const signature=JSON.stringify(usable.map(p=>[p.id,p.name,p.model,p.api]));
    for(const [selector,empty] of [['#gi-cg-profile','Choose a saved connection profile'],['#gi-choices-profile','Main API']]){
        const select=document.querySelector(selector);
        if(select&&select.dataset.profiles!==signature){select.replaceChildren(new Option(empty,''),...usable.map(p=>new Option(`${p.name || p.id}${p.model&&!String(p.name || '').includes(p.model)?' · '+p.model:''}`,p.id)));select.dataset.profiles=signature;}
    }
    document.querySelectorAll('#gi-settings [data-gi-setting]').forEach(input => {
        if(document.activeElement===input)return;
        const value = prefs[input.dataset.giSetting];
        if (input.type === 'checkbox') input.checked = value;
        else input.value = value;
    });
    paintFeatureSwitches(document.querySelector('#gi-settings'),prefs);
    paintRoleplayPrompts(ctx);
    document.querySelector('#gi-cg-profile-row')?.toggleAttribute('hidden', prefs.cgClassifier !== 'profile');
    document.querySelector('#gi-cg-reasoning-row')?.toggleAttribute('hidden', prefs.cgClassifier !== 'main');
    document.querySelector('#gi-choices-reasoning-row')?.toggleAttribute('hidden', Boolean(prefs.choicesProfile));
    document.querySelector('#gi-crowd-max-row')?.toggleAttribute('hidden', prefs.spriteCrowd !== 'recent');
    document.querySelector('#gi-frame-cap-custom-row')?.toggleAttribute('hidden', prefs.frameCap !== 'custom');
    // Auto names the level it chose and why, so the player can tell what their device was taken for.
    const auto = document.querySelector('#gi-graphics option[value="auto"]'), found = detectGraphics();
    if (auto) auto.textContent = `Auto (${GRAPHICS_LABELS[found.level]})`;
    const graphicsNote = document.querySelector('#gi-graphics-note');
    if (graphicsNote) graphicsNote.textContent = prefs.graphics === 'auto' ? `Auto chose ${GRAPHICS_LABELS[found.level]}: ${found.reason}.` : `Auto would choose ${GRAPHICS_LABELS[found.level]}: ${found.reason}.`;
    const scale = document.querySelector('#gi-text-scale-value');
    const scrim = document.querySelector('#gi-scrim-value');
    if (scale) scale.value = `${Math.round(prefs.textScale * 100)}%`;
    const speed = document.querySelector('#gi-reveal-speed-value');
    if (speed) speed.value = prefs.revealSpeed ? `${prefs.revealSpeed}/s` : 'Instant';
    if (scrim) scrim.value = `${Math.round(prefs.scrim * 100)}%`;
    for(const key of ['masterVolume','locationMusicVolume','voiceVolume','cgVolume','effectsVolume','uiSoundVolume']){const output=document.querySelector(`#gi-settings output[data-gi-volume="${key}"]`);if(output)output.value=`${Math.round(prefs[key]*100)}%`;}
    paintResets(document.querySelector('#gi-settings'),defaults);
}
function syncDialogueMetrics() {
    if (!mounted || !ui) return;
    const { navigation, next } = ui;
    const { active, history, classic, selected } = lastDialogueState;
    const chatEl = ui.chatEl?.isConnected ? ui.chatEl : document.querySelector('#chat');
    const chatHeight = ((active && !history) || classic) && chatEl ? chatEl.getBoundingClientRect().height : null;
    if (!navigation.hidden) {
        const arrow = next.getBoundingClientRect(), nav = navigation.getBoundingClientRect();
        const dialogue = (selected?.querySelector('.gi-page') || selected?.querySelector('.mes_block') || chatEl).getBoundingClientRect();
        const actionLeft = Math.max(arrow.right + 5, Math.min(innerWidth - 8, dialogue.right) - (arrow.width || 44));
        if (chatHeight !== null) setRootVar('--gi-dialogue-height', `${Math.round(chatHeight)}px`);
        setRootVar('--gi-stop-left', `${actionLeft}px`); setRootVar('--gi-stop-top', `${arrow.top}px`); setRootVar('--gi-action-size', `${arrow.height || 44}px`); setRootVar('--gi-action-width', `${arrow.width || 44}px`); setRootVar('--gi-action-left', `${actionLeft - nav.left}px`); setRootVar('--gi-attack-left', `${Math.max(8, dialogue.left) - nav.left}px`); setRootVar('--gi-action-top', `${arrow.top - nav.top}px`);
    } else if (chatHeight !== null) {
        setRootVar('--gi-dialogue-height', `${Math.round(chatHeight)}px`);
    }
    metricsMeasured = true;
}
function refresh({passive=false, syncPanel=!passive, textOnly=false}={}) {
    if (!mounted) return;
    const ownCtx = !frameCtx;
    const ctx = frameCtx || SillyTavern.getContext();
    if (ownCtx) frameCtx = ctx;
    try {
    const prefs = preferences(ctx);
    const stop = ui?.stopEl?.isConnected ? ui.stopEl : document.querySelector('#mes_stop');
    // Native Stop visibility is the source of truth, including pending or
    // non-streaming generation and events emitted by other extensions.
    const prevGenerating = generating;
    if (stop) generating = !stop.hidden && !stop.classList.contains('displayNone') && stop.style.display !== 'none' && getComputedStyle(stop).display !== 'none';
    if (textOnly && generating === prevGenerating && lastDialogueState.active && !lastDialogueState.history && !lastDialogueState.classic && !uiHidden() && !chatMesDirty && !chatEditDirty && !cachedEditing && lastSelectedEl?.isConnected && lastSelectedEl.getAttribute('mesid') === current && lastSelectedIdx >= 0 && lastSelectedIdx < cachedMes.length && cachedMes[lastSelectedIdx] === lastSelectedEl) {
        const selected = lastSelectedEl, index = lastSelectedIdx, list = cachedMes, selectedId = Number(current);
        const page = pageState(selected, prefs, ctx);
        const morePages = page.index < page.pages.length - 1;
        const shownPage = page.index;
        const narrated = Boolean(page.pages[shownPage]?.giNarration);
        const narrs = chatWith('gi-narration');
        if (narrs.length && (narrs.length > 1 || narrs[0] !== selected || !narrated)) {
            for (const el of Array.from(narrs)) if (el !== selected || !narrated) el.classList.remove('gi-narration');
        }
        if (narrated && !selected.classList.contains('gi-narration')) selected.classList.add('gi-narration');
        const guest = !narrated ? page.pages[shownPage]?.giGuest || '' : '';
        showGuestName(selected, guest);
        presentPage(selected, page, true, prefs, selected === list.at(-1));
        const bodyCl = document.body.classList;
        const reading = morePages || index < list.length - 1 || generating || reveal.revealing;
        if (bodyCl.contains('gi-reading') !== reading) bodyCl.toggle('gi-reading', reading);
        const inChat = ctx.characterId !== undefined && ctx.characterId !== null || Boolean(ctx.groupId);
        const feature = featureState(prefs, inChat);
        spriteUI?.sync({ on: Boolean(feature.stage), id: selectedId, page: shownPage, text: page.pages[shownPage]?.textContent || '', narration: narrated || Boolean(guest), guest: Boolean(guest), classifyPages: prefs.pageExpressions, enemyAction: page.pages[shownPage]?.giEnemyAction || 'neutral', complete: !generating || index < list.length - 1 || morePages, generating });
        stageEffects?.sync(Boolean(feature.scene), Boolean(reveal.revealing || generating));
        mediaUI?.sync({ on: Boolean(feature.cgs || feature.stage || feature.story), id: selectedId, page: shownPage, generating });
        const { position, previous, next, latest } = ui;
        setText(position, `${index + 1} / ${list.length}${page.pages.length > 1 ? ` · ${page.index + 1} / ${page.pages.length}` : ''}`);
        setAttr(position, 'aria-label', `Message ${index + 1} of ${list.length}, page ${page.index + 1} of ${page.pages.length}`);
        setDisabled(previous, index <= 0 && page.index <= 0);
        const prevTitle = page.index > 0 ? 'Previous dialogue page' : 'Previous message';
        if (previous.title !== prevTitle) previous.title = prevTitle;
        setAttr(previous, 'aria-label', prevTitle);
        setDisabled(next, index === list.length - 1 && !morePages && !reveal.revealing);
        const nextTitle = reveal.revealing ? 'Show the rest of this dialogue' : morePages ? 'Next dialogue page' : 'Next message';
        if (next.title !== nextTitle) next.title = nextTitle;
        setAttr(next, 'aria-label', nextTitle);
        setDisabled(latest, index === list.length - 1 && !morePages);
        if (generating) stopAuto();
        return;
    }
    const isEditingOrDeleting = editing(passive) || deleting();
    const inChat = ctx.characterId !== undefined && ctx.characterId !== null || Boolean(ctx.groupId);
    // The place and neutral roster exist before a quiet opening narration has
    // returned. Dialogue controls still wait for an actual rendered message.
    // Each feature set runs only while it is switched on (feature-switches.js). `world` here means a scene is
    // drawn in this chat (a place, sprites or Story view); with none of them the chat is SillyTavern's own.
    // Story view only decides how the messages are shown: as dialogue pages over the scene, or, off, as the
    // classic chat in a box over it.
    const feature = featureState(prefs, inChat), placed = feature.world;
    if(prefs.trustSystem!==trustTagsMasked){
        trustTagsMasked=prefs.trustSystem;
        if(trustTagsMasked)hideChatTrustTags();
        else restoreRenderedTrustTags(ui?.chatEl?.isConnected ? ui.chatEl : document.querySelector('#chat'));
    }
    const world = feature.scene, classic = world && !prefs.enabled;
    const list = world ? messages(prefs, ctx, { passive }) : [];
    if (!world || !feature.battles) for (const el of Array.from(chatWith('gi-combat-log'))) el.classList.remove('gi-combat-log');
    const sceneActive = prefs.enabled && world;
    const active = sceneActive && list.length > 0, live = world && list.length > 0;
    if (isEditingOrDeleting && active) { view.send('OPEN_REVIEW'); stopAuto(); }
    const history = inReview(), hidden = uiHidden(), menuOpen = menuIsOpen();
    let index = -1;
    if (current != null) {
        if (lastSelectedEl && lastSelectedIdx >= 0 && lastSelectedIdx < list.length && list[lastSelectedIdx] === lastSelectedEl && lastSelectedEl.getAttribute('mesid') === current) {
            index = lastSelectedIdx;
        } else {
            index = list.findIndex(el => el.getAttribute('mesid') === current);
        }
    }
    let selected = index >= 0 ? list[index] : undefined;
    let page = null;
    if (!selected) {
        index = list.length - 1;
        selected = list[index];
        current = selected?.getAttribute('mesid') ?? null;
    } else if (followLatest) {
        // A new message never pulls the reader away. Only what the player does (a message they send,
        // the narration of a gift they give) or the reply being regenerated moves the view on, once
        // the current message is on its last page and fully revealed. Replies and other narration
        // wait for Next (or Auto), even after they load.
        const lastEl = list.at(-1), latest = lastEl?.getAttribute('mesid') ?? null;
        if (latest !== current) {
            page = pageState(selected, prefs, ctx);
            const unread = page.index < page.pages.length - 1 || reveal.revealing;
            const newest = ctx.chat?.[Number(latest)];
            if (!unread && (regenerating || newest?.is_user || newest?.extra?.silly_teyvat_gift)) {
                current = latest;
                index = list.length - 1;
                selected = lastEl;
                page = null;
            }
        }
    }
    // The classic chat shows every message, so the stage follows the newest one.
    if (classic) {
        const lastEl = list.at(-1);
        if (lastEl !== selected) { index = list.length - 1; selected = lastEl; current = selected?.getAttribute('mesid') ?? null; page = null; }
    }
    lastSelectedEl = selected || null;
    lastSelectedIdx = index;
    const selectedId = selected ? Number(current) : -1;
    page ??= pageState(selected, prefs, ctx);
    const morePages = active && page.index < page.pages.length - 1;
    // The classic chat shows the whole message, so the stage takes its last page.
    const shownPage = classic ? Math.max(0, page.pages.length - 1) : page.index;
    const narrated = Boolean(page.pages[shownPage]?.giNarration);
    for (const el of Array.from(chatWith('gi-narration'))) if (el !== selected || !narrated || !active) el.classList.remove('gi-narration');
    if (active && narrated && !selected.classList.contains('gi-narration')) selected.classList.add('gi-narration');
    // Guest speakers: the name plate shows whoever the character is voicing (Oz, Ajaw) on their pages.
    const guest = live && !narrated ? page.pages[shownPage]?.giGuest || '' : '';
    showGuestName(selected, guest);
    presentPage(selected, page, active && !history, prefs, Boolean(selected) && selected === list.at(-1));
    for (const el of Array.from(chatWith('gi-current'))) if (el.parentElement?.id === 'chat' && (el !== selected || !active)) el.classList.remove('gi-current');
    if (active && selected && !selected.classList.contains('gi-current')) selected.classList.add('gi-current');
    // The welcome page is styled by this class rather than by #chat:has(> .welcomePanel): a :has() on #chat is re-checked on every text change in it, and re-styles every message with it.
    const hideTop = topIconsHidden(prefs);
    const bodyCl = document.body.classList;
    const wasClassic = bodyCl.contains('gi-classic');
    const toggleBody = (name, val) => { const b = Boolean(val); if (bodyCl.contains(name) !== b) bodyCl.toggle(name, b); };
    toggleBody('gi-welcome', prefs.shell && chatWith('welcomePanel').length > 0);
    toggleBody('gi-native-staging', prefs.nativeStaging);
    toggleBody('gi-sprite-idle', feature.stage && prefs.spriteIdle !== false);
    toggleBody('gi-hud-top-off', prefs.hud && hideTop);
    toggleBody('gi-enabled', true);
    toggleBody('gi-scene', sceneActive);
    toggleBody('gi-classic', classic);
    toggleBody('gi-history', active && history);
    toggleBody('gi-hidden', active && hidden);
    toggleBody('gi-compose', active && (composing || history));
    toggleBody('gi-generating', active && generating);
    toggleBody('gi-reading', active && (morePages || index < list.length - 1 || generating || reveal.revealing));
    // The box opens on the newest message, as SillyTavern's own chat does, with every avatar shown as its card.
    if (classic && !wasClassic) { cardArtUI?.refresh(); requestAnimationFrame(() => { const chat = ui?.chatEl?.isConnected ? ui.chatEl : document.querySelector('#chat'); if (chat) chat.scrollTop = chat.scrollHeight; }); }
    spriteUI?.sync({ on: Boolean(feature.stage && !history), id: selectedId, page: shownPage, text: page.pages[shownPage]?.textContent || '', narration: narrated || Boolean(guest), guest: Boolean(guest), classifyPages: prefs.pageExpressions, enemyAction:page.pages[shownPage]?.giEnemyAction || 'neutral', complete: !generating || index < list.length - 1 || morePages, generating });
    stageEffects?.sync(Boolean(world&&!history&&!hidden),Boolean(reveal.revealing||generating));
    mediaUI?.sync({on:Boolean(live && (feature.cgs || feature.stage || feature.story) && !history && !hidden),id:selectedId,page:shownPage,generating});
    syncBackgroundMenu(prefs.worldEnabled);
    backgroundUI?.sync({on:Boolean(placed&&!history),id:selectedId,generating:generating||openingHome});
    const placeNow=backgroundUI?.current;
    if(placeNow?.location?.id){if(placeNow.location.id!==lastPlaceId){if(lastPlaceId)holdTravelLoad(placeNow);backgroundMenuUI?.sync();lastPlaceId=placeNow.location.id;}}
    locationCastUI?.sync({on:Boolean(placed&&!openingHome),generating:generating||groupGenerating||combatUI?.busy||personaSession?.busy});
    worldMapUI?.sync({on:placed,show:Boolean(placed&&!history&&!hidden&&!menuOpen),location:backgroundUI?.current,loading:Boolean(loadingUI?.visible),generating});
    // Arriving at a Statue of The Seven offers the Traveler its element once the new place is on screen and nothing is busy.
    statueUI?.sync({on:placed,ready:Boolean(placed&&live&&!history&&!hidden&&!menuOpen&&!generating&&!groupGenerating&&!loadingUI?.visible&&!combatUI?.busy&&!combatUI?.engaged&&!locationCastUI?.busy&&!personaSession?.busy&&!worldMapUI?.busy&&!otherDialogOpen())});
    for (const el of uiActions('wardrobe')) setHidden(el, !prefs.wardrobe);
    for (const el of uiActions('persona')) setDisabled(el, !prefs.wardrobe);
    for (const el of uiActions('trust')) setHidden(el, !prefs.trustSystem);
    // A tile is offered only while its feature set is on.
    const canSearch = feature.battles;
    for (const el of uiActions('card-search')) setHidden(el, !canSearch);
    for (const el of uiActions('inventory')) setHidden(el, !prefs.battles);
    for (const el of uiActions('map')) setHidden(el, !prefs.worldEnabled);
    for (const el of uiActions('gallery')) setHidden(el, !prefs.cgEnabled);
    for (const action of ['auto', 'history', 'compose', 'hide']) for (const el of uiActions(action)) setHidden(el, !prefs.enabled);
    if (!prefs.battles) inventoryUI?.close?.();
    if (!canSearch && cardSearchUI?.isOpen) cardSearchUI.close();
    if (!prefs.wardrobe) wardrobeUI?.close();
    // Top-right SillyTavern icons: shown, hidden, or (Auto) hidden on phones for a clean layout.
    const personaIcon = personaMenuIcon(ctx);
    syncHudIcons(prefs.hud, personaIcon, hideTop, prefs.shell);
    for (const img of ui.personaImgs) { const src = drawerIcon('persona-management-button', personaIcon); if (img.src !== src) img.src = src; }
    if (menuOpen) paintProfile(prefs, ctx);
    combatUI?.sync({on:Boolean(feature.battles&&!openingHome),id:selectedId,generating:generating||groupGenerating||locationCastUI?.busy||personaSession?.busy,show:Boolean(feature.battles&&live&&!history&&!hidden),idle:!(morePages||active&&index<list.length-1||generating||reveal.revealing)});
    const disabledMembers=activeGroup(ctx)?.disabled_members;
    locationMusicUI?.sync({on:Boolean(placed&&!openingHome),manage:prefs.worldEnabled,viewed:placeNow?.location || null,combat:Boolean(placed&&feature.battles&&!openingHome&&(combatUI?.busy||combatUI?.engaged||activeEnemies(ctx).some(enemy=>!disabledMembers?.includes(enemy.avatar))))});
    soloChatUI?.sync({on:placed});
    choiceUI?.sync({ on: Boolean(feature.choices && !soloChatUI?.solo), generating:generating||groupGenerating||Boolean(combatUI?.busy)||Boolean(locationCastUI?.busy) });
    if(!feature.any)clearPromptOrder(ctx);
    setRootVar('--gi-text-scale', prefs.textScale);
    setRootVar('--gi-scrim-opacity', prefs.scrim);
    const { launcher, toolbar, storyTile, toggle, soloButton, reviewHeading, navigation, regenerateButton, position, previous, next, latest, autoBtn, historyBtn, composeBtn, hideBtn, hideLabelSpan, notice, noticeText } = ui;
    setAttr(launcher, 'aria-expanded', menuOpen);
    setAttr(launcher, 'aria-label', menuOpen ? 'Close Silly Teyvat menu' : 'Open Silly Teyvat menu');
    if (toolbar.classList.contains('gi-open') !== menuOpen) {
        toolbar.classList.toggle('gi-open', menuOpen); toolbar.inert = !menuOpen; setAttr(toolbar, 'aria-hidden', !menuOpen);
        document.body.classList.toggle('gi-menu-open', menuOpen);
        if (!menuOpen) paintNamecards(prefs, ctx);
    }
    setAttr(storyTile, 'aria-pressed', prefs.enabled); setAttr(storyTile, 'aria-label', prefs.enabled ? 'Story view: On' : 'Story view: Off');
    setAttr(toggle, 'aria-pressed', paimonOn(prefs));
    setAttr(toggle, 'aria-label', paimonOn(prefs) ? 'Silly Teyvat: On' : 'Silly Teyvat: Off');
    // Only a welcome page with no character or journey open can start a solo journey.
    setHidden(soloButton, inChat || !prefs.worldEnabled);
    setDisabled(soloButton, Boolean(personaSession?.busy));
    setDisabled(autoBtn, !active); setDisabled(historyBtn, !active); setDisabled(hideBtn, !active);
    setHidden(reviewHeading, !active || !history);
    setHidden(navigation, !active || history || hidden);
    const regeneration=regenerationState(ctx,{id:selectedId,generating,editing:isEditingOrDeleting,busy:regenerating});
    setHidden(regenerateButton, !active || history || hidden || generating || !regeneration.visible); setDisabled(regenerateButton, !regeneration.allowed);
    if (regenerateButton.title !== regeneration.reason) regenerateButton.title = regeneration.reason;
    setAttr(regenerateButton, 'aria-label', regeneration.reason);
    setText(position, `${index + 1} / ${list.length}${page.pages.length > 1 ? ` · ${page.index + 1} / ${page.pages.length}` : ''}`);
    setAttr(position, 'aria-label', `Message ${index + 1} of ${list.length}, page ${page.index + 1} of ${page.pages.length}`);
    setDisabled(previous, index <= 0 && page.index <= 0);
    const prevTitle = page.index > 0 ? 'Previous dialogue page' : 'Previous message';
    if (previous.title !== prevTitle) previous.title = prevTitle;
    setAttr(previous, 'aria-label', prevTitle);
    setDisabled(next, index === list.length - 1 && !morePages && !reveal.revealing);
    const nextTitle = reveal.revealing ? 'Show the rest of this dialogue' : morePages ? 'Next dialogue page' : 'Next message';
    if (next.title !== nextTitle) next.title = nextTitle;
    setAttr(next, 'aria-label', nextTitle);
    setDisabled(latest, index === list.length - 1 && !morePages);
    setAttr(autoBtn, 'aria-pressed', auto);
    setAttr(historyBtn, 'aria-pressed', history);
    setAttr(composeBtn, 'aria-pressed', composing);
    setAttr(hideBtn, 'aria-pressed', hidden);
    setAttr(composeBtn, 'aria-label', composing ? 'Hide chat box' : 'Show chat box');
    const hideLabel = hidden ? 'Show UI' : 'Hide UI';
    setAttr(hideBtn, 'aria-label', hideLabel);
    setText(hideLabelSpan, hideLabel);
    paintFullscreen();
    const conflict = conflictText(prefs, ctx);
    setHidden(notice, !conflict || conflict === dismissedNotice || hidden);
    setText(noticeText, conflict);
    syncSettings(syncPanel, prefs, ctx);
    lastDialogueState = { active, history, classic, selected };
    // Measure geometry when layout-relevant state changes; ResizeObserver keeps measurements
    // current during streaming without forcing a synchronous reflow on every appended word.
    const metricsKey = `${active?1:0}:${history?1:0}:${classic?1:0}:${navigation.hidden?1:0}:${current}:${innerWidth}x${innerHeight}`;
    if (!passive || !metricsMeasured || metricsKey !== lastMetricsKey) {
        lastMetricsKey = metricsKey;
        syncDialogueMetrics();
    }
    if (!active || history || hidden || generating) stopAuto();
    } finally { if (ownCtx) frameCtx = null; }
}
function paintProfile(prefs = preferences(), ctx = context()) {
    const img = document.querySelector('#gi-toolbar .gi-pm-avatar img');
    if (img) { const src = circularCharacterAvatar(ctx); if (img.getAttribute('src') !== src) img.src = src; }
    const name = document.querySelector('#gi-toolbar .gi-pm-name');
    if (name) name.textContent = personaCard(ctx)?.name || ctx.name1 || 'Traveler';
    const where = ctx.chatMetadata?.silly_teyvat_world?.location?.label || '';
    const who = ctx.groupId ? activeGroup(ctx)?.name : ctx.characters?.[ctx.characterId]?.name;
    const set = (selector, text) => { const node = document.querySelector(`#gi-toolbar ${selector}`); if (node) node.textContent = text || '—'; };
    set('.gi-pm-place', where); set('.gi-pm-with', who);
    // Adventure Rank: 25 EXP a message, 200 EXP a rank, capped at 60 as in the game.
    const exp = (ctx.chat?.length || 0) * 25, rank = Math.min(60, 1 + Math.floor(exp / 200)), into = rank === 60 ? 200 : exp % 200;
    set('.gi-pm-ar', String(rank));
    const bar = document.querySelector('#gi-toolbar .gi-pm-exp');
    if (bar) { bar.style.setProperty('--fill', String(into / 200)); bar.querySelector('small').textContent = `${into} / 200`; }
    const signature = document.querySelector('#gi-toolbar .gi-pm-signature');
    if (signature && document.activeElement !== signature) signature.value = prefs.signature;
    const card = chooseNamecard(prefs.namecard, ctx.groupId ? '' : who), art = document.querySelector('#gi-toolbar .gi-pm-namecard');
    if (art) { const src = namecardUrl(card); if (art.getAttribute('src') !== src) { if (src) art.src = src; else art.removeAttribute('src'); } art.title = card?.name || ''; }
    paintNamecards(prefs, ctx);
}
// The namecard picker: "Match companion" first, then every downloaded namecard.
function paintNamecards(prefs = preferences(), ctx = context()) {
    const box = document.querySelector('#gi-toolbar .gi-pm-namecards'), toolbar = document.querySelector('#gi-toolbar');
    if (!box) return;
    const picking = pickingNamecard();
    box.hidden = !picking; toolbar.classList.toggle('gi-pm-picking', picking);
    document.querySelectorAll('#gi-toolbar [data-gi-action="namecards"]').forEach(b => b.setAttribute('aria-expanded', String(picking)));
    if (!picking) return;
    const chosen = prefs.namecard, list = box.querySelector('.gi-pm-nc-list');
    const companion = chooseNamecard('', ctx.groupId ? '' : ctx.characters?.[ctx.characterId]?.name);
    // Built once the namecards have loaded. The first tile follows the companion of the open chat.
    if (list.childElementCount !== namecards().length + 1) {
        const options = [{ id: '', name: 'Match companion' }, ...namecards()];
        list.replaceChildren(...options.map(card => {
            const option = document.createElement('button');
            option.type = 'button'; option.dataset.giAction = 'namecard'; option.dataset.namecard = card.id; option.setAttribute('role', 'radio');
            option.innerHTML = '<img alt="" loading="lazy" draggable="false"><span></span>';
            if (card.file) option.querySelector('img').src = namecardUrl(card);
            option.querySelector('span').textContent = card.name; option.title = card.name;
            if (!card.id) option.classList.add('gi-pm-nc-auto');
            return option;
        }));
    }
    const auto = list.querySelector('.gi-pm-nc-auto img'), autoSrc = namecardUrl(companion);
    if (auto && auto.getAttribute('src') !== autoSrc) { if (autoSrc) auto.src = autoSrc; else auto.removeAttribute('src'); }
    for (const option of list.children) option.setAttribute('aria-checked', String(option.dataset.namecard === chosen));
}
// Tags and Official Art sets need the character list, which can load after this extension starts.
async function prepareCardData() {
    const ctx=context(),version=mountVersion;
    if(!ctx.characters?.length||!anyFeatureOn(preferences()))return;
    await loadCharacterOwnership(ctx);
    if(!mounted||version!==mountVersion||!anyFeatureOn(preferences()))return;
    syncPersonaSettings(ctx);
    cardArtUI?.refresh();
    try { await registerGenshinTags(ctx); } catch (error) { console.warn('[Silly Teyvat] Genshin tag', error); }
    try { await registerOfficialArt(ctx); } catch (error) { console.warn('[Silly Teyvat] Official Art', error); }
}
// Story view changes only how the chat is shown. The scene, map, HUD and battles stay as they are.
function setEnabled(value) {
    preferences().enabled = value;
    view.send('RESET');
    composing = preferences().composer;
    followLatest = true;
    stopAuto();
    context().saveSettingsDebounced();
    refresh();
    announce(value ? 'Story view on.' : 'Story view off. Classic chat shown.');
}
// The Paimon menu switch flips every set linked to it in Settings → Features. Each setting goes
// through the panel's own change handling, as if switched there; Story view does so through setEnabled.
function togglePaimon() {
    const prefs = preferences(), keys = paimonKeys(prefs);
    if (!keys.length) { announce('No features are linked to this switch. Link them in Silly Teyvat settings → Features.'); return; }
    const on = !paimonOn(prefs), missing = setSettings(document.querySelector('#gi-settings'), paimonValues(prefs, on), prefs);
    for (const [key, value] of Object.entries(missing)) { if (key === 'enabled') setEnabled(value); else prefs[key] = value; }
    context().saveSettingsDebounced(); refresh();
    if (!keys.includes('enabled')) announce(on ? 'Silly Teyvat features on.' : 'Silly Teyvat features off.');
}
function selectMessage(index, pageIndex = 0) {
    const list = messages();
    const selected = list[Math.min(list.length - 1, Math.max(0, index))];
    if (!selected) return;
    current = selected.getAttribute('mesid');
    followLatest = index >= list.length - 1;
    const page = pageState(selected);
    visit++;
    page.index = pageIndex < 0 ? Math.max(0, page.pages.length - 1) : Math.max(0, Math.min(pageIndex, page.pages.length - 1));
    refresh();
    const text = selected.querySelector('.mes_text');
    if (text) text.scrollTop = 0;
    announcePage(selected);
}
// A teleport moves the story on, however much was still unread. Earlier messages stay a step back.
function jumpToArrival() {
    if (!context().chat?.at(-1)?.extra?.silly_teyvat_travel) return;
    stopAuto(); reveal.finish(); selectMessage(messages().length - 1);
}
function retreat() {
    if (!view.is('reading')) return;
    const list = messages();
    const index = list.findIndex(el => el.getAttribute('mesid') === current);
    const page = pageState(list[index]);
    if (page.index > 0) { visit++; page.index--; refresh(); announcePage(list[index]); }
    else if (index > 0) selectMessage(index - 1, -1);
}
function advance() {
    if (!view.is('reading')) return false;
    if (reveal.finish()) { refresh(); return true; }
    const list = messages();
    const index = list.findIndex(el => el.getAttribute('mesid') === current);
    const page = pageState(list[index]);
    if (page.index < page.pages.length - 1) {
        visit++; page.index++;
        refresh();
        announcePage(list[index]);
        return true;
    }
    if (index < list.length - 1) { selectMessage(index + 1); return true; }
    stopAuto();
    refresh();
    announce('You have reached the latest message. Use Reply to write a response.');
    return false;
}
function queueAuto() {
    clearTimeout(timer);
    if (!auto) return;
    if (reveal.revealing) { timer = setTimeout(queueAuto, 150); return; }
    const selected = document.querySelector('#chat .gi-current');
    const page = pageState(selected);
    const text = page.pages[page.index];
    const delay = Math.min(20000, Math.max(4000, (text?.textContent.length || 0) * 45));
    timer = setTimeout(() => {
        // A Quick Reply may send or run a script. Never activate it automatically.
        const choices = [...document.querySelectorAll('#gi-choices .gi-choice, #qr--bar .qr--button, .gi-current .suggested_reply')]
            .some(el => el.getClientRects().length > 0);
        if (choices || generating || !advance()) { stopAuto(); refresh(); return; }
        queueAuto();
    }, delay);
}
// With no chat open, the map opens without starting a journey, so a saved one can be resumed first. The map
// then offers "Start journey here" on each waypoint (startSoloJourney below).
async function openWorldMap(options){if(!noChatOpen(context()))await personaSession?.ensureJourney();worldMapUI?.open(options);}
// The journey is saved and opened before CHAT_CHANGED takes its own hold, so cover the welcome page from the
// click, showing the place the journey begins. Resolves true once the new journey is the open chat.
async function startSoloJourney(locationId=''){
    if(!personaSession)throw new Error('Silly Teyvat is still loading. Try again in a moment.');
    const release=loadingUI?.hold(loadingPlace(context(),personaCard(context())?.avatar,locationId));
    try{await personaSession.flush({startJourney:true,startAt:locationId});}finally{release?.();}
    return !noChatOpen(context());
}
// A journey begun on the world map with a character who lives at that waypoint: a new chat with them. CHAT_CREATED
// (below) opens it on one of their greetings set there and starts it at that waypoint. Selecting the card opens its
// last chat first; a card with no chats gets its new one then, so no second chat is made for it.
let pendingStart=null,chatsCreated=0;
async function startCharacterJourney(avatar,locationId){
    const ctx=context(),id=cardPosition(ctx,avatar);
    if(id<0)throw new Error('This character card is no longer installed.');
    const script=await import('/script.js');
    if(script.isGenerating()||script.isChatSaving)throw new Error('Wait for the current chat operation to finish before starting a journey.');
    const release=loadingUI?.hold(loadingPlace(ctx,avatar,locationId));
    pendingStart={avatar,locationId};
    try{
        const created=chatsCreated;
        await script.selectCharacterById(id);
        if(context().characters?.[context().characterId]?.avatar!==avatar)return false;
        if(chatsCreated===created)await script.doNewChat();
        return context().characters?.[context().characterId]?.avatar===avatar;
    }finally{pendingStart=null;release?.();}
}
function toggleHistory() {
    if (inReview() && (editing() || deleting())) { announce('Finish or cancel message editing or deletion before closing Dialogue Review.'); return; }
    visit++;
    view.send('REVIEW');
    stopAuto();
    refresh();
    cardArtUI?.refresh();
    if (inReview()) {
        document.querySelector('#chat .gi-current')?.scrollIntoView({ block: 'center' });
        document.querySelector('#gi-review-heading button')?.focus();
    } else document.querySelector('#gi-toolbar [data-gi-action="history"]')?.focus();
}
// The Paimon menu's Full Screen tile follows the page's state, including Esc or the browser's own exit.
function paintFullscreen() {
    const tile = ui?.fullscreenTile || document.querySelector('#gi-toolbar [data-gi-action="fullscreen"]');
    if (!tile) return;
    // The tile keeps its short name (the longer one would wrap) and shows the state with its icon.
    // Opened from the Home Screen, the game already fills it and there is nothing to leave.
    setHidden(tile, fullscreen.standalone());
    const on = fullscreen.active(), label = on ? 'Exit Full Screen' : 'Full Screen';
    setAttr(tile, 'aria-pressed', on); setAttr(tile, 'aria-label', label);
    const title = fullscreen.supported() ? label : fullscreen.hint();
    if (tile.title !== title) tile.title = title;
    const icon = ui?.fullscreenIcon || tile.querySelector('img'), src = FULLSCREEN_ICONS[on ? 'exit' : 'enter'];
    if (icon.getAttribute('src') !== src) icon.src = src;
}
function toggleFullscreen() {
    if (!fullscreen.supported()) { const text = fullscreen.hint(); announce(text); globalThis.toastr?.info?.(text, 'Silly Teyvat'); return; }
    // The menu closes first so the game is what fills the screen.
    menu.send('CLOSE'); refresh();
    void fullscreen.toggle();
}
function handleAction(event) {
    if (menuIsOpen() && !event.target.closest('#gi-launcher, #gi-toolbar')) { menu.send('CLOSE'); schedule(); }
    const target = event.target.closest('[data-gi-action]');
    if (!target) {
        if (!preferences().enabled || !view.is('reading') || !event.target.closest('#chat .gi-current') && event.target.id !== 'chat' || event.target.closest('a, button, input, textarea, video, audio') || getSelection()?.toString()) return;
        stopAuto();
        if (reveal.finish()) refresh();
        else if (preferences().tapAdvance) advance();
        return;
    }
    const action = target.dataset.giAction;
    switch (action) {
        case 'menu': menu.send(uiHidden() ? 'OPEN' : 'TOGGLE'); if (menuIsOpen()) view.send('SHOW'); refresh({syncPanel:false}); if (menuIsOpen()) document.querySelector('#gi-toolbar .gi-pm-switch')?.focus({ preventScroll: true }); break;
        case 'namecards':
            menu.send('NAMECARDS'); paintNamecards();
            if (pickingNamecard()) (document.querySelector('#gi-toolbar .gi-pm-nc-list [aria-checked="true"]') || document.querySelector('#gi-toolbar .gi-pm-nc-list button'))?.focus({ preventScroll: true });
            break;
        case 'namecard': preferences().namecard = target.dataset.namecard || ''; context().saveSettingsDebounced(); paintProfile(); announce(`Namecard: ${target.title}.`); break;
        case 'st-drawer': menu.send('CLOSE'); refresh({syncPanel:false}); document.querySelector(`#${CSS.escape(target.dataset.drawer)} > .drawer-toggle`)?.click(); break;
        case 'persona': if(!preferences().wardrobe)break;menu.send('CLOSE');refresh({syncPanel:false});wardrobeUI?.open({persona:true}).catch(fail);break;
        case 'map': menu.send('CLOSE'); refresh({syncPanel:false}); void openWorldMap().catch(fail); break;
        case 'toggle': togglePaimon(); break;
        case 'story': setEnabled(!preferences().enabled); syncSettings(); break;
        case 'paimon-link': linkPaimon(preferences(),target.dataset.group,target.getAttribute('aria-pressed')!=='true'); context().saveSettingsDebounced(); refresh(); break;
        case 'solo-journey': {
            // The journey is saved and opened before CHAT_CHANGED takes its own hold, so cover the
            // welcome page from the click, showing the place the journey begins.
            menu.send('CLOSE'); refresh({syncPanel:false});
            void startSoloJourney().catch(fail);
            break;
        }
        case 'history': toggleHistory(); break;
        case 'fullscreen': toggleFullscreen(); break;
        case 'hide': view.send('HIDE'); if (uiHidden()) menu.send('CLOSE'); stopAuto(); refresh({syncPanel:false}); break;
        case 'compose':
            composing = !composing; preferences().composer = composing; context().saveSettingsDebounced(); view.send('SHOW'); stopAuto(); refresh();
            if (composing) document.querySelector('#send_textarea')?.focus();
            break;
        case 'regenerate': void regenerateCurrent(); break;
        case 'previous': stopAuto(); retreat(); break;
        case 'next': stopAuto(); advance(); break;
        case 'latest': stopAuto(); selectMessage(messages().length - 1, -1); break;
        case 'auto':
            auto = !auto;
            if (auto) queueAuto(); else stopAuto();
            refresh({syncPanel:false});
            break;
        case 'dismiss': dismissedNotice = conflictText(); refresh({syncPanel:false}); break;
        case 'settings-tab': {
            const tab = target.dataset.tab;
            clearSettingsSearch(document.querySelector('#gi-settings'));
            document.querySelectorAll('#gi-settings .gi-set-tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
            document.querySelectorAll('#gi-settings .gi-set-page').forEach(page => {
                page.hidden = page.dataset.page !== tab;
                // Only a tab change slides the page in, not the drawer opening (which would run both at once).
                page.classList.remove('gi-set-enter');
                if (!page.hidden) { void page.offsetWidth; page.classList.add('gi-set-enter'); }
            });
            break;
        }
        case 'settings-reset': {
            const count = resetSection(document.querySelector('#gi-settings'), target, defaults);
            announce(`${target.getAttribute('aria-label').replace(/^Reset /, '')}: ${count} ${count === 1 ? 'setting' : 'settings'} reset.`);
            syncSettings();
            break;
        }
        case 'wardrobe': menu.send('CLOSE'); refresh({syncPanel:false}); wardrobeUI?.open().catch(fail); break;
        case 'inventory': menu.send('CLOSE'); refresh({syncPanel:false}); inventoryUI?.open(); break;
        case 'trust': menu.send('CLOSE'); refresh({syncPanel:false}); trustUI?.open(); break;
        case 'card-search': menu.send('CLOSE'); refresh({syncPanel:false}); cardSearchUI?.open(); break;
        case 'gallery': menu.send('CLOSE'); refresh({syncPanel:false}); mediaUI?.openGallery(); break;
        case 'share-extension': void shareUI?.exportExtension(); break;
        case 'share-export': void shareUI?.exportGameData(); break;
        case 'share-import': shareUI?.chooseImport(); break;
        case 'share-cancel': shareUI?.cancel(); break;
        case 'share-game-data': void shareUI?.checkGameData(); break;
        case 'share-restore': void shareUI?.restoreSillyTavern(); break;
        case 'audio-unlock': mediaUI?.unlockAudio().then(()=>announce('Sprite audio enabled on this device.')).catch(()=>fail(new Error('Audio is blocked by this browser. Check its sound permissions.'))); break;
        case 'settings':
            menu.send('CLOSE'); refresh();
            if (!document.querySelector('#rm_extensions_block') || document.querySelector('#rm_extensions_block').classList.contains('closedDrawer')) {
                document.querySelector('#extensions-settings-button .drawer-toggle')?.click();
            }
            if (document.querySelector('#gi-settings .inline-drawer-content') && getComputedStyle(document.querySelector('#gi-settings .inline-drawer-content')).display === 'none') {
                document.querySelector('#gi-settings .inline-drawer-toggle')?.click();
            }
            document.querySelector('#gi-settings')?.scrollIntoView({ block: 'center' });
            break;
    }
}
function giftCard(id,avatar){
    giveGift(context,{id,avatar,onGiven:({card,change})=>{if(change)trustUI?.toast(card.name,change);inventoryUI?.refresh();schedule();}})
        .catch(error=>{console.warn('[Silly Teyvat] Gift',error);announce(error.message);globalThis.toastr?.error?.(error.message,'Silly Teyvat');})
        .finally(schedule);
}
async function regenerateCurrent(){
    const ctx=context(),state=regenerationState(ctx,{id:current==null?-1:Number(current),generating,editing:editing()||deleting(),busy:regenerating});
    if(!state.allowed){announce(state.reason);return;}
    regenerating=true;stopAuto();followLatest=true;view.send('SHOW');visit++;reveal.reset();
    const selected=messages().find(el=>el.getAttribute('mesid')===current);const page=pageState(selected);page.index=0;
    refresh();announce('Regenerating this character’s reply.');
    try{await regenerateReply(ctx,state,context);}catch(error){console.warn('[Silly Teyvat] Regeneration unavailable',error);fail(error?.message?error:new Error('Could not regenerate this reply.'));}
    finally{regenerating=false;schedule();}
}
function handleKey(event) {
    if (event.key === 'Escape' && pickingNamecard()) { event.preventDefault(); menu.send('BACK'); paintNamecards(); document.querySelector('#gi-toolbar .gi-pm-edit')?.focus(); return; }
    if (event.key === 'Escape' && menuIsOpen()) { event.preventDefault(); menu.send('CLOSE'); refresh(); document.querySelector('#gi-launcher').focus(); return; }
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyG') {
        // On a Mac, Option+G types a character (© on a US layout); let a text box have it.
        const typed = event.key.length === 1 && event.key.toLowerCase() !== 'g';
        if (!(typed && event.target.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]'))) { event.preventDefault(); togglePaimon(); return; }
    }
    if (!preferences().enabled || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    // Let native popups, editors and text boxes handle their own keys.
    if (document.querySelector('dialog[open], .popup.dlg')) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
    if (event.target.closest('.gi-page') && ['Enter', ' '].includes(event.key)) {
        event.preventDefault(); stopAuto();
        if (reveal.finish()) refresh();
        else if (preferences().tapAdvance) advance();
        return;
    }
    if (event.key === 'Escape' && !view.is('reading')) {
        event.preventDefault();
        if (uiHidden()) { view.send('SHOW'); refresh(); document.querySelector('#gi-toolbar [data-gi-action="hide"]')?.focus(); }
        else toggleHistory();
    } else if (event.target.closest('#gi-navigation, #gi-toolbar') && /^Arrow(Left|Right)$/.test(event.key)) {
        event.preventDefault();
        stopAuto();
        if (event.key === 'ArrowLeft') retreat();
        else advance();
    }
}
function subscribe(key, handler) {
    const { eventSource, eventTypes, event_types } = context();
    const type = (eventTypes || event_types)[key];
    if (!type) return;
    eventSource.on(type, handler);
    subscriptions.push([eventSource, type, handler]);
}

// With Silly Teyvat switched off, only its settings panel is drawn, so it can be switched back on.
async function mountDormant(version){
    try{
        const html=await context().renderExtensionTemplateAsync(FOLDER,'settings');
        if(!mounted||version!==mountVersion)return;
        document.querySelector('#extensions_settings2').insertAdjacentHTML('beforeend',html);
    }catch(error){console.warn('[Silly Teyvat] Settings panel unavailable',error);return;}
    const panel=document.querySelector('#gi-settings');renderFeatureSwitches(panel);paintFeatureSwitches(panel,preferences());
    document.addEventListener('change',masterChanged,{signal:abort.signal});
}
function masterChanged(event){
    if(event.target.matches?.('#gi-settings [data-gi-master]'))void setMaster(event.target.checked);
}
async function setMaster(on){
    const content=document.querySelector('#gi-settings .inline-drawer-content'),open=content&&getComputedStyle(content).display!=='none';
    preferences().master=on;context().saveSettingsDebounced();
    dispose();
    try{await initialize(mountOptions);}catch(error){console.error('[Silly Teyvat]',error);}
    // The panel was drawn afresh; keep it open where the switch was.
    const panel=document.querySelector('#gi-settings');
    if(open&&panel){panel.querySelector('.inline-drawer-content').style.display='block';panel.querySelector('.inline-drawer-icon')?.classList.replace('fa-circle-chevron-down','fa-circle-chevron-up');panel.querySelector('.inline-drawer-icon')?.classList.replace('down','up');panel.querySelector('[data-gi-master]')?.focus();}
    globalThis.toastr?.info?.(on?'Silly Teyvat is on.':'Silly Teyvat is off. SillyTavern is running without it.','Silly Teyvat');
}
let mountOptions = {};
export async function initialize(options = {}) {
    if (mounted) return;
    if (!document.querySelector('#chat') || !document.querySelector('#extensions_settings2')) return;
    mountOptions = options;
    mounted = true;
    const version = ++mountVersion;
    abort = new AbortController();
    try { await mount(options, version); }
    catch (error) {
        if (version === mountVersion) dispose();
        throw error;
    }
}

async function mount(options, version) {
    const { choicesAdapter, spriteAdapter, wardrobeAdapter, personaAdapter, personaSessionAdapter, soloAdapter, mediaAdapter, castAdapter, combatAdapter, diceAdapter, journeyAdapter=createJourneyLibraryAdapter(), sound } = options;
    const worldCurrent=()=>mounted&&version===mountVersion&&preferences().worldEnabled;
    const loadPersona=async()=>{
        const ctx=context();freshenTwinPersonas(ctx);await loadPersonaSupport(ctx);
        if(mounted&&version===mountVersion&&anyFeatureOn(preferences()))syncPersonaSettings(context());
    };
    repairGroupTrimming(context());
    // Inspect the stored switch without filling defaults: that would make a fresh install
    // look configured already and prevent applyPackagedSettings from loading the game defaults.
    if (context().extensionSettings[KEY]?.master === false) { await mountDormant(version); return; }
    try{await applyPackagedSettings(context(),{loadRelease});}catch(error){console.warn('[Silly Teyvat] Packaged settings',error);}
    if(!mounted||version!==mountVersion)return;
    if(migrateCGDisplay(mediaSettings(context())))context().saveSettingsDebounced();
    // 1.73: per-sprite settings are keyed by name, not file extension, so sprites can be converted to WebP.
    // Kept because tester packages made before 1.73 can still be imported.
    if(normalizeSpriteKeys(mediaSettings(context())))context().saveSettingsDebounced();
    if(anyFeatureOn(preferences())){
        await Promise.all([loadPersona(), loadCharacterProperties()]);
    } else {
        await loadCharacterProperties();
    }
    if(!mounted||version!==mountVersion)return;
    composing = preferences().composer;
    const opening=context();if(preferences().worldEnabled&&!inPartyChat(opening)&&opening.characters?.[opening.characterId])beginOpeningScene(opening,opening.characters[opening.characterId].avatar,opening.chatMetadata?.silly_teyvat_world?.location?.id);
    const host = document.createElement('div');
    host.id = 'gi-root';
    host.innerHTML = `<button id="gi-launcher" type="button" data-gi-action="menu" aria-controls="gi-toolbar" aria-expanded="false"><img src="${iconAsset('Silly Teyvat')}" alt="" aria-hidden="true"></button>
        <div id="gi-menu-scrim" aria-hidden="true"></div>
        <nav id="gi-toolbar" class="gi-paimon" aria-label="Paimon menu" inert aria-hidden="true">
            <div class="gi-pm-rail">${menuButton('menu', 'Close menu', 'back')}${menuButton('settings', 'Settings')}<span class="gi-pm-version" title="Silly Teyvat version"></span></div>
            <div class="gi-pm-main">
                <header class="gi-pm-card">
                    <img class="gi-pm-namecard" alt="" draggable="false">
                    <div class="gi-pm-who"><button type="button" class="gi-pm-avatar" data-gi-action="persona" aria-label="Character Customization" title="Customize your persona"><img alt=""></button></div>
                    <div class="gi-pm-id">
                        <strong class="gi-pm-name"></strong>
                        <input class="gi-pm-signature" type="text" maxlength="60" placeholder="Set a signature…" aria-label="Signature" autocomplete="off" spellcheck="false">
                        <dl class="gi-pm-stats">
                            <div class="gi-pm-rank" title="Rises with the messages in this chat"><dt>Adventure Rank</dt><dd class="gi-pm-ar"></dd><span class="gi-pm-exp"><i></i><small></small></span></div>
                            <div><dt>Location</dt><dd class="gi-pm-place"></dd></div>
                            <div><dt>Companion</dt><dd class="gi-pm-with"></dd></div>
                        </dl>
                    </div>
                    <button type="button" class="gi-pm-edit" data-gi-action="namecards" aria-label="Change namecard" title="Change namecard" aria-expanded="false" aria-controls="gi-pm-namecards">${svg('edit')}</button>
                </header>
                <button type="button" class="gi-pm-switch" data-gi-action="toggle" aria-pressed="false" aria-label="Silly Teyvat"><span>Silly Teyvat</span><i aria-hidden="true"></i></button>
                <button type="button" class="gi-pm-switch gi-pm-solo" data-gi-action="solo-journey" hidden><span>Start solo journey</span></button>
                <section id="gi-pm-namecards" class="gi-pm-namecards" aria-label="Namecards" hidden><header><h3>Namecard</h3>${menuButton('namecards', 'Done', 'close')}</header><div class="gi-pm-nc-list" role="radiogroup" aria-label="Choose a namecard"></div></section>
                <div class="gi-pm-grid">${menuButton('auto', 'Auto')}${menuButton('history', 'Review', 'book')}${menuButton('wardrobe', 'Characters')}${menuButton('inventory', 'Inventory', 'bag')}${questButton()}${trustButton()}${menuButton('map', 'Map')}${menuButton('gallery', 'Gallery', 'cg')}${menuButton('compose', 'Chat Box')}${menuButton('hide', 'Hide UI')}${fullscreenButton()}${storyButton()}</div>
                <section class="gi-pm-tavern" aria-label="SillyTavern"><h3>SillyTavern</h3><div class="gi-pm-grid">${ST_DRAWERS.map(([id, label]) => `<button type="button" data-gi-action="st-drawer" data-drawer="${id}" aria-label="${label}"><img src="${drawerIcon(id)}" alt="" aria-hidden="true" draggable="false" loading="lazy" decoding="async"${id === 'persona-management-button' ? ' data-persona' : ''}><span>${label}</span></button>`).join('')}</div></section>
            </div>
        </nav>
        <header id="gi-review-heading" hidden><h2>${svg('history')} Dialogue Review</h2>${button('history', 'Close review', 'close')}</header>
        <nav id="gi-navigation" aria-label="Read existing dialogue" hidden>${button('previous', 'Previous message')}<span id="gi-position"></span>${button('latest', 'Latest message')}${button('next', 'Next message')}<button id="gi-regenerate" type="button" data-gi-action="regenerate" aria-label="Regenerate this character’s reply" hidden>${svg('regenerate')}</button></nav>
        <aside id="gi-notice" role="note" hidden><p></p>${button('dismiss', 'Dismiss notice', 'close')}</aside>
        <div id="gi-status" class="gi-sr-only" role="status" aria-live="polite" aria-atomic="true"></div>`;
    document.body.append(host);
    const toolbar = host.querySelector('#gi-toolbar'), navigation = host.querySelector('#gi-navigation'), hideBtn = toolbar.querySelector('[data-gi-action="hide"]'), notice = host.querySelector('#gi-notice'), fullscreenTile = toolbar.querySelector('[data-gi-action="fullscreen"]');
    ui = {
        launcher: host.querySelector('#gi-launcher'), toolbar,
        storyTile: toolbar.querySelector('[data-gi-action="story"]'), toggle: toolbar.querySelector('[data-gi-action="toggle"]'),
        soloButton: toolbar.querySelector('[data-gi-action="solo-journey"]'),
        autoBtn: toolbar.querySelector('[data-gi-action="auto"]'), historyBtn: toolbar.querySelector('[data-gi-action="history"]'),
        composeBtn: toolbar.querySelector('[data-gi-action="compose"]'), hideBtn, hideLabelSpan: hideBtn.querySelector('span'),
        fullscreenTile, fullscreenIcon: fullscreenTile?.querySelector('img') || null,
        personaImgs: [...toolbar.querySelectorAll('.gi-pm-tavern img[data-persona]')],
        reviewHeading: host.querySelector('#gi-review-heading'), navigation,
        regenerateButton: navigation.querySelector('#gi-regenerate'), position: navigation.querySelector('#gi-position'),
        previous: navigation.querySelector('[data-gi-action="previous"]'), next: navigation.querySelector('[data-gi-action="next"]'),
        latest: navigation.querySelector('[data-gi-action="latest"]'),
        notice, noticeText: notice.querySelector('p'),
        chatEl: document.querySelector('#chat'), stopEl: document.querySelector('#mes_stop'),
        delPanel: document.querySelector('#dialogue_del_mes'), statusEl: host.querySelector('#gi-status'),
    };
    actionCache.clear();
    personaSession=createPersonaSession({getContext:context,adapter:personaSessionAdapter,announce,onChange:()=>{void spriteUI?.refreshPresentation().catch(error=>console.warn('[Silly Teyvat] Persona stage',error));schedule();}});
    soloChatUI=mountSoloChat({getContext:context,identity:personaSession,adapter:soloAdapter,announce,onChange:schedule});
    host.querySelector('.gi-pm-signature').addEventListener('change', event => { preferences().signature = event.target.value.trim().slice(0, 60); context().saveSettingsDebounced(); }, { signal: abort.signal });
    const manifest = fetch(new URL('manifest.json', import.meta.url)).then(r => r.json());
    manifest.then(m => { host.querySelector('.gi-pm-version').textContent = m.version || ''; }).catch(() => {});
    characterAvatarsReady.then(()=>{if(mounted&&menuIsOpen())paintProfile();});
    namecardsReady.then(() => { if (menuIsOpen()) paintProfile(); });
    stageEffects=mountStageEffects({host,getContext:context});
    if(preferences().cardArt)cardArtUI=mountCardArt({getContext:context});
    loadingUI=createLoadingScreen({isReady:stageReady,onChange:schedule});
    keyboardFrame=createKeyboardFrame({onChange:()=>{spriteUI?.relayout();schedule();}});
    backgroundUI=mountBackgrounds({host,getContext:context,onChange:schedule});
    locationCastUI=mountLocationCast({host,getContext:context,adapter:castAdapter,announce,onChange:event=>{
        if(followLatest&&(event.added||event.removed))void spriteUI?.refreshPresentation().catch(error=>console.warn('[Silly Teyvat] Travel stage',error));
        schedule();
    }});
    locationMusicUI=mountLocationMusic({host,getContext:context,adapter:mediaAdapter,announce,onChange:schedule});
    worldMapUI=mountWorldMap({host,getContext:context,adapter:mediaAdapter,announce,
        openMusic:id=>locationMusicUI.openLocation(id),openMusicLibrary:()=>locationMusicUI.openLibrary(),openCardSearch:()=>cardSearchUI?.open(),
        openJourney:id=>journeyAdapter.open(id),startJourney:(id,avatar)=>avatar?startCharacterJourney(avatar,id):startSoloJourney(id),
        prepareTeleport:location=>locationCastUI.prepareTeleport(location),commitTeleport:plan=>locationCastUI.commitTeleport(plan),onTeleport:jumpToArrival,retryCast:()=>locationCastUI.retry(),
        openStatue:location=>statueUI?.open(location),
        onChange:schedule});
    statueUI=mountStatueResonance({host,getContext:context,announce,onChange:schedule});
    syncBackgroundMenu(preferences().worldEnabled);
    mediaUI = mountSceneMedia({host,getContext:context,adapter:mediaAdapter,sound,announce});
    spriteUI = mountPageSprites({ host, getContext: context, adapter: spriteAdapter, isDefeated: defeatedHere, announce, renderMessage: id => document.querySelector(`#chat > .mes[mesid="${id}"] .mes_text`), onAppearance:event=>mediaUI?.appearance(event) });
    wardrobeUI = mountWardrobe({ host, getContext: context, adapter: wardrobeAdapter, personaAdapter, mediaAdapter, previewAudio:files=>mediaUI.previewAudio(files), previewCG:cg=>mediaUI.previewCG(cg), onMediaChange:(options={})=>{if(options.reclassify)mediaUI.reclassifyCurrent();else mediaUI.refresh();schedule();}, onChange: async (character,options) => { if(options?.classification){schedule();return;}
        if(options?.presentation)await spriteUI?.refreshPresentation();else await spriteUI?.refreshSprite(character,options);schedule(); } });
    combatUI=mountCombat({host,getContext:context,adapter:combatAdapter,diceAdapter,announce,onChange:event=>{inventoryUI?.refresh();if(event?.transformed)locationMusicUI?.formChanged(event.transformed.form);if(event?.roundSettled)locationMusicUI?.roundSettled();if(event?.hit)spriteUI?.hit(event.hit);if(event?.hurt)spriteUI?.hurt(event.hurt);if(event?.healed)spriteUI?.heal(event.healed);if(event?.slain)spriteUI?.defeat(event.defeated);if(event?.defeated)locationCastUI?.retry();if(event?.removed)void spriteUI?.refreshPresentation().catch(error=>console.warn('[Silly Teyvat] Party stage',error));schedule();}});
    choiceUI = mountChoices({ host, getContext: context, adapter: choicesAdapter, announce });
    // Members fed from the Inventory glow on the stage once the bag closes and the scene is visible again.
    const fed = new Set();
    trustUI = mountTrust({ host, getContext: context, announce });
    cardSearchUI = mountCardSearch({ host, getContext: context, announce, onChange: schedule });
    inventoryUI = mountInventory({ host, getContext: context, announce, onEat: ({ avatar }) => { fed.add(avatar); schedule(); }, onClose: () => { for (const avatar of fed) spriteUI?.heal(avatar); fed.clear(); },
        gift: { people: ctx => trustEnabled(ctx) ? presentCharacters(ctx).map(avatar => cardByAvatar(ctx, avatar)).filter(Boolean) : null, give: (id, avatar) => giftCard(id, avatar) } });
    try {
        const html = await context().renderExtensionTemplateAsync(FOLDER, 'settings');
        if (!mounted || version !== mountVersion) return;
        document.querySelector('#extensions_settings2').insertAdjacentHTML('beforeend', html);
        renderFeatureSwitches(document.querySelector('#gi-settings'));
        structureSettings(document.querySelector('#gi-settings'));bindSettingsSearch(document.querySelector('#gi-settings'),abort.signal);
        actionCache.clear();
        // The panel is painted only while it is on screen (syncSettings). Its inputs are painted once, just before
        // SillyTavern slides the drawer open, so the slide animates finished content. The observer only notices the
        // drawer appearing some other way (the Extensions panel opening around it); it does not refresh the whole
        // extension on every frame of the slide.
        const settingsPanel=document.querySelector('#gi-settings');
        settingsPanel.querySelector('.inline-drawer-toggle')?.addEventListener('click',()=>{if(!settingsShown())syncSettings();},{capture:true,signal:abort.signal});
        if(typeof ResizeObserver!=='undefined'){settingsVisible=settingsShown();settingsObserver=new ResizeObserver(()=>{const now=settingsShown(),opened=now&&!settingsVisible;settingsVisible=now;if(opened)syncSettings();});settingsObserver.observe(settingsPanel.querySelector('.inline-drawer-content') || settingsPanel);}
        manifest.then(m => { const footer = document.querySelector('#gi-settings .gi-set-footer span'); if (footer) footer.textContent = m.version || ''; }).catch(() => {});
    } catch (error) {
        console.warn('[Silly Teyvat] Settings panel unavailable. Alt+G and the compass still work.', error);
    }
    if (!mounted || version !== mountVersion) return;
    shareUI=mountShare({getContext:context,announce,signal:abort.signal});shareUI.bind();
    async function loadScenes(){
        if(!preferences().cgEnabled)return;
        try{
            await loadCharacterOwnership(context());
            if(mounted&&version===mountVersion&&preferences().cgEnabled)await loadStarterCGs(context());
        }
        catch(error){console.warn('[Silly Teyvat] Starter scenes',error);}
        if(mounted&&version===mountVersion&&preferences().cgEnabled)schedule();
    }
    let installingJourneyFilter=false;
    async function syncJourneyFilter(){
        if(!preferences().worldEnabled){removeJourneyFilter?.();removeJourneyFilter=undefined;return;}
        if(removeJourneyFilter||installingJourneyFilter)return;
        installingJourneyFilter=true;
        try{
            const remove=await journeyAdapter.install();
            if(!mounted||version!==mountVersion||!preferences().worldEnabled){remove?.();return;}
            removeJourneyFilter=remove;
        }catch(error){console.warn('[Silly Teyvat] Journey library',error);announce(error.message);}
        finally{installingJourneyFilter=false;}
    }
    // The activate hook can mount this before SillyTavern has loaded its characters, which made every
    // card look missing. APP_READY comes after they load, and fires at once for a late listener.
    let gameDataChecked=false;
    subscribe('APP_READY',()=>{
        if(gameDataChecked||version!==mountVersion||!anyFeatureOn(preferences()))return;gameDataChecked=true;
        void shareUI?.checkGameData({startup:true}).catch(error=>console.warn('[Silly Teyvat] Game data check',error));
    });
    uiSound=createUiSound({getVolume:()=>preferences().uiSound?volumeLevel(preferences(),'ui'):0});mountUiSound({sound:uiSound,signal:abort.signal});
    document.addEventListener('click', handleAction, { signal: abort.signal });
    // A card's art was set or removed in its Profile.
    document.addEventListener('gi-card-art-changed', () => cardArtUI?.refresh(), { signal: abort.signal });
    fullscreen.onChange(() => { paintFullscreen(); announce(fullscreen.active() ? 'Full screen on.' : 'Full screen off.'); }, abort.signal);
    document.addEventListener('keydown', handleKey, { signal: abort.signal });
    renderPromptLibrary();
    bindRoleplayPrompts(context, abort.signal, id => { if (id === 'cg') mediaUI?.refresh(); syncSettings(); });
    document.addEventListener('change', masterChanged, { signal: abort.signal });
    document.addEventListener('change', event => {
        const group = event.target.closest?.('#gi-settings [data-gi-group]');
        if (group) { setGroup(document.querySelector('#gi-settings'), group.dataset.giGroup, group.checked, preferences()); refresh(); return; }
        const input = event.target.closest('#gi-settings [data-gi-setting]');
        if (!input) return;
        const key = input.dataset.giSetting;
        const hadFeatures=anyFeatureOn(preferences());
        const value = input.type === 'checkbox' ? input.checked : (['SELECT', 'TEXTAREA'].includes(input.tagName) || input.type === 'text') ? input.value : Number(input.value);
        if (key === 'enabled') setEnabled(value);
        else {
            if(key==='locationCharacterLimit'){
                try{setLocationCharacterLimit(context(),value);}catch(error){input.value=preferences().locationCharacterLimit;announce(error.message);globalThis.toastr?.error?.(error.message,'Silly Teyvat');return;}
            }else if(key==='cgCooldown'){
                if(!Number.isInteger(value)||value<0||value>200){input.value=preferences().cgCooldown;announce('Choose from 0 to 200 messages.');return;}
                preferences()[key]=value;
            }else if(key==='frameCapCustom'){
                if(!Number.isInteger(value)||value<FRAME_CAP_MIN||value>FRAME_CAP_MAX){input.value=preferences().frameCapCustom;announce(`Choose a cap from ${FRAME_CAP_MIN} to ${FRAME_CAP_MAX} frames a second.`);return;}
                preferences()[key]=value;
            }else if(key==='maxEnemies'){
                if(!Number.isInteger(value)||value<1||value>3){input.value=preferences().maxEnemies;announce('Choose from 1 to 3 enemies.');return;}
                preferences()[key]=value;
            }else if(key==='encounterRate'){
                if(!Number.isFinite(value)||value<0||value>100){input.value=preferences().encounterRate;announce('Choose an encounter chance from 0 to 100 percent.');return;}
                preferences()[key]=value;
            }else if(['personaSprite','personaSpriteFolder','personaSpriteExpression'].includes(key)){
                setPersonaSpriteSetting(context(),{personaSprite:'enabled',personaSpriteFolder:'folder',personaSpriteExpression:'expression'}[key],value);
            }else preferences()[key] = value;
            if (key === 'composer') composing = value;
            if(Object.hasOwn(stagingDefaults,key)){spriteUI?.relayout?.();void spriteUI?.refreshPresentation().catch(error=>{console.warn('[Silly Teyvat] Stage controls unavailable',error);announce('Could not update sprite staging. Keeping the recorded scene.');});}
            if(['cgClassifier','cgProfile','cgPrompt','cgBypassReasoning','cgEnabled'].includes(key))mediaUI?.refresh();
            if(key==='cgEnabled'&&value)void loadScenes();
            if(key==='choicesProfile')choiceUI?.reset();
            if(key==='cardArt'){
                if(value){cardArtUI??=mountCardArt({getContext:context});void prepareCardData();}
                else{cardArtUI?.dispose();cardArtUI=undefined;}
            }
            if(key==='roleplayPromptsEnabled')syncRoleplayPrompts(context(),true);
            if(key==='trustSystem'){
                syncTrustPrompt(context(),true);
                if(!value)trustUI?.close();
            }
            // A set switched in an open chat takes effect there and then: the place is found, or cleared, and its prompts follow.
            if(key==='worldEnabled'){
                void syncJourneyFilter();
                if(value)void openPlace();
                else{homeOpenRevision++;openingHome=false;bridgeRelease?.({unneeded:true});loadingUI?.hide();worldMapUI?.syncPrompt(false);syncTwinPrompt(context(),false);restoreTwinCards();}
            }
            if(key==='battles'&&!value){combatUI?.cancelPending?.();syncCombatPrompt(context(),false);}
            if(key==='groupReplies'&&!value){forgetGroupReply();discardSplitReplies();endGroupRound();}
            context().saveSettingsDebounced(); refresh();
        }
        if(!hadFeatures&&anyFeatureOn(preferences()))void loadPersona().then(()=>{
            if(mounted&&version===mountVersion&&anyFeatureOn(preferences())){personaSession?.request();schedule();}
        }).catch(fail);
    }, { signal: abort.signal });
    window.addEventListener('resize', schedule, { passive: true, signal: abort.signal });
    document.querySelector('#chat').addEventListener('scroll', schedule, { capture: true, passive: true, signal: abort.signal });
    const chatRoot = ui.chatEl || document.querySelector('#chat');
    observer = new MutationObserver(records => {
        // SillyTavern empties #chat before it announces the next chat (New Chat, another character).
        // Cover the stage in this same task, before a frame of the bare interface can paint.
        let directChildChange = false, hasRealChange = false, onlyCurrentText = true;
        const activeMesText = lastDialogueState.active && !lastDialogueState.history && !lastDialogueState.classic && lastSelectedEl?.isConnected
            ? lastSelectedEl.querySelector('.mes_text') : null;
        for (const record of records) {
            if (record.target === chatRoot && record.type === 'childList') directChildChange = true;
            const targetEl = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
            if (targetEl?.closest('.gi-page')) continue;
            if (record.type === 'childList') {
                let nonPage = false, hasElement = false, hasNonInlineEl = false;
                for (const node of record.addedNodes) {
                    if (node.classList?.contains('gi-page')) continue;
                    nonPage = true;
                    if (node.nodeType === Node.ELEMENT_NODE) {
                        hasElement = true;
                        if (!INLINE_STREAM_TAGS.has(node.tagName)) hasNonInlineEl = true;
                    }
                }
                for (const node of record.removedNodes) {
                    if (node.classList?.contains('gi-page')) continue;
                    nonPage = true;
                    if (node.nodeType === Node.ELEMENT_NODE) {
                        hasElement = true;
                        if (!INLINE_STREAM_TAGS.has(node.tagName)) hasNonInlineEl = true;
                    }
                }
                if (!nonPage) continue;
                hasRealChange = true;
                if (hasElement) chatEditDirty = true;
                if (hasNonInlineEl || !activeMesText || !activeMesText.contains(record.target)) onlyCurrentText = false;
            } else {
                hasRealChange = true;
                if (!activeMesText || !activeMesText.contains(record.target)) onlyCurrentText = false;
            }
        }
        if (directChildChange) chatMesDirty = true;
        if (directChildChange || bridgeRelease) {
            const shown = Boolean(chatRoot.querySelector(':scope > .mes'));
            if(!shown&&directChildChange&&records.some(record=>record.target===chatRoot&&[...record.removedNodes].some(node=>node.classList?.contains('mes'))))bridgeChatSwitch();
            else if(bridgeRelease&&shown&&(context().getCurrentChatId?.() ?? null)===bridgeChatId)bridgeRelease({unneeded:true});
        }
        // Ignore our own presentation copy; native streaming and edit mutations
        // still schedule a refresh. This avoids an observer/render feedback loop.
        if (hasRealChange) schedule(!directChildChange && onlyCurrentText);
    });
    observer.observe(chatRoot, { childList: true, subtree: true, characterData: true });
    const sendControls = document.querySelector('#form_sheld');
    if (sendControls) {
        generationObserver = new MutationObserver(schedule);
        generationObserver.observe(sendControls, { attributes: true, attributeFilter: ['class', 'style', 'hidden'], childList: true, subtree: true });
    }
    if (typeof ResizeObserver !== 'undefined') {
        const form = document.querySelector('#form_sheld');
        resizeObserver = new ResizeObserver(entries => {
            let formChanged = false, dialogueResized = false;
            for (const entry of entries) {
                if (entry.target === form) {
                    const height = entry.target.getBoundingClientRect().height || 0;
                    setRootVar('--gi-composer-height', `${Math.round(height)}px`);
                    formChanged = true;
                } else {
                    dialogueResized = true;
                }
            }
            if (dialogueResized) syncDialogueMetrics();
            if (formChanged) schedule();
        });
        if (form) resizeObserver.observe(form);
        if (chatRoot) resizeObserver.observe(chatRoot);
        if (navigation) resizeObserver.observe(navigation);
    }
    for (const key of ['CHARACTER_MESSAGE_RENDERED', 'MESSAGE_UPDATED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED', 'MESSAGE_SWIPE_DELETED', 'MORE_MESSAGES_LOADED', 'SETTINGS_UPDATED']) subscribe(key, () => { chatMesDirty = true; schedule(); });
    for(const key of ['CHARACTER_EDITED','CHARACTER_RENAMED'])subscribe(key,()=>{invalidateCardLibrary(context());schedule();});
    // Choosing a persona in SillyTavern's own list plays its character, as Play as does.
    subscribe('PERSONA_CHANGED',async()=>{
        // With every set off, a persona is only SillyTavern's persona.
        if(!anyFeatureOn(preferences()))return;
        let played=null;try{played=await adoptActivePersona(context());}catch(error){console.warn('[Silly Teyvat] Persona switch',error);}
        personaSession?.request();
        syncPersonaSettings(context());context().saveSettingsDebounced();
        await wardrobeUI?.refreshPersona();
        const persona=personaCard(context());
        if(played)await spriteUI?.refreshPresentation().catch(error=>console.warn('[Silly Teyvat] Persona stage',error));
        else if(persona)await spriteUI?.refreshSprite(persona);
        refresh();schedule();
    });
    subscribe('MESSAGE_RECEIVED',(id,type)=>{
        const prefs=preferences(),ctx=context();
        try{if(prefs.groupReplies)splitReceivedReply(ctx,id,type);}finally{forgetGroupReply();}
        if(prefs.worldEnabled)tagNarratorMessage(ctx,id);
        if(prefs.nameTagFilter)cleanMessageNameTags(ctx,id,prefs);
    });
    subscribe('CHARACTER_MESSAGE_RENDERED',id=>trustUI?.noteMessage(Number(id)));
    // Dialogue pages hide tags as they are shown. This covers the native chat, for when Story view is off.
    for(const key of ['CHARACTER_MESSAGE_RENDERED','MESSAGE_UPDATED','MESSAGE_SWIPED'])subscribe(key,id=>hideChatTrustTags(id));
    for(const key of ['MORE_MESSAGES_LOADED','CHAT_CHANGED','CHAT_LOADED'])subscribe(key,()=>hideChatTrustTags());
    subscribe('USER_MESSAGE_RENDERED',async id=>{if(preferences().battles)await combatUI?.onUserMessage(id);schedule();});
    subscribe('APP_READY',()=>{void prepareCardData();loadScenes();});
    subscribe('CHAT_CHANGED',async()=>{
        void prepareCardData();loadScenes();
        await openPlace();
    });
    // Puts the open chat in its place: its saved location or the character's home, with the people who are there.
    // Run when a chat opens and when World map & travel is switched on in one. Off, the chat has no place.
    openPlace=async()=>{
        if(!preferences().worldEnabled){openingHome=false;schedule();return;}
        const ctx=context();
        if(noChatOpen(ctx)){homeOpenRevision++;openingHome=false;lastPlaceId='';bridgeRelease?.({unneeded:true});schedule();return;}
        const freshSource=freshJourneySource(ctx),revision=++homeOpenRevision,key=castIdentity(ctx);
        const isCurrent=()=>mounted&&version===mountVersion&&revision===homeOpenRevision&&preferences().worldEnabled&&castIdentity(context())===key;
        lastPlaceId='';
        // Cover the stage at once, so the previous chat's place never shows, until this chat has settled.
        const release=loadingUI?.hold(loadingPlace(ctx,freshSource),{instant:true});
        bridgeRelease?.();
        try{
            if(freshSource){try{if(await openFreshSoloChat(ctx,freshSource,{isCurrent,isEnabled:worldCurrent}))return;}catch(error){console.warn('[Silly Teyvat] Fresh solo chat',error);}}
            if(!isCurrent())return;
            openingHome=true;locationCastUI?.sync({on:false});
            if(!inPartyChat(ctx)&&ctx.characters?.[ctx.characterId])beginOpeningScene(ctx,ctx.characters[ctx.characterId].avatar,ctx.chatMetadata?.silly_teyvat_world?.location?.id);
            await Promise.all([loadStarterLocations(ctx,isCurrent),loadCharacterOwnership(ctx)]);
            if(!isCurrent())return;
            alignEnemyPools(ctx);addNewEnemies(ctx);
            await loadCharacterHomes(ctx,isCurrent);
            if(isCurrent()&&ctx.characters?.length)await ensureNarrator(ctx);
            if(isCurrent())startCharacterAtHome(ctx);
        }catch(error){if(isCurrent())console.warn('[Silly Teyvat] Character homes',error);}
        finally{if(revision===homeOpenRevision)openingHome=false;release?.();schedule();}
    };
    subscribe('CHAT_CREATED',async()=>{
        chatsCreated++;
        // A random greeting starts the chat at that greeting's own waypoint, with its scenario. A journey begun on the
        // world map with this character starts at the waypoint chosen there, on a greeting set at it.
        const ctx=context(),start=pendingStart?.avatar===ctx.characters?.[ctx.characterId]?.avatar?pendingStart:null;pendingStart=null;
        if(!preferences().worldEnabled)return;
        const abyss=keepAbyssGreeting(ctx);
        if(start&&!abyss){if(!startGreetingAt(ctx,start.locationId))return;}
        else{if(!abyss&&!randomizeGreeting(ctx))return;followGreeting(ctx);}
        const release=loadingUI?.hold(loadingPlace(ctx),{instant:true});
        try{await ctx.saveChat?.();await ctx.reloadCurrentChat?.();}finally{release?.();}
    });
    for (const key of ['CHAT_CHANGED', 'CHAT_LOADED']) subscribe(key, () => {
        if(anyFeatureOn(preferences()))personaSession?.request();
        trustUI?.close();choiceUI?.reset(); spriteUI?.reset(); mediaUI?.reset();backgroundUI?.reset(); reveal.reset(); visit++; pageStates = new WeakMap(); current = null; followLatest = true; view.send('RESET'); generating = false; stopAuto(); schedule();
    });
    // A reply may voice everyone present, one part per speaker (group-reply.js). SillyTavern's cut at
    // another member's name is held off while it is written, and MESSAGE_RECEIVED splits it instead.
    subscribe('GENERATION_STARTED',(type,params,dryRun)=>{if(preferences().groupReplies)holdGroupReply(context(),type,dryRun);});
    subscribe('GENERATION_ENDED',releaseGroupReply);
    for(const key of ['GENERATION_STOPPED','CHAT_CHANGED','CHAT_LOADED'])subscribe(key,()=>{forgetGroupReply();discardSplitReplies();});
    subscribe('CHARACTER_MESSAGE_RENDERED',async id=>{
        if(!preferences().groupReplies)return;
        const ctx=context(),chat=castIdentity(ctx);
        const split=await finishSplitReply(ctx,id,()=>mounted&&version===mountVersion&&castIdentity(context())===chat&&preferences().groupReplies);
        if(split&&mounted&&version===mountVersion)hideChatTrustTags();
    });
    subscribe('MESSAGE_SWIPED',id=>{if(preferences().groupReplies)restoreSwipedSpeaker(context(),id);
        // Swiping to another greeting moves the opening scene to that greeting's waypoint, with its music and scenario.
        if(Number(id)===0&&preferences().worldEnabled&&followGreeting(context()))schedule();});
    subscribe('GENERATION_STARTED', type => { if (type === 'quiet') return; generating = true; followLatest = true; view.send('SHOW'); stopAuto(); schedule(); announce('Reply is being written. The native Stop button is available.'); });
    // AI Config edits and preset switches flow back into Settings → Prompts.
    for (const key of ['SETTINGS_UPDATED', 'OAI_PRESET_CHANGED_AFTER', 'MAIN_API_CHANGED']) subscribe(key, () => syncRoleplayPrompts(context(), true));
    subscribe('CHAT_COMPLETION_PROMPT_READY',data=>{
        const prefs=preferences();if(data?.dryRun||!anyFeatureOn(prefs))return;
        const ctx=context();
        if(prefs.trustSystem)stripPromptTrustTags(data?.chat);
        if(prefs.groupReplies)rewriteGroupNudge(data?.chat,ctx.name1);
    });
    let removePromptFilter;
    subscribe('GENERATION_AFTER_COMMANDS',async(type,params)=>{
        if(!anyFeatureOn(preferences()))return;
        if(context().mainApi==='openai'&&!removePromptFilter){
            // SillyTavern has finished loading the prompt manager by its first generation.
            const {promptManager}=await import('/scripts/openai.js');
            if(!mounted||version!==mountVersion||!anyFeatureOn(preferences()))return;
            removePromptFilter ??= installPromptFilter(promptManager,context);
            if(removePromptFilter)abort.signal.addEventListener('abort',removePromptFilter,{once:true});
        }
        noteGeneration(type,params);
        const ctx=context(),prefs=preferences(),placed=prefs.worldEnabled;
        worldMapUI?.syncPrompt(placed);
        syncCombatPrompt(ctx,prefs.battles);
        syncTrustPrompt(ctx,true);
        syncTwinPrompt(ctx,placed);
        syncEnemyPersonaPrompt(ctx,placed||prefs.battles);
        syncRoleplayPrompts(ctx,true);
        if(placed)wearTwinCards(ctx);
    });
    for(const key of ['GENERATE_AFTER_DATA','GENERATION_ENDED','GENERATION_STOPPED','CHAT_CHANGED'])subscribe(key,restoreTwinCards);
    subscribe('CHARACTER_FIRST_MESSAGE_SELECTED',args=>{if(!preferences().worldEnabled)return;const text=abyssGreeting(context(),args?.character);if(text)args.output=text;});
    subscribe('GROUP_WRAPPER_STARTED',args=>{groupGenerating=true;if(preferences().groupReplies)startGroupRound(context(),args?.type);schedule();});
    subscribe('GROUP_MEMBER_DRAFTED',id=>{if(preferences().groupReplies)draftGroupMember(context(),Number(id));});
    // manifest.json names this as the generation interceptor. It skips a character who already spoke this round.
    globalThis.sillyTeyvatGenerateInterceptor=async(chat,contextSize,abort,type)=>{if(preferences().groupReplies)skipSpokenMember(context(),type,abort);};
    subscribe('GROUP_WRAPPER_FINISHED',()=>{groupGenerating=false;endGroupRound();forgetGroupReply();if(preferences().groupReplies)repairGroupTrimming(context());schedule();});
    subscribe('GROUP_UPDATED',()=>{if(anyFeatureOn(preferences()))personaSession?.request();schedule();});
    for (const key of ['GENERATION_STOPPED', 'GENERATION_ENDED']) subscribe(key, () => { if(key==='GENERATION_STOPPED')combatUI?.cancelPending();generating = false;if(anyFeatureOn(preferences())){personaSession?.request();announce('Reply ready.');}schedule(); });
    await prepareCardData();
    if(worldCurrent())try{
        const ctx=context();
        await loadStarterLocations(ctx,worldCurrent);
        if(worldCurrent()){alignEnemyPools(ctx);addNewEnemies(ctx);await loadCharacterHomes(ctx,worldCurrent);}
    }catch(error){if(worldCurrent()){console.warn('[Silly Teyvat] Starter locations',error);fail(error);}}
    await loadScenes();
    if(preferences().worldEnabled){
        try{if(context().getRequestHeaders)await repairSoloPortraits(context());}catch(error){console.warn('[Silly Teyvat] Journey portraits',error);}
        if(mounted&&version===mountVersion)await syncJourneyFilter();
    }
    if(!mounted||version!==mountVersion)return;
    if(preferences().worldEnabled)startCharacterAtHome(context());
    openingHome=false;
    if(anyFeatureOn(preferences()))personaSession?.request();
    refresh();
}

export function dispose() {
    mounted = false;regenerating=false;groupGenerating=false;openingHome=true;homeOpenRevision++;pendingStart=null;
    mountVersion++;
    bridgeRelease?.({unneeded:true});bridgeRelease=null;bridgeChatId=null;
    clearTimeout(readyTimer);
    ctx.eventSource.removeListener(ready, onAppReady);
    stopAuto();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    observer?.disconnect();
    generationObserver?.disconnect();
    resizeObserver?.disconnect();
    settingsObserver?.disconnect();settingsObserver=undefined;
    reveal.reset();
    personaSession?.dispose();personaSession=undefined;loadingUI?.dispose();loadingUI=undefined;keyboardFrame?.dispose();keyboardFrame=undefined;soloChatUI?.dispose();soloChatUI=undefined;
    wardrobeUI?.dispose(); wardrobeUI = undefined;
    inventoryUI?.dispose(); inventoryUI = undefined;
    trustUI?.dispose(); trustUI = undefined;
    cardSearchUI?.dispose(); cardSearchUI = undefined;
    spriteUI?.dispose(); spriteUI = undefined;
    stageEffects?.dispose();stageEffects=undefined;
    cardArtUI?.dispose();cardArtUI=undefined;
    uiSound?.dispose(); uiSound=undefined;
    mediaUI?.dispose(); mediaUI=undefined;
    backgroundUI?.dispose();backgroundUI=undefined;
    backgroundMenuUI?.dispose();backgroundMenuUI=undefined;
    worldMapUI?.dispose();worldMapUI=undefined;statueUI?.dispose();statueUI=undefined;
    locationCastUI?.dispose();locationCastUI=undefined;
    removeJourneyFilter?.();removeJourneyFilter=undefined;
    combatUI?.dispose();combatUI=undefined;
    locationMusicUI?.dispose();locationMusicUI=undefined;
    choiceUI?.dispose();
    choiceUI = undefined;
    disposeHudIcons();
    restoreTwinCards();forgetGroupReply();repairGroupTrimming(context());discardSplitReplies();endGroupRound();delete globalThis.sillyTeyvatGenerateInterceptor;clearPromptOrder(context());
    noteGeneration('normal');
    abort?.abort();shareUI=undefined;
    for (const [source, type, handler] of subscriptions) source.removeListener(type, handler);
    subscriptions = [];
    document.querySelector('#gi-root')?.remove();
    document.querySelector('#gi-settings')?.remove();
    document.body.classList.remove(...bodyClasses);removeGraphics();
    rootVars.clear();
    actionCache.clear();
    ui = null;
    frameCtx = null;
    chatMesDirty = true; cachedMes = []; cachedMesChildLen = -1; cachedMesChatLen = -1; cachedMesOwn = null;
    chatEditDirty = true; cachedEditing = false; pendingTextOnly = false;
    lastSelectedEl = null; lastSelectedIdx = -1;
    metricsMeasured = false; lastMetricsKey = ''; lastDialogueState = { active: false, history: false, classic: false, selected: null };
    settingsVisible = false;
    for (const name of ['--gi-text-scale', '--gi-scrim-opacity', '--gi-composer-height', '--gi-dialogue-height','--gi-stop-left','--gi-stop-top','--gi-action-size','--gi-action-width','--gi-action-top','--gi-action-left','--gi-attack-left']) document.body.style.removeProperty(name);
    document.querySelectorAll('#chat .gi-narration').forEach(el => el.classList.remove('gi-narration'));
    showGuestName(null, '');
    document.querySelectorAll('#chat .gi-current').forEach(el => el.classList.remove('gi-current'));
    document.querySelectorAll('#chat .gi-page').forEach(el => el.remove());
    document.querySelectorAll('#chat .gi-paginated').forEach(el => el.classList.remove('gi-paginated'));
    document.querySelectorAll('#chat .gi-combat-log').forEach(el => el.classList.remove('gi-combat-log'));
    const chat=document.querySelector('#chat');if(chat)restoreRenderedTrustTags(chat);
    trustTagsMasked=false;
    pageStates = new WeakMap();
    current = null; followLatest = true; menu.send('CLOSE'); view.send('RESET'); generating = false;
    // Switched back on later, the place is read afresh rather than compared with one from before it was off.
    lastPlaceId = ''; dismissedNotice = '';
}

// manifest.json names this for SillyTavern's Delete: once the folder is gone nothing of the extension runs
// again, so this is the only chance to give SillyTavern back as it was. SillyTavern saves the settings and
// reloads after the hook, and gives it five seconds.
export async function uninstall() {
    dispose();
    try { await restoreSillyTavern(context()); }
    catch (error) { console.error('[Silly Teyvat] Uninstall', error); }
}

// APP_READY also fires immediately for a late listener. Defer to avoid blocking ST's event chain.
const ctx = context();
const ready = (ctx.eventTypes || ctx.event_types).APP_READY;
function onAppReady() {
    ctx.eventSource.removeListener(ready, onAppReady);
    readyTimer = setTimeout(() => initialize().catch(error => console.error('[Silly Teyvat]', error)), 0);
}
ctx.eventSource.on(ready, onAppReady);
