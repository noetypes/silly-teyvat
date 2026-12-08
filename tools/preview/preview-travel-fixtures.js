// Places the party for the preview checks. The game moves it with teleportTo (world-data.js), which also
// marks older dialogue as superseded; these put it straight at a place so the background classifier can be
// checked against the existing dialogue.
import {newLocalId} from './local-id.js';
import {backgroundRegions,travelState,saveTravel} from './backgrounds.js';
import {recordTravel,travellingAvatars} from './travel-history.js';

// The region's first place with artwork.
export function selectRegion(ctx,id){
    const region=backgroundRegions(ctx).find(r=>r.id===id);
    const state=travelState(ctx);state.regionId=region?.id || '';state.epoch=newLocalId();
    const from=structuredClone(state.location);state.location=structuredClone(region?.locations.find(l=>l.path&&!l.blank) || null);state.entry=structuredClone(state.location);
    recordTravel(ctx,from,state.location,{reason:'region',avatars:travellingAvatars(ctx,state.location || {},{automatic:true})});saveTravel(ctx);return state;
}
// A place with artwork in the current region.
export function visitLocation(ctx,id){
    const state=travelState(ctx),region=backgroundRegions(ctx).find(r=>r.id===state.regionId);
    const location=region?.locations.find(l=>l.id===id&&l.path&&!l.blank);
    if(!location)throw new Error(`No place ${id} with artwork in the current region.`);
    const from=structuredClone(state.location);state.epoch=newLocalId();state.location=structuredClone(location);state.entry=structuredClone(location);
    recordTravel(ctx,from,location,{reason:'visit',avatars:travellingAvatars(ctx,location,{automatic:true})});saveTravel(ctx);
}
