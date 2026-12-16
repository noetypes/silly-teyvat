// Split rendered, already-sanitized message DOM without changing the native source.
// Wrapping on a narrow screen is not a page break. Empty lines are skipped.
const BLOCKS = new Set(['P', 'DIV', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const ATOMIC = new Set(['PRE', 'TABLE', 'UL', 'OL', 'FIGURE', 'DETAILS']);
export function splitDialoguePages(root) {
    const doc = root.ownerDocument;
    const pages = [];
    let start = [root, 0];
    function flush(end, next = end) {
        let fragment;
        if (start[0] === root && end[0] === root) {
            fragment = doc.createDocumentFragment();
            const children = root.childNodes;
            let textBuf = '';
            for (let i = start[1]; i < end[1]; i++) {
                const child = children[i];
                if (child.nodeType === 3) {
                    textBuf += child.data;
                } else {
                    if (textBuf) { fragment.append(doc.createTextNode(textBuf)); textBuf = ''; }
                    fragment.append(child.cloneNode(true));
                }
            }
            if (textBuf) fragment.append(doc.createTextNode(textBuf));
        } else {
            const range = doc.createRange();
            range.setStart(...start);
            range.setEnd(...end);
            fragment = range.cloneContents();
            if (fragment.childNodes.length > 1) fragment.normalize();
        }
        const hasEl = fragment.firstElementChild !== null;
        if (fragment.textContent.trim() || hasEl && fragment.querySelector('img, video, audio, iframe, hr, input, button')) {
            // The source keeps its IDs and media behavior. A presentation copy must
            // not duplicate IDs or start a second audio/video player automatically.
            if (hasEl) {
                fragment.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
                fragment.querySelectorAll('[autoplay]').forEach(el => el.removeAttribute('autoplay'));
            }
            pages.push(fragment);
        }
        start = next;
    }
    function visit(node, parent, index) {
        if (node.nodeType === 3) {
            const data = node.data;
            if (data.indexOf('\n') >= 0 || data.indexOf('\r') >= 0) {
                for (const match of data.matchAll(/\r\n|\r|\n/g)) {
                    flush([node, match.index], [node, match.index + match[0].length]);
                }
            }
        } else if (node.nodeType === 1) {
            const before = [parent, index];
            const after = [parent, index + 1];
            if (node.tagName === 'BR') { flush(before, after); return; }
            if (ATOMIC.has(node.tagName)) { flush(before); flush(after); return; }
            if (BLOCKS.has(node.tagName)) flush(before);
            const children = node.childNodes;
            for (let i = 0; i < children.length; i++) visit(children[i], node, i);
            if (BLOCKS.has(node.tagName)) flush(after);
        }
    }
    const children = root.childNodes;
    for (let i = 0; i < children.length; i++) visit(children[i], root, i);
    flush([root, children.length]);
    return pages.length ? pages : [doc.createDocumentFragment()];
}
