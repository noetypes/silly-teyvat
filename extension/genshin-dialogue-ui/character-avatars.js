import {linkedCard} from './persona-link.js';
import {personaCard,personaPortrait} from './persona-wardrobe.js';
import {characterProperties} from './character-properties.js';
import {mediaSettings} from './media-store.js';
import {avatarIcon} from './avatar-icons.js';
import {BUNDLED_PERSONAS} from './bundled-personas.js';
import {bundledCharacterName,cardFileStem} from './game-character-ownership.js';
export {avatarIconsReady as characterAvatarsReady} from './avatar-icons.js';

// Wardrobe, combat, inventory, Trust and linked personas share these portraits. Card files,
// native card-list thumbnails and scene artwork keep their original images.
export function circularCharacterAvatar(ctx,character=personaCard(ctx)){
    const canonical=character?.isPersona?linkedCard(ctx,character.personaAvatar):character;
    const known=bundledCharacterName(ctx,canonical);
    const twin=character?.isPersona&&!canonical&&Object.hasOwn(BUNDLED_PERSONAS,character.personaAvatar)?BUNDLED_PERSONAS[character.personaAvatar]:'';
    const icon=known?(avatarIcon(known) || (canonical?.avatar?avatarIcon(cardFileStem(canonical.avatar)):'')):twin?avatarIcon(cardFileStem(twin)):'';
    if(icon)return icon;
    if(character?.isPersona)return personaPortrait(ctx,character);
    return character?.avatar?(ctx.getThumbnailUrl?.('avatar',character.avatar) || '/characters/'+encodeURIComponent(character.avatar)):'';
}
export function personaMenuIcon(ctx){
    const override=mediaSettings(ctx).personaIconMode;
    if(['Aether','Lumine'].includes(override))return override;
    return /\bfemale$/.test(characterProperties(ctx,personaCard(ctx)).modelType || '')?'Lumine':'Aether';
}
