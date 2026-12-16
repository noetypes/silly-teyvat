// Run against a disposable SillyTavern server (no installed extension or credentials needed).
// ST_SERVER=http://127.0.0.1:8002 CHROME_PATH=/path/to/chrome node tools/tests/test-token-limits-browser.mjs
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const {chromium} = createRequire(import.meta.url)('playwright');
const server = new URL(process.env.ST_SERVER || 'http://127.0.0.1:8002');
assert.ok(['localhost', '127.0.0.1'].includes(server.hostname) && server.port && server.port !== '8000');
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
try {
    const page = await browser.newPage();
    const requests = [];
    let failures = [], classify;
    // Load the working tree at its installed module depth. Use SillyTavern's real imports.
    await page.route('**/scripts/extensions/third-party/teyvat-test/*.js', route => {
        const name = new URL(route.request().url()).pathname.split('/').pop();
        return route.fulfill({path: fileURLToPath(new URL('../../extension/genshin-dialogue-ui/' + name, import.meta.url))});
    });
    await page.route('**/api/backends/chat-completions/generate', route => {
        const body = route.request().postDataJSON();
        requests.push(body);
        const failure = failures[requests.length - 1];
        if (failure) return route.fulfill(failure);
        const content = classify ? 'Beach' : '["One","Two","Three"]';
        return route.fulfill({json: {choices: [{message: {content}}]}});
    });
    await page.route('**/api/settings/get', async route => {
        const response = await route.fetch();
        const json = await response.json();
        json.settings = JSON.stringify({...JSON.parse(json.settings), firstRun:false});
        return route.fulfill({response, json});
    });
    await page.route('**/api/settings/save', route => route.fulfill({json: {}}));
    await page.goto(server.href);
    await page.waitForFunction(() => window.SillyTavern?.getContext()?.CONNECT_API_MAP?.openai);
    await page.evaluate(() => new Promise((resolve,reject) => {
        setTimeout(() => reject(new Error('SillyTavern startup timed out')),30000);
        const {eventSource,eventTypes} = SillyTavern.getContext();
        eventSource.once(eventTypes.APP_READY,resolve);
    }));
    const run = test => page.evaluate(async ({source,model,profile,mode,classify,override}) => {
        const ctx = SillyTavern.getContext();
        const {oai_settings} = await import('/scripts/openai.js');
        const {mainApiAdapter,reasoningRequired} = await import('/scripts/extensions/third-party/teyvat-test/choices-api.js');
        const {createMediaAdapter} = await import('/scripts/extensions/third-party/teyvat-test/media-store.js');
        reasoningRequired.clear();
        const settings = {
            chat_completion_source: source, [source + '_model']: model, openai_max_tokens: 8192,
            reasoning_effort: mode === 'off' ? 'none' : 'medium',
            custom_include_body: override ? 'max_completion_tokens: 9000\nx_test: 42' : 'x_test: 42',
            custom_exclude_body: override ? '- max_tokens' : '',
        };
        Object.assign(oai_settings, settings);
        const saved = profile !== 'main';
        if (saved) {
            oai_settings.chat_completion_source = source === 'openai' ? 'custom' : 'openai';
            const {presets,preset_names} = ctx.getPresetManager('openai').getPresetList();
            preset_names.teyvatTest = presets.push(settings) - 1;
            ctx.extensionSettings.connectionManager.profiles = [{
                id: 'test', api: source, model, preset: profile === 'preset' ? 'teyvatTest' : undefined,
                'api-url': 'http://127.0.0.1:9999', 'secret-id': 'fixture',
            }];
        }
        ctx.extensionSettings.genshin_dialogue_ui = {
            choicesBypassReasoning: mode !== 'on', cgBypassReasoning: mode !== 'on',
            choicesProfile: saved ? 'test' : '', cgClassifier: saved ? 'profile' : 'main', cgProfile: 'test',
        };
        const local = {...ctx, mainApi:'openai', chat:[]};
        const signal = new AbortController().signal;
        if (classify) return createMediaAdapter(() => local).classifyCG(local, {mes:'Waves'}, [{label:'Beach',id:'scene'}], signal);
        return mainApiAdapter.generate(local, signal);
    }, test);

    const denial = (error, status = 400) => ({status, json: {error}});
    const reasoning = denial({message: 'Reasoning cannot be disabled', param: 'reasoning_effort'});
    const cases = [
        ['openai','gpt-5.6',true], ['openai','gpt-6-astra',true], ['openai','o1',true],
        ['openai','o3-mini',true], ['azure_openai','o4-mini',true],
        ['openrouter','openai/o3',true], ['openrouter','openai/gpt-5-mini',true],
        ['openai','gpt-4o',false], ['deepseek','deepseek-chat',false],
        ['openrouter','vendor/other',false], ['custom','gpt-5.6',false],
        ['custom','gateway-alias',true,true],
    ];
    let passed = 0;
    for (const [source,model,completion,override] of cases) {
        for (const profile of ['main','preset','bare']) {
            if (override && profile === 'bare') continue; // no YAML without a preset
            for (classify of [false,true]) for (const mode of ['off','on','retry']) {
                if (profile !== 'main' && mode === 'retry') continue;
                failures = mode === 'retry' ? [reasoning] : [];
                requests.length = 0;
                const test = {source,model,profile,mode,classify,override};
                const label = JSON.stringify(test);
                const result = await run(test);
                assert.deepEqual(result, classify ? 'scene' : ['One','Two','Three'], label);
                const off = classify ? 100 : 240, on = classify ? 512 : 600;
                const budgets = profile !== 'main' ? [classify ? 256 : 600] : failures.length ? [off,on] : [mode === 'off' ? off : on];
                assert.deepEqual(requests.map(body => [body.max_tokens,body.max_completion_tokens]),
                    budgets.map(n => completion ? [undefined,n] : [n,undefined]), label);
                for (const body of requests) {
                    assert.equal(body.chat_completion_source,source,label);
                    assert.equal(body.model,model,label);
                    assert.equal(body.stream,false,label);
                    if (profile !== 'main') assert.equal(body.secret_id,'fixture',label);
                    if (source === 'openai' && profile !== 'bare') {
                        const offRequest = mode === 'off' || (mode === 'retry' && body === requests[0]);
                        assert.equal(body.reasoning_effort,offRequest ? 'none' : 'medium',label);
                    }
                    if (source === 'custom' && profile !== 'bare') {
                        assert.doesNotMatch(body.custom_include_body,/max_(completion_)?tokens/,label);
                        assert.match(body.custom_include_body,/x_test/,label);
                        assert.doesNotMatch(body.custom_exclude_body,completion ? /max_completion_tokens/ : /max_tokens/,label);
                    }
                }
                passed++;
            }
        }
    }
    // An unrecognized model on a gateway that expects the opposite field.
    for (classify of [false,true]) for (const profile of ['main','preset']) {
        for (const override of [false,true]) for (const mode of ['off','on']) {
            const test = {source:'custom',model:'unfamiliar-model',profile,mode,classify,override};
            const field = override ? 'max_completion_tokens' : 'max_tokens';
            const alternate = override ? 'max_tokens' : 'max_completion_tokens';
            const error = {message: mode === 'off' ? `Use '${alternate}' instead.` : `'${field}' is not supported for this reasoning model.`};
            // The profile service exposes only the provider message via Error.cause.
            failures = [denial(profile === 'main' && mode === 'off' ? {code:'unsupported_parameter',param:field} : error, mode === 'on' ? 200 : 422)];
            requests.length = 0;
            assert.deepEqual(await run(test),classify ? 'scene' : ['One','Two','Three']);
            assert.equal(requests.length,2);
            const [first,second] = requests;
            const budget = profile === 'preset' ? (classify ? 256 : 600) : mode === 'off' ? (classify ? 100 : 240) : (classify ? 512 : 600);
            assert.equal(first[field],budget);
            assert.ok(!(alternate in first));
            const expected = {...first, [alternate]:budget};
            delete expected[field];
            assert.deepEqual(second,expected,'only the token key changes');
            assert.doesNotMatch(second.custom_exclude_body,/max_(completion_)?tokens/);
            passed++;
        }
    }
    const unsupported = denial({message:'Unrecognized request argument supplied: max_tokens'});
    for (classify of [false,true]) for (const errors of [
        [denial({message:'Bad Request'})], [denial({message:'Service unavailable'},500)],
        [denial({message:'Request timed out waiting for reasoning'})],
        [denial({message:'max_tokens must be an integer'})],
        [denial({message:'Request timed out'})],
        [denial({message:'Model reasoning quota exceeded'})],
        [denial({message:'Insufficient quota'},429)],
        [denial({message:'Unsupported parameter: temperature'})],
        [denial({param:'max_tokens',code:'invalid_value',message:'max_tokens must be positive'})],
        [denial({param:'max_completion_tokens',code:'unsupported_parameter'})],
        [unsupported,denial({message:'Unsupported parameter: max_completion_tokens'})],
        [reasoning,unsupported], [unsupported,reasoning],
    ]) {
        failures = errors;
        requests.length = 0;
        await assert.rejects(run({source:'openai',model:'unfamiliar-model',profile:'main',mode:'off',classify}));
        assert.equal(requests.length,errors.length,JSON.stringify(errors));
        passed++;
    }
    console.log(passed, 'SillyTavern Choices and CG request cases passed.');
} finally {
    await browser.close();
}
