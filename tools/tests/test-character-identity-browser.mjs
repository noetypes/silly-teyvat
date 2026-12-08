import fs from 'node:fs';
import {createRequire} from 'node:module';

const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({headless:true,channel:'chrome'});
const output=process.env.IDENTITY_VERIFY_OUTPUT || 'work/identity-upgrade';
fs.mkdirSync(output,{recursive:true});
const base=process.env.IDENTITY_PREVIEW_URL || 'http://127.0.0.1:8000/scripts/extensions/third-party/genshin-dialogue-ui';
const names=process.argv.slice(2);
const suites=names.length?names:['identity','persona','persona-link','media','travel','cast','arrival','encounter-fix','combat','battle','send-attack','staging','world','wardrobe','music'];
const results=[];
try{
    for(const suite of suites){
        const page=await browser.newPage(),errors=[];
        await page.addInitScript(()=>{
            window.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),16);
            window.cancelAnimationFrame=clearTimeout;
        });
        page.on('pageerror',error=>errors.push(error.message));
        try{
            await page.goto(base+'/preview.html');
            await page.waitForFunction(()=>document.body.classList.contains('gi-enabled'));
            await page.evaluate(async()=>{
                (await import('./index.js')).dispose();
                document.body.classList.add('gi-enabled','gi-scene');
            });
            const result=await page.evaluate(async name=>{
                const mod=await import('./preview-'+name+'-tests.js');
                const run=Object.values(mod).find(value=>typeof value==='function');
                let timer;
                try{return await Promise.race([run(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Suite timed out')),30000);})]);}
                finally{clearTimeout(timer);}
            },suite);
            const output=Array.isArray(result)?result.join('\n'):result;
            const count=(output.match(/\bPASS /g)||[]).length;
            const ok=count>0&&!/\b(?:FAIL|ERROR)\b/.test(output);
            results.push({suite,ok,count,output,errors});
            console.log(suite,ok?'PASS':'FAIL',count,ok?'':output);
        }catch(error){
            results.push({suite,ok:false,error:error.message,errors});
            console.log(suite,'ERROR',error.message.slice(0,1500));
        }finally{await page.close();}
    }
    fs.writeFileSync(output+'/checks.json',JSON.stringify(results,null,2));
}finally{await browser.close();}
if(results.some(result=>!result.ok))process.exitCode=1;
