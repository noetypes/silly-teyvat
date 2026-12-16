import { mainApiAdapter } from './choices-api.js';
import { createMachine } from './machine.js';

export function mountChoices({ host, getContext, adapter = mainApiAdapter, announce }) {
    const panel = document.createElement('aside');
    panel.id = 'gi-choices';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Suggested replies');
    panel.innerHTML = '<div class="gi-choices-heading"><span class="gi-choice-status" role="status" aria-live="polite"></span><button type="button" class="gi-choice-refresh" title="Regenerate choices" aria-label="Regenerate choices"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 8a8 8 0 1 0 0 8M20 3v6h-6"/></svg></button></div><div class="gi-choice-list qr--buttons"></div>';
    host.append(panel);
    const refresh = panel.querySelector('.gi-choice-refresh');
    const list = panel.querySelector('.gi-choice-list');
    const status = panel.querySelector('.gi-choice-status');
    let lastChat = '', lastLen = -1, lastName, lastMes, lastSwipe, keyId = 0, attemptedId = -1;
    let enabled = false;
    let eligible = false;
    let choices = [];
    let error = '';
    let timer = 0;
    let timeout = 0;
    let controller;
    let revision = 0;
    let lastSync;
    let lastRendered = null;
    let disposed = false;
    const identity = ctx => `${ctx.getCurrentChatId?.() ?? ctx.chatId ?? ''}\0${ctx.characterId ?? ''}\0${ctx.groupId ?? ''}`;
    const abortRequest = () => { clearTimeout(timeout); timeout = 0; controller?.abort(); controller = undefined; };
    const phase = createMachine({
        name: 'choices',
        initial: 'idle',
        states: {
            idle: { on: { QUEUE: 'queued', LOAD: 'loading', SEND: 'sending', CANCEL: { target: 'idle', internal: true } } },
            queued: {
                enter() { clearTimeout(timer); timer = setTimeout(generate, 450); },
                exit() { clearTimeout(timer); timer = 0; },
                on: { QUEUE: 'queued', LOAD: 'loading', SEND: 'sending', CANCEL: 'idle' },
            },
            loading: {
                exit: abortRequest,
                on: { DONE: 'idle', CANCEL: 'idle' },
            },
            sending: { on: { DONE: 'idle' } },
        },
    });
    const busy = () => phase.is('loading');
    const sending = () => phase.is('sending');
    function render() {
        const isBusy = busy(), isSending = sending();
        if (lastRendered && lastRendered.enabled === enabled && lastRendered.eligible === eligible && lastRendered.busy === isBusy
            && lastRendered.sending === isSending && lastRendered.choices === choices && lastRendered.error === error) return;
        lastRendered = { enabled, eligible, busy: isBusy, sending: isSending, choices, error };
        panel.hidden = !enabled || !eligible;
        panel.setAttribute('aria-busy', String(isBusy));
        refresh.disabled = isBusy || isSending || !eligible;
        status.textContent = error || (isBusy ? 'Finding replies…' : isSending ? 'Sending…' : '');
        status.classList.toggle('gi-choice-error', Boolean(error));
        list.replaceChildren(...choices.map(text => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'gi-choice qr--button';
            button.textContent = text;
            button.setAttribute('aria-label', text);
            button.disabled = isBusy || isSending;
            button.addEventListener('click', () => send(text));
            return button;
        }));
    }
    function cancel() {
        revision++;
        if (phase.is('queued', 'loading')) phase.send('CANCEL');
    }
    async function generate() {
        if (disposed || !enabled || !eligible || phase.is('loading', 'sending')) return;
        const version = ++revision;
        phase.send('LOAD');
        const request = new AbortController();
        controller = request;
        const signal = request.signal;
        timeout = setTimeout(() => request.abort(new Error('Choices timed out. Try refreshing.')), 45000);
        error = '';
        render();
        try {
            const result = await adapter.generate(getContext(), signal);
            if (version !== revision) return;
            signal.throwIfAborted();
            choices = result;
            announce('Three suggested replies ready. Selecting one sends it.');
        } catch (cause) {
            if (version !== revision) return;
            error = signal.aborted ? 'Choices timed out. Try refreshing.' : cause.message || 'Could not generate choices. Try refreshing.';
        } finally {
            if (version === revision) { phase.send('DONE'); render(); }
        }
    }
    async function send(text) {
        if (phase.is('loading', 'sending') || !enabled || !eligible) return;
        const origin = lastChat;
        const originKey = keyId;
        phase.send('SEND');
        error = '';
        render();
        try {
            await adapter.send(getContext(), text, () => enabled && identity(getContext()) === origin);
            if (identity(getContext()) === origin && keyId === originKey) { choices = []; eligible = false; }
        } catch (cause) {
            if (identity(getContext()) === origin) error = cause.message || 'Could not send this reply.';
        } finally {
            phase.send('DONE');
            if (!disposed) {
                if (lastSync) sync(lastSync);
                else render();
            }
        }
    }
    function sync({ on, generating }) {
        if (disposed) return;
        lastSync = { on, generating };
        const ctx = getContext();
        const latest = ctx.chat?.at(-1);
        const nextChat = identity(ctx), nextLen = ctx.chat?.length ?? 0;
        const nextName = latest?.name, nextMes = latest?.mes, nextSwipe = latest?.swipe_id;
        const keyChanged = nextChat !== lastChat || nextLen !== lastLen || nextName !== lastName || nextMes !== lastMes || nextSwipe !== lastSwipe;
        const nextEligible = Boolean(on && !generating && latest && !latest.is_user && !latest.is_system && latest.mes?.trim());
        if (keyChanged || enabled !== on || eligible && !nextEligible) {
            cancel();
            choices = [];
            error = '';
            if (keyChanged) {
                lastChat = nextChat; lastLen = nextLen; lastName = nextName; lastMes = nextMes; lastSwipe = nextSwipe;
                keyId++;
            }
        }
        enabled = on;
        const becameEligible = !eligible && nextEligible;
        eligible = nextEligible;
        if (eligible && !phase.is('loading', 'sending') && (becameEligible || attemptedId !== keyId)) {
            attemptedId = keyId;
            phase.send('QUEUE');
        }
        render();
    }
    refresh.addEventListener('click', generate);
    return {
        sync,
        reset() { cancel(); lastChat = ''; lastLen = -1; lastName = lastMes = lastSwipe = undefined; keyId++; attemptedId = -1; eligible = false; choices = []; error = ''; render(); },
        dispose() { disposed = true; lastSync = undefined; cancel(); enabled = false; panel.remove(); },
    };
}
