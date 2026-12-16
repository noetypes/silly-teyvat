/* Uses the active main Chat Completion connection with request-local settings, or a saved Connection
   Manager profile chosen in Silly Teyvat settings (Teyvat Choices → Connection). */
import { promptText } from './prompt-templates.js';
import { stripTrustTags } from './trust-tags.js';

function parseChoices(text) {
    const clean = String(text).replace(/<think>[\s\S]*?<\/think>/gi, '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    let choices;
    try { choices = JSON.parse(clean); }
    catch {
        // Models often introduce the list in a sentence; the array itself is still valid.
        const start = clean.indexOf('['), end = clean.lastIndexOf(']');
        try { choices = JSON.parse(clean.slice(start, end + 1)); } catch { throw new Error('The model did not return three choices. Try refreshing.'); }
    }
    if (!Array.isArray(choices) || choices.length !== 3 || choices.some(value => typeof value !== 'string' || !value.trim() || value.trim().length > 200)) {
        throw new Error('The model did not return three short choices. Try refreshing.');
    }
    choices = choices.map(value => value.trim());
    if (new Set(choices.map(value => value.toLowerCase())).size !== 3) throw new Error('The model repeated a choice. Try refreshing.');
    return choices;
}

export function choicePrompt(ctx) {
    const character = ctx.characters?.[ctx.characterId];
    const recent = ctx.chat.filter(message => !message.is_system && typeof message.mes === 'string').slice(-10)
        .map(message => ({ speaker: message.name, text: stripTrustTags(message.mes).slice(-1800) }));
    const system = promptText(ctx, 'choices');
    return [
        { role: 'system', content: ctx.substituteParams ? ctx.substituteParams(system) : system },
        { role: 'user', content: JSON.stringify({ player: ctx.name1, character: ctx.name2, personality: String(character?.data?.personality || character?.personality || '').slice(0, 1200), conversation: recent }) },
    ];
}

// Keep SillyTavern's provider/model choice, including future models. Custom
// gateways may explicitly select a different field in their YAML.
function setTokenLimit(data, yaml, maxTokens, prepareCustom) {
    let completion = data.max_completion_tokens != null;
    if (data.chat_completion_source === 'custom') {
        const parsed = data.custom_include_body ? yaml.parse(data.custom_include_body) : {};
        const entries = Array.isArray(parsed) ? parsed : [parsed];
        const extra = Object.assign(Object.create(null), ...entries.filter(item => item && typeof item === 'object' && !Array.isArray(item)));
        const excluded = data.custom_exclude_body ? yaml.parse(data.custom_exclude_body) : [];
        const keys = Array.isArray(excluded) ? excluded : typeof excluded === 'string' ? [excluded] : Object.keys(excluded || {});
        if (keys.includes('max_tokens') !== keys.includes('max_completion_tokens')) completion = keys.includes('max_tokens');
        else if (extra.max_completion_tokens != null) completion = true;
        else if (extra.max_tokens != null) completion = false;
        delete extra.max_tokens;
        delete extra.max_completion_tokens;
        // Neither limit can be removed by the backend, including on a retry.
        const required = new Set(['max_tokens', 'max_completion_tokens']);
        prepareCustom?.(extra, required);
        data.custom_exclude_body = JSON.stringify(keys.filter(key => !required.has(key)));
        data.custom_include_body = JSON.stringify(extra);
    }
    delete data.max_tokens;
    delete data.max_completion_tokens;
    data[completion ? 'max_completion_tokens' : 'max_tokens'] = maxTokens;
}

export function finalizeChoiceRequest(data, yaml, maxTokens = 240) {
    return finalizeReasoningRequest(data, yaml, maxTokens, true);
}

// Preserve the player's reasoning preferences unless explicitly bypassing them.
export function finalizeReasoningRequest(data, yaml, maxTokens, bypass = false) {
    Object.assign(data, { stream: false, n: 1, tools: [], enable_web_search: false });
    delete data.tool_choice;
    if (bypass) Object.assign(data, { include_reasoning: false, reasoning_effort: 'none', stop: [] });
    setTokenLimit(data, yaml, maxTokens, (extra, required) => {
        for (const key of ['messages', 'prompt', 'model', 'stream', 'n', 'tools', 'tool_choice', 'enable_web_search']) delete extra[key];
        if (!bypass) return;
        for (const key of ['messages', 'model', 'stream', 'thinking', 'reasoning', 'reasoning_effort', 'enable_thinking']) required.add(key);
        for (const key of ['stop', 'thinking', 'reasoning', 'reasoning_effort', 'include_reasoning', 'enable_thinking']) delete extra[key];
        if (/deepseek/i.test(data.model)) {
            extra.thinking = { type: 'disabled' };
            delete data.reasoning_effort;
        } else {
            extra.reasoning_effort = 'none';
            extra.enable_thinking = false;
        }
        extra.reasoning = { enabled: false, exclude: true };
    });
    return data;
}

// Connection Manager wraps provider messages in Error.cause. A field name in
// an invalid-value error is insufficient evidence to change the parameter.
function rejectsTokenField(error, field, alternate) {
    const detail = error?.cause ?? error;
    const message = String(detail?.message ?? detail).toLowerCase().replace(/['"`]/g, '');
    const code = detail?.code || detail?.type || '';
    if (/quota|rate.limit|timed? ?out|invalid.value|out.of.range|context.length|must be (an? |at least |between |less |greater )/i.test(code + ' ' + message)) return false;
    if (detail?.param && detail.param !== field) return false;
    if (detail?.param === field && /^(unsupported|unknown|unrecognized)_(parameter|field|argument)$/.test(code)) return true;
    const unsupported = new RegExp('\\b(unsupported|unknown|unrecognized|unexpected) (request )?(parameter|field|argument|key)( supplied)?[: ]+\\b' + field + '\\b');
    const rejected = new RegExp('\\b' + field + '\\b (is )?(not supported|unsupported|unrecognized|not allowed)\\b');
    const requested = new RegExp('\\b(use ' + alternate + '( instead)?[.!]?$|' + alternate + ' is required\\b)');
    return unsupported.test(message) || rejected.test(message) || requested.test(message);
}

async function sendWithTokenFallback(body, signal, send, canRetry = true) {
    signal.throwIfAborted();
    try { return await send(body); }
    catch (error) {
        signal.throwIfAborted();
        const completion = body.max_completion_tokens != null;
        const field = completion ? 'max_completion_tokens' : 'max_tokens';
        const alternate = completion ? 'max_tokens' : 'max_completion_tokens';
        if (!canRetry || !rejectsTokenField(error, field, alternate)) throw error;
        const retry = { ...body, [alternate]: body[field] };
        delete retry[field];
        return send(retry);
    }
}

export function sendMainRequest(ctx, body, signal, bypass, canRetry, describeError) {
    return sendWithTokenFallback(body, signal, async payload => {
        const response = await fetch('/api/backends/chat-completions/generate', {
            method: 'POST', headers: ctx.getRequestHeaders(), body: JSON.stringify(payload), signal,
        });
        const result = await response.json().catch(() => null);
        if (response.ok && result && !result.error) return result;
        const error = new Error(describeError(response.status));
        if (!result?.error || result.quota_error || !(response.ok || [400, 422, 500].includes(response.status))) throw error;
        const detail = result.error === true ? result : result.error;
        const message = detail.message ?? (typeof detail === 'string' ? detail : '');
        // ST can redact a provider refusal to these two responses. Retain the
        // original reasoning retry for them, but never infer a token key from them.
        const opaque = (result.error === true && !message && !detail.code && !detail.param && !detail.type)
            || (response.ok && result.quota_error === false && message === 'Bad Request');
        const reasoning = /^(reasoning(_effort)?|thinking|enable_thinking)$/i.test(detail.param)
            || (!/max_(completion_)?tokens|quota|timed? ?out|rate.limit/i.test(message)
                && /reasoning|thinking/i.test(message) && /required|not supported|unsupported|cannot|disabled|must/i.test(message));
        if (bypass && payload === body && (opaque || reasoning)) return { error };
        error.cause = detail;
        throw error;
    }, canRetry);
}

// Models that refused a request with reasoning off, remembered until the page reloads. The
// reasoning retry shares its single retry slot with token-field correction.
export const reasoningRequired = new Set();
export async function preferReasoningOff(model, prefer, ask, signal) {
    const off = prefer && !reasoningRequired.has(model);
    const first = await ask(off, true);
    if (!first?.error || !off) return first;
    signal?.throwIfAborted();
    const retry = await ask(false, false);
    if (!retry?.error) reasoningRequired.add(model);
    return retry;
}

// Connection Manager always supplies max_tokens, even when the preset builder
// selected max_completion_tokens. Build the preset once for the profile's own
// source, then pass the budget through the service's final payload overrides.
export async function sendProfileRequest(ctx, service, profileId, messages, maxTokens, signal) {
    const prompt = service.constructPrompt(messages, profileId);
    const options = { stream: false, signal };
    const profile = service.getProfile(profileId);
    const { selected, source } = service.validateProfile(profile);
    signal.throwIfAborted();
    if (selected !== 'openai') return service.sendRequest(profileId, prompt, maxTokens, options);

    const preset = profile.preset && ctx.getPresetManager('openai')?.getCompletionPresetByName(profile.preset);
    const settings = { chat_completion_source: source, openai_max_tokens: maxTokens };
    let overrides;
    if (preset) {
        overrides = await ctx.ChatCompletionService.presetToGeneratePayload(preset, settings, {
            model: profile.model, messages: prompt, stream: false,
        });
        // Keep Connection Manager's URL, proxy and prompt processing precedence.
        if (profile['api-url']) {
            for (const key of ['custom_url', 'vertexai_region', 'zai_endpoint', 'siliconflow_endpoint', 'minimax_endpoint', 'pollinations_endpoint']) delete overrides[key];
        }
        if (profile.proxy) {
            delete overrides.reverse_proxy;
            delete overrides.proxy_password;
        }
        if (profile['prompt-post-processing'] !== undefined) delete overrides.custom_prompt_post_processing;
        const { yaml } = await import('../../../../lib.js');
        setTokenLimit(overrides, yaml, maxTokens);
    } else {
        // A bare profile must not inherit main connection credentials or settings.
        const { createGenerationParameters } = await import('../../../openai.js');
        const { generate_data } = await createGenerationParameters(settings, profile.model, 'quiet', []);
        overrides = generate_data.max_completion_tokens != null ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens };
    }
    return sendWithTokenFallback(overrides, signal, body => service.sendRequest(
        profileId, prompt, maxTokens, { ...options, includePreset: false },
        { ...body, max_tokens: body.max_tokens }, // undefined clears Connection Manager's default
    ));
}

// A saved profile keeps Choices off the roleplay connection. Reasoning models spend part of the
// budget thinking, so this allows more tokens than the main path; the reply is still three lines.
async function generateWithProfile(ctx, profileId, signal) {
    const { ConnectionManagerRequestService: service } = await import('../../shared.js');
    const profile = ctx.extensionSettings.connectionManager?.profiles?.find(p => p.id === profileId);
    if (!profile) throw new Error('The Teyvat Choices connection profile no longer exists. Choose another in Silly Teyvat settings.');
    let result;
    try { result = await sendProfileRequest(ctx, service, profileId, choicePrompt(ctx), 600, signal); }
    catch (cause) { if (signal.aborted) throw cause; throw new Error(`Choices could not be generated with ${profile.name || 'the selected profile'}. ${cause?.message || ''}`.trim()); }
    signal.throwIfAborted();
    return parseChoices(typeof result === 'string' ? result : result?.content);
}

export const mainApiAdapter = {
    async generate(ctx, signal) {
        const profileId = ctx.extensionSettings?.genshin_dialogue_ui?.choicesProfile;
        if (profileId) return generateWithProfile(ctx, profileId, signal);
        if (ctx.mainApi !== 'openai') throw new Error('Teyvat Choices needs a Chat Completion main API, or a Choices connection profile in Silly Teyvat settings.');
        const [{ oai_settings, getChatCompletionModel, createGenerationParameters }, { yaml }] = await Promise.all([
            import('../../../openai.js'), import('../../../../lib.js'),
        ]);
        const prompt = choicePrompt(ctx), model = getChatCompletionModel(oai_settings);
        // Reasoning off is cheaper and faster; a model that refuses it is asked again with it on,
        // with room for the thinking it then does.
        const ask = async (off, canRetry) => {
            const settings = structuredClone(oai_settings);
            Object.assign(settings, { stream_openai: false, openai_max_tokens: off ? 240 : 600, n: 1, function_calling: false, enable_web_search: false });
            if (off) Object.assign(settings, { show_thoughts: false, reasoning_effort: 'none' });
            const { generate_data } = await createGenerationParameters(settings, getChatCompletionModel(settings), 'quiet', prompt);
            const body = off ? finalizeChoiceRequest(generate_data, yaml) : finalizeReasoningRequest(generate_data, yaml, 600);
            return sendMainRequest(ctx, body, signal, off, canRetry,
                status => `Choices could not be generated (HTTP ${status}). Check your main API connection and refresh.`);
        };
        const data = await preferReasoningOff(model, ctx.extensionSettings?.genshin_dialogue_ui?.choicesBypassReasoning !== false, ask, signal);
        if (data.error) throw new Error('The main API could not generate choices. Check its connection and refresh.');
        const content = ctx.extractMessageFromData(data, 'openai');
        return parseChoices(content);
    },
    async send(ctx, text, isCurrent) {
        const { sendMessageAsUser } = await import('../../../../script.js');
        if (!isCurrent()) return;
        // Pass model text as data, never interpolate it into a slash command.
        const sent=await sendMessageAsUser(text, '');
        if (!isCurrent()) return;
        const input = document.querySelector('#send_textarea');
        if (input) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
        if(!shouldGenerateAfterSend(sent))return;
        await ctx.generate('normal', { automatic_trigger: true });
    },
};

export function shouldGenerateAfterSend(message){const attack=message?.extra?.silly_teyvat_send_attack;return !attack || attack.status==='declined' || attack.status==='resolved'&&!attack.defeated&&!attack.wiped;}
