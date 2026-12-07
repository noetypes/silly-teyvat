// The [Trust +0.5] tag a character's reply can carry. Pure text handling, shared with the dialogue pages.
const TAG=/\[\s*trust\s*:?\s*([+\-−–]?)\s*(\d*\.?\d+)\s*\]/gi;
// While a reply streams, a half-written tag at the very end is hidden as well.
const PARTIAL=/\[\s*t(?:r(?:u(?:s(?:t(?:\s*:?\s*[+\-−–]?\s*[\d.]*)?)?)?)?)?$/i;
export const MAX_TRUST_STEP=1;
// One message moves trust by at most 1 either way, in tenths, however many tags it holds.
export function trustChange(text=''){
    let total=0;
    for(const [,sign,amount] of String(text).matchAll(TAG))total+=(sign&&sign!=='+'?-1:1)*Math.min(MAX_TRUST_STEP,Number(amount) || 0);
    return Math.round(Math.max(-MAX_TRUST_STEP,Math.min(MAX_TRUST_STEP,total))*10)/10;
}
export const stripTrustTags=text=>String(text ?? '').replace(TAG,'').replace(/[ \t]+$/gm,'').replace(/\n{3,}/g,'\n\n').trimEnd();
export const hasTrustTagText=root=>/\[\s*t/i.test(root?.textContent || '');
function editTrustTags(root,edit,empty){
    if(!hasTrustTagText(root))return;
    const walker=root.ownerDocument.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    nodes.forEach((node,index)=>{
        const text=node.data.replace(TAG,''),next=index===nodes.length-1?text.replace(PARTIAL,''):text;
        if(next===node.data)return;
        const parent=node.parentElement;
        edit(node,next.replace(/[ \t]+$/,''));
        // A tag on its own line leaves an empty paragraph behind.
        for(let el=parent;el&&el!==root&&!el.textContent.trim()&&!el.querySelector('img,video,audio');){const up=el.parentElement;empty(el);el=up;}
    });
}
export function hideTrustTags(root){editTrustTags(root,(node,next)=>{node.data=next;},el=>el.remove());}

// Native chat stays editable and can give the text back immediately when Trust is switched off.
const maskedText=new WeakMap();
export function maskRenderedTrustTags(root){
    editTrustTags(root,(node,next)=>{
        const wrapper=root.ownerDocument.createElement('span');wrapper.dataset.giTrustText='';
        maskedText.set(wrapper,{original:node.data,next});wrapper.textContent=next;node.replaceWith(wrapper);
    },el=>{if(!el.hidden){el.hidden=true;el.dataset.giTrustEmpty='';}});
}
export function restoreRenderedTrustTags(root){
    for(const wrapper of root.querySelectorAll('[data-gi-trust-text]')){
        const saved=maskedText.get(wrapper);
        if(saved&&saved.next===wrapper.textContent)wrapper.replaceWith(saved.original);
        else wrapper.replaceWith(...wrapper.childNodes);
    }
    for(const el of root.querySelectorAll('[data-gi-trust-empty]')){el.hidden=false;delete el.dataset.giTrustEmpty;}
}
