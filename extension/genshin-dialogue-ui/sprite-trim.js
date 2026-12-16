// Sprite art often carries transparent padding above, below or beside the
// figure, which shrinks it against its body model. Each character folder is
// cropped to the union of every expression's opaque pixels, so the figure
// fills its staged height while all expressions keep identical relative sizes.
const ALPHA = 8, SCAN_EXACT_MAX = 256, SCAN_LARGE = 96, MIN_PADDING = .01;
let scratchCanvas = null, scratchCtx = null;
async function loadPixels(src, knownImage = null) {
    let image = knownImage;
    if (!image || !image.complete || !image.naturalWidth) {
        image = new Image();
        image.src = src;
        await image.decode();
    }
    const width = image.naturalWidth, height = image.naturalHeight;
    if (!width || !height) return null;
    const maxDim = Math.max(width, height);
    const scale = maxDim <= SCAN_EXACT_MAX ? 1 : Math.min(1, SCAN_LARGE / maxDim);
    const cw = Math.max(1, Math.round(width * scale)), ch = Math.max(1, Math.round(height * scale));
    if (!scratchCanvas) {
        scratchCanvas = document.createElement('canvas');
        scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (scratchCanvas.width !== cw) scratchCanvas.width = cw;
    if (scratchCanvas.height !== ch) scratchCanvas.height = ch;
    scratchCtx.imageSmoothingEnabled = false;
    scratchCtx.clearRect(0, 0, cw, ch);
    scratchCtx.drawImage(image, 0, 0, cw, ch);
    return { width, height, data: scratchCtx.getImageData(0, 0, cw, ch), image };
}
// Opaque bounds as fractions of the image: {left, top, right, bottom}.
export function opaqueBox(data) {
    const { width, height } = data, buf = data.data, stride = width * 4;
    let top = -1;
    for (let y = 0; y < height; y++) {
        const row = y * stride;
        for (let x = 3; x < stride; x += 4) if (buf[row + x] > ALPHA) { top = y; break; }
        if (top >= 0) break;
    }
    if (top < 0) return null;
    let bottom = top;
    for (let y = height - 1; y > top; y--) {
        const row = y * stride;
        for (let x = 3; x < stride; x += 4) if (buf[row + x] > ALPHA) { bottom = y; break; }
        if (bottom > top) break;
    }
    let left = width, right = -1;
    for (let y = top; y <= bottom; y++) {
        const row = y * stride;
        for (let x = 0; x < left; x++) {
            if (buf[row + x * 4 + 3] > ALPHA) { left = x; break; }
        }
        for (let x = width - 1; x > right; x--) {
            if (buf[row + x * 4 + 3] > ALPHA) { right = x; break; }
        }
        if (left === 0 && right === width - 1) break;
    }
    return right < 0 ? null : { left: left / width, top: top / height, right: (right + 1) / width, bottom: (bottom + 1) / height };
}
export function unionOf(boxes) {
    const list = boxes.filter(Boolean);
    return list.length ? { left: Math.min(...list.map(b => b.left)), top: Math.min(...list.map(b => b.top)), right: Math.max(...list.map(b => b.right)), bottom: Math.max(...list.map(b => b.bottom)) } : null;
}
// Crop boxes (a few numbers per folder) are remembered across visits, so a character seen before needs only its own
// neutral decoded, not every expression scanned again. Keyed by the folder's file list, which carries each file's
// modified time, so replacing or adding a sprite makes the old box unused.
export function boxStore(storage = globalThis.localStorage, name = 'gi-sprite-boxes-v1', limit = 400) {
    let table = null;
    const load = () => { if (table) return table; try { table = JSON.parse(storage?.getItem(name) || '{}'); } catch { table = {}; } if (!table || typeof table !== 'object') table = {}; return table; };
    return {
        get(key) { const box = load()[key]; return Array.isArray(box) && box.length === 4 ? { left: box[0], top: box[1], right: box[2], bottom: box[3] } : undefined; },
        set(key, box) {
            const all = load(); delete all[key]; all[key] = [box.left, box.top, box.right, box.bottom];
            for (const old of Object.keys(all).slice(0, Math.max(0, Object.keys(all).length - limit))) delete all[old];
            try { storage?.setItem(name, JSON.stringify(all)); } catch { /* full or blocked: the box is still used this session */ }
        },
    };
}
const signature = files => { let h = 2166136261; for (const file of files.map(f => f.path).sort()) for (let i = 0; i < file.length; i++) h = Math.imul(h ^ file.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + ':' + files.length; };
const boxKey = box => [box.left, box.top, box.right, box.bottom].map(n => n.toFixed(3)).join(',');
const differs = (a, b, tolerance = .02) => ['left', 'top', 'right', 'bottom'].some(edge => Math.abs(a[edge] - b[edge]) > tolerance);

// Chrome and Edge can crop an image in CSS (object-view-box): nothing is decoded, drawn or encoded again, and the crop is
// ready the moment the box is known. Elsewhere a cropped copy is made on a canvas.
export const supportsViewBox = () => Boolean(globalThis.CSS?.supports?.('object-view-box', 'inset(0%)'));
const insetOf = box => `inset(${(box.top * 100).toFixed(3)}% ${((1 - box.right) * 100).toFixed(3)}% ${((1 - box.bottom) * 100).toFixed(3)}% ${(box.left * 100).toFixed(3)}%)`;
const noPadding = box => box.left < MIN_PADDING && box.top < MIN_PADDING && 1 - box.right < MIN_PADDING && 1 - box.bottom < MIN_PADDING;

// A cropped copy of `src`: {url, aspect}, or null when the padding is too small to matter. With `viewBox`, no copy is made:
// {url: src, aspect, viewBox, box} and the caller sets object-view-box.
async function decodeOnly(src) {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image.naturalWidth && image.naturalHeight ? image : null;
}
async function cropImage(src, mine, box, { viewBox = false } = {}) {
    if (noPadding(box)) return null;
    if (viewBox) return { url: src, aspect: ((box.right - box.left) * mine.width) / ((box.bottom - box.top) * mine.height), viewBox: insetOf(box), box };
    const image = mine.image || await decodeOnly(src);
    if (!image) return null;
    const sx = Math.floor(box.left * mine.width), sy = Math.floor(box.top * mine.height);
    const sw = Math.max(1, Math.ceil(box.right * mine.width) - sx), sh = Math.max(1, Math.ceil(box.bottom * mine.height) - sy);
    const canvas = document.createElement('canvas'); canvas.width = sw; canvas.height = sh;
    canvas.getContext('2d').drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return blob ? { url: URL.createObjectURL(blob), aspect: sw / sh } : null;
}

export function createSpriteTrimmer({ inventory, scan = loadPixels, concurrency = 4, store = boxStore(), crop = cropImage }) {
    let generation = 0;
    // Scan results are only numbers, and a file's address changes when the file does, so they outlive a reset.
    const scans = new Map(), known = new Map(), inflight = new Map(), crops = new Map(), decoded = new Map();
    const scanOnce = (src, knownImage = null) => {
        if (!scans.has(src)) {
            if (scans.size > 3000) scans.delete(scans.keys().next().value);
            scans.set(src, scan(src, knownImage).then(p => { if (p?.image) { decoded.set(src, p.image); if (decoded.size > 6) decoded.delete(decoded.keys().next().value); } return p && { width: p.width, height: p.height, box: opaqueBox(p.data) }; }).catch(() => null));
            scans.get(src).then(result => { if (!result) scans.delete(src); });
        }
        return scans.get(src);
    };
    const yieldIdle = (background = false) => background && typeof globalThis.requestIdleCallback === 'function'
        ? new Promise(resolve => globalThis.requestIdleCallback(resolve, { timeout: 250 }))
        : new Promise(resolve => setTimeout(resolve, 0));
    // The union of every expression's opaque pixels, so all of a character's expressions keep one scale.
    // Null if the caller moved on before it finished (what was scanned is kept for next time).
    function unionBox(dims, files, key, token, background = false) {
        if (inflight.has(key)) return inflight.get(key);
        const promise = (async () => {
            const results = []; let next = 0;
            const workers = Math.min(concurrency, files.length);
            await Promise.all(Array.from({ length: workers }, async () => {
                while (token === generation && next < files.length) {
                    results.push(await scanOnce(files[next++].path));
                    await yieldIdle(background);
                }
            }));
            if (token !== generation) return null;
            const box = unionOf(results.filter(r => r && `${r.width}x${r.height}` === dims).map(r => r.box));
            if (box) { known.set(key, box); store.set(key, box); }
            return box;
        })().finally(() => { if (inflight.get(key) === promise) inflight.delete(key); });
        inflight.set(key, promise);
        return promise;
    }
    const revoke = job => job.then(c => c && !c.viewBox && c.url?.startsWith('blob:') && URL.revokeObjectURL(c.url));
    function cropWith(src, mine, box, viewBox) {
        const id = `${src}|${boxKey(box)}|${viewBox ? 'v' : 'b'}`;
        if (!crops.has(id)) {
            if (crops.size >= 120) {
                const oldestKey = crops.keys().next().value;
                revoke(crops.get(oldestKey));
                crops.delete(oldestKey);
            }
            crops.set(id, crop(src, { ...mine, image: decoded.get(src) }, box, { viewBox }).catch(() => null));
        }
        return crops.get(id);
    }
    return {
        // Resolves to {url, aspect} for a cropped copy, or null to draw the art untouched.
        // With `refine`, the figure is shown at once, cropped to its own outline, and the folder-wide crop follows:
        // refine(promise) is called with it only if it differs noticeably. Without it, the folder-wide crop is awaited.
        async trim(folder, src, { refine, viewBox = false, dims: knownDims, image: knownImage = null } = {}) {
            if (!folder || !src) return null;
            const token = generation;
            // The caller may already know the image's size (it has decoded it); a folder whose box is known then needs no scan at all.
            if (knownDims) {
                const files = await Promise.resolve(inventory(folder)).catch(() => []);
                if (token !== generation) return null;
                const earlyKey = `${folder}|${knownDims}|${signature(files)}`;
                const early = known.get(earlyKey) || store.get(earlyKey);
                const [width, height] = knownDims.split('x').map(Number);
                if (early && width && height) { known.set(earlyKey, early); return cropWith(src, { width, height }, early, viewBox); }
            }
            const mine = await scanOnce(src, knownImage); if (token !== generation || !mine?.box) return null;
            const dims = `${mine.width}x${mine.height}`, files = await Promise.resolve(inventory(folder)).catch(() => []);
            if (token !== generation) return null;
            const key = `${folder}|${dims}|${signature(files)}`;
            let box = known.get(key) || store.get(key);
            if (box) { known.set(key, box); return cropWith(src, mine, box, viewBox); }
            if (!refine) {
                box = await unionBox(dims, files, key, token, false);
                return token === generation && box ? cropWith(src, mine, box, viewBox) : null;
            }
            void unionBox(dims, files, key, token, true).then(union => { if (union && token === generation && differs(union, mine.box)) refine(cropWith(src, mine, union, viewBox)); });
            return cropWith(src, mine, mine.box, viewBox);
        },
        // Changes on every reset, so callers can tell that a crop they were waiting for has been revoked.
        get generation() { return generation; },
        reset() { generation++; inflight.clear(); decoded.clear(); for (const job of crops.values()) revoke(job); crops.clear(); },
    };
}
