// Only touches a disposable presentation copy. The formatted transcript stays intact.
const COMPLEX_GRAPHEMES = /[^\x20-\x7e\t\r\n]/;
function fragmentStructure(root) {
    let sig = '';
    const texts = [];
    const stack = [root];
    while (stack.length) {
        const node = stack.pop();
        if (node.nodeType === 3) {
            texts.push(node.data);
            sig += '#';
        } else {
            if (node.nodeType === 1) sig += `<${node.tagName}:${node.className || ''}>`;
            const kids = node.childNodes;
            for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
            if (node.nodeType === 1) sig += '/';
        }
    }
    return { sig, texts };
}
export function createTextReveal(onChange = () => {}, clock = {}) {
    const requestFrame = clock.requestFrame || requestAnimationFrame;
    const cancelFrame = clock.cancelFrame || cancelAnimationFrame;
    let view, identity, text = '', structSig = '', sourceHtml = '', runs = [], total = 0, shown = 0;
    let raf = 0, last = 0, credit = 0, speed = 45;
    const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
    const characters = value => segmenter ? [...segmenter.segment(value)].map(x => x.segment) : Array.from(value);
    function makeRun(value, visible, hidden) {
        if (!COMPLEX_GRAPHEMES.test(value)) return { text: value, chars: null, len: value.length, visible, hidden, n: -1 };
        const chars = characters(value);
        return { text: value, chars, len: chars.length, visible, hidden, n: -1 };
    }
    function paint() {
        let left = Math.floor(shown);
        for (const run of runs) {
            const len = run.len;
            const n = Math.min(len, Math.max(0, left));
            if (run.n !== n) {
                if (n === 0) {
                    run.visible.data = '';
                    run.hidden.textContent = run.text;
                } else if (n === len) {
                    run.visible.data = run.text;
                    run.hidden.textContent = '';
                } else if (!run.chars) {
                    run.visible.data = run.text.slice(0, n);
                    run.hidden.textContent = run.text.slice(n);
                } else {
                    run.visible.data = run.chars.slice(0, n).join('');
                    run.hidden.textContent = run.chars.slice(n).join('');
                }
                run.n = n;
            }
            left -= len;
        }
        const was = view?.dataset.revealing === 'true';
        const revealing = shown < total;
        if (view && was !== revealing) view.dataset.revealing = String(revealing);
        if (was !== revealing) onChange();
    }
    function tick(time) {
        raf = 0;
        if (!view?.isConnected || shown >= total) return;
        if (!last) last = time;
        credit += Math.min(100, time - last) * speed / 1000;
        last = time;
        const n = Math.floor(credit);
        if (n) { shown = Math.min(total, shown + n); credit -= n; paint(); }
        if (shown < total) raf = requestFrame(tick);
    }
    function stop() { cancelFrame(raf); raf = 0; last = 0; credit = 0; }
    return {
        show(target, fragment, key, options = {}) {
            speed = options.speed ?? 45;
            const nextText = fragment.textContent;
            const changed = target !== view || key !== identity;
            const growing = !changed && nextText.startsWith(text);
            if (changed || !growing) { stop(); shown = 0; target.scrollTop = 0; }
            const same = !changed && options.html === sourceHtml;
            view = target; identity = key;
            if (!same) {
                // Streaming fast-path: if only the trailing text node grew and structure is unchanged,
                // extend the last run in place instead of tearing down and re-segmenting the whole page.
                let extended = false;
                if (growing && runs.length > 0 && target.isConnected) {
                    const { sig, texts } = fragmentStructure(fragment);
                    if (sig === structSig && texts.length === runs.length) {
                        const lastIdx = runs.length - 1;
                        let prefixMatch = true;
                        for (let i = 0; i < lastIdx; i++) if (texts[i] !== runs[i].text) { prefixMatch = false; break; }
                        const lastRun = runs[lastIdx], nextTail = texts[lastIdx];
                        if (prefixMatch && nextTail.startsWith(lastRun.text)) {
                            const delta = nextTail.slice(lastRun.text.length);
                            if (delta.length) {
                                lastRun.text = nextTail;
                                if (!lastRun.chars && !COMPLEX_GRAPHEMES.test(delta)) {
                                    lastRun.len = nextTail.length;
                                    total += delta.length;
                                } else {
                                    const nextChars = characters(nextTail);
                                    total += nextChars.length - lastRun.len;
                                    lastRun.chars = nextChars;
                                    lastRun.len = nextChars.length;
                                }
                                lastRun.n = -1;
                            }
                            sourceHtml = options.html;
                            text = nextText;
                            extended = true;
                        }
                    }
                }
                if (!extended) {
                    const { sig } = fragmentStructure(fragment);
                    structSig = sig;
                    target.replaceChildren(fragment.cloneNode(true));
                    sourceHtml = options.html;
                    runs = []; total = 0;
                    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
                    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
                    for (const node of nodes) {
                        const visible = document.createTextNode('');
                        const hidden = document.createElement('span');
                        hidden.className = 'gi-unrevealed'; hidden.setAttribute('aria-hidden', 'true');
                        node.replaceWith(visible, hidden);
                        const run = makeRun(node.data, visible, hidden);
                        runs.push(run); total += run.len;
                    }
                    text = nextText;
                }
            }
            if (options.instant || speed === 0) shown = total;
            shown = Math.min(total, shown);
            paint();
            if (shown < total && !raf) { last = 0; raf = requestFrame(tick); }
        },
        finish() {
            if (!view || shown >= total) return false;
            stop(); shown = total; paint(); return true;
        },
        get revealing() { return Boolean(view?.isConnected && shown < total); },
        reset() { stop(); if (view) delete view.dataset.revealing; view = undefined; identity = undefined; text = ''; structSig = ''; sourceHtml = ''; runs = []; total = shown = 0; },
    };
}
