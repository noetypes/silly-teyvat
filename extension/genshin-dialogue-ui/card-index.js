// One lookup of the player's card library, shared by every module. A library can hold tens of thousands
// of cards that have nothing to do with the game, so nothing that runs on a refresh may scan it once per
// card or per avatar: that made opening a chat take seconds at 3,000 cards and minutes beyond 10,000.
// SillyTavern keeps one array. Refills change its length or ends, while native edit events invalidate
// the index when a single entry changes. A hit is checked against the array before it is trusted.
const indexes=new WeakMap();
export function invalidateCardLibrary(ctx){indexes.delete(ctx?.characters);}
function indexOf(list){
    const n=list.length;let index=indexes.get(list);
    if(index&&index.n===n&&index.first===list[0]&&index.last===list[n-1])return index;
    index={n,first:list[0],last:list[n-1],byAvatar:new Map(),memo:new Map()};
    // The first card with an avatar wins, as Array.find would have it.
    for(let i=0;i<n;i++){const avatar=list[i]?.avatar;if(avatar!=null&&!index.byAvatar.has(avatar))index.byAvatar.set(avatar,i);}
    indexes.set(list,index);
    return index;
}
// The card with this avatar file, or undefined.
export function cardByAvatar(ctx,avatar){
    const list=ctx?.characters;
    if(!Array.isArray(list)||avatar==null)return undefined;
    let index=indexOf(list),at=index.byAvatar.get(avatar);
    // A card swapped in the middle of the array leaves the ends alone: look again before answering.
    if(at!==undefined&&list[at]?.avatar!==avatar){indexes.delete(list);index=indexOf(list);at=index.byAvatar.get(avatar);}
    return at===undefined?undefined:list[at];
}
export const hasCard=(ctx,avatar)=>cardByAvatar(ctx,avatar)!==undefined;
// Where the card sits in the library, for keeping a short list in the library's own order; -1 when absent.
export function cardPosition(ctx,avatar){
    const card=cardByAvatar(ctx,avatar);
    return card===undefined?-1:indexOf(ctx.characters).byAvatar.get(avatar);
}
// A value worked out from the whole library (find(list) may scan it), kept until the library changes.
export function libraryMemo(ctx,key,find){
    const list=ctx?.characters;
    if(!Array.isArray(list))return find([]);
    const memo=indexOf(list).memo;
    if(!memo.has(key))memo.set(key,find(list));
    return memo.get(key);
}
// Every card with this name, in library order. Callers that already support
// normalized names can cache a second index using their existing comparison.
const exactName=name=>name;
export function cardsByName(ctx,name,normalize=exactName){
    const key=normalize(name);
    const matches=()=>libraryMemo(ctx,normalize,list=>{
        const names=new Map();
        for(let i=0;i<list.length;i++){
            const name=normalize(list[i]?.name),known=names.get(name);
            if(known)known.push(i);else names.set(name,[i]);
        }
        return names;
    }).get(key) || [];
    let positions=matches();
    if(positions.some(i=>normalize(ctx.characters[i]?.name)!==key)){invalidateCardLibrary(ctx);positions=matches();}
    return positions.map(i=>ctx.characters[i]);
}
export const cardByName=(ctx,name)=>cardsByName(ctx,name)[0];
