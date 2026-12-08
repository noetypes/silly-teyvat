// Deleting the extension gives SillyTavern back as it was: the player's own look instead of the game's
// theme, and the game's lorebooks no longer active in every chat. A look the player chose later is kept.
import assert from 'node:assert/strict';
import {restoreSillyTavern} from '../../extension/genshin-dialogue-ui/share-package.js';
import fs from 'node:fs';

const KEY='genshin_dialogue_ui';
const world=()=>{const selected=['My Lore','Genshin Impact Lorebook','Paimon - Companion Notes'];return {selected_world_info:selected,world_info:{globalSelect:selected}};};
const context=(power,prefs)=>({powerUserSettings:power,extensionSettings:{[KEY]:prefs},getRequestHeaders:()=>({})});

// The look recorded at install comes back exactly, including a value that was unset before.
let power={theme:'Teyvat Slate',custom_css:'/* game */',blur_tint_color:'rgba(24, 30, 45, 0.97)',shadow_width:1,font_scale:1.1};
let prefs={nativeLook:{theme:'My Theme',values:{custom_css:'/* mine */',blur_tint_color:'red',shadow_width:null},applied:{custom_css:'/* game */',blur_tint_color:'rgba(24, 30, 45, 0.97)',shadow_width:1}},activatedLorebooks:['Genshin Impact Lorebook']};
let info=world(),ctx=context(power,prefs);
let done=await restoreSillyTavern(ctx,{loadWorldInfo:async()=>info});
assert.deepEqual(power,{theme:'My Theme',custom_css:'/* mine */',blur_tint_color:'red',font_scale:1.1});
assert.deepEqual(done,{look:true,lorebooks:['Genshin Impact Lorebook']});
// Only the lorebook this install switched on is switched off; the list SillyTavern holds is changed in place.
assert.deepEqual(info.selected_world_info,['My Lore','Paimon - Companion Notes']);
assert.equal(info.world_info.globalSelect,info.selected_world_info);
assert.equal('nativeLook' in prefs,false);
assert.deepEqual(prefs.activatedLorebooks,[]);
assert.deepEqual(await restoreSillyTavern(ctx,{loadWorldInfo:async()=>info}),{look:false,lorebooks:[]});
assert.deepEqual(info.selected_world_info,['My Lore','Paimon - Companion Notes']);

// A player can already have a theme with this name before installing the extension.
power={theme:'Teyvat Slate',custom_css:'/* mine */',blur_tint_color:'x'};prefs={};info=world();
done=await restoreSillyTavern(context(power,prefs),{loadWorldInfo:async()=>info});
assert.deepEqual(power,{theme:'Teyvat Slate',custom_css:'/* mine */',blur_tint_color:'x'});
assert.equal(done.look,false);
assert.deepEqual(info.selected_world_info,['My Lore','Genshin Impact Lorebook','Paimon - Companion Notes']);

// Edits to the look we applied remain active, even if the player uses the same name.
power={theme:'Teyvat Slate',custom_css:'/* edited game theme */'};
prefs={nativeLook:{theme:'Old',values:{custom_css:'old'},applied:{custom_css:'/* game */'}}};
done=await restoreSillyTavern(context(power,prefs),{loadWorldInfo:async()=>world()});
assert.deepEqual(power,{theme:'Teyvat Slate',custom_css:'/* edited game theme */'});
assert.equal(done.look,false);

// Earlier versions remembered the previous active look without a snapshot of the applied settings.
power={theme:'Teyvat Slate',custom_css:'/* game */'};
prefs={nativeLook:{theme:'Old',values:{custom_css:'old'}}};
await restoreSillyTavern(context(power,prefs),{loadWorldInfo:async()=>world()});
assert.deepEqual(power,{theme:'Old',custom_css:'old'});

// A player who has since chosen another theme keeps it.
power={theme:'Cappuccino',custom_css:'/* theirs */'};prefs={nativeLook:{theme:'Old',values:{custom_css:'old'}}};
done=await restoreSillyTavern(context(power,prefs),{loadWorldInfo:async()=>world()});
assert.deepEqual(power,{theme:'Cappuccino',custom_css:'/* theirs */'});assert.equal(done.look,false);

// SillyTavern's Delete runs this through the manifest, and index.js exports the function it names.
const root=new URL('../../extension/genshin-dialogue-ui/',import.meta.url),manifest=JSON.parse(fs.readFileSync(new URL('manifest.json',root)));
assert.equal(manifest.hooks.delete,'uninstall');
assert.match(fs.readFileSync(new URL('index.js',root),'utf8'),/export async function uninstall\(\)/);
console.log('uninstall restore: ok');
