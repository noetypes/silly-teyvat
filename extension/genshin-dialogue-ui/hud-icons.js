// User-supplied assets replace glyphs only. Native drawer actions stay intact.
// Asked for on every refresh, so each address is worked out once.
const assets = new Map();
export const iconAsset = name => { let href = assets.get(name); if (!href) assets.set(name, href = new URL(`assets/icons/${encodeURIComponent(name)}.webp`, import.meta.url).href); return href; };
const mapping = {
    'advanced-formatting-button': 'AI Response Formatting', 'ai-config-button': 'AI Response Configuration', 'sys-settings-button': 'API Connections',
    'WI-SP-button': 'World Info', 'user-settings-button': 'User Settings',
    'backgrounds-button': 'Change Background Image', 'extensions-settings-button': 'Extensions',
    'persona-management-button': 'Persona_Management_Aether', rightNavHolder: 'Character Management',
};
// Every SillyTavern drawer, in top-bar order. The Paimon menu always offers them; the top-right
// icons can be hidden (Settings → Top-right SillyTavern icons), and are by default on phones.
export const ST_DRAWERS = [['ai-config-button', 'AI Config'], ['sys-settings-button', 'API'], ['advanced-formatting-button', 'Formatting'], ['WI-SP-button', 'World Info'], ['user-settings-button', 'User Settings'], ['backgrounds-button', 'Backgrounds'], ['extensions-settings-button', 'Extensions'], ['persona-management-button', 'Persona'], ['rightNavHolder', 'Character List']];
export const drawerIcon = (id, persona = 'Aether') => iconAsset(id === 'persona-management-button' ? `Persona_Management_${persona === 'Lumine' ? 'Lumine' : 'Aether'}` : mapping[id]);
let lastCount = null, lastIconState = '', lastTucked = null, lastDrawerSig = null;
// shell: SillyTavern's welcome screen and top bar in the game's style, with or without the icons.
export function syncHudIcons(on, persona = 'Aether', hideTop = false, shell = true) {
    const enabled = Boolean(on), tucked = Boolean(enabled && hideTop), shellOn = Boolean(shell);
    if (tucked !== lastTucked) {
        lastTucked = tucked;
        for (const [id] of ST_DRAWERS) document.querySelector(`#${id}`)?.classList.toggle('gi-hud-tucked', tucked);
    }
    if (document.body.classList.contains('gi-shell') !== shellOn) document.body.classList.toggle('gi-shell', shellOn);
    if (document.body.classList.contains('gi-hud-enabled') !== enabled) document.body.classList.toggle('gi-hud-enabled', enabled);
    const holder = document.querySelector('#top-settings-holder');
    const drawerSig = holder ? Array.from(holder.children, el => `${el.hidden ? 1 : 0}:${el.style.display}:${el.className}`).join('|') : '';
    if (drawerSig !== lastDrawerSig) {
        lastDrawerSig = drawerSig;
        let visible = 0;
        if (holder) {
            for (const el of holder.children) {
                if (el.classList.contains('drawer') && !el.classList.contains('gi-hud-tucked') && !el.hidden && el.style.display !== 'none' && getComputedStyle(el).display !== 'none') visible++;
            }
        }
        const count = Math.max(1, visible);
        if (count !== lastCount) { lastCount = count; document.body.style.setProperty('--gi-hud-count', count); }
    }
    if (!enabled) {
        if (lastIconState !== 'off') {
            lastIconState = 'off';
            // Off puts SillyTavern's own glyphs back.
            document.querySelectorAll('.gi-hud-icon').forEach(el => el.remove());
            document.querySelectorAll('.gi-hud-target').forEach(el => el.classList.remove('gi-hud-target'));
        }
        return;
    }
    const nextState = `on:${persona}`;
    if (lastIconState === nextState && document.querySelector('.gi-hud-icon')) return;
    lastIconState = nextState;
    for (const [id, name] of Object.entries(mapping)) {
        const target = document.querySelector(`#${id} > .drawer-toggle .drawer-icon`);
        if (!target) continue;
        target.classList.add('gi-hud-target');
        let image = target.querySelector('.gi-hud-icon');
        if (!image) { image = document.createElement('img'); image.className = 'gi-hud-icon'; image.alt = ''; image.setAttribute('aria-hidden', 'true'); target.append(image); }
        const src = iconAsset(id === 'persona-management-button' ? `Persona_Management_${persona === 'Lumine' ? 'Lumine' : 'Aether'}` : name);
        if (image.src !== src) image.src = src;
    }
}
export function disposeHudIcons() {
    lastCount = null; lastIconState = ''; lastTucked = null; lastDrawerSig = null;
    document.body.classList.remove('gi-hud-enabled', 'gi-shell');
    document.body.style.removeProperty('--gi-hud-count');
    document.querySelectorAll('.gi-hud-icon').forEach(el => el.remove());
    document.querySelectorAll('.gi-hud-target').forEach(el => el.classList.remove('gi-hud-target'));
    document.querySelectorAll('.gi-hud-tucked').forEach(el => el.classList.remove('gi-hud-tucked'));
}
