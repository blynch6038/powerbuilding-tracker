import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
const server=spawn('pnpm',['exec','vite','--host','127.0.0.1','--port','4173'],{stdio:'ignore'});
let browser;
try {
 for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:4173/scripts/pb2-browser-fixture.html')).ok)break}catch{} await new Promise(r=>setTimeout(r,250))}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:4173')?r.continue():r.abort());
 await page.goto('http://127.0.0.1:4173/scripts/pb2-browser-fixture.html');
 await page.getByRole('dialog').waitFor();
 assert.equal(await page.getByText('Fixture Held',{exact:true}).count(),0);
 assert.equal(await page.getByText('Fixture Band',{exact:true}).count(),0);
 await page.getByLabel('Equipment').selectOption('Dumbbell');assert.equal(await page.getByText('Fixture Cable Press',{exact:false}).count(),0);
 await page.getByLabel('Muscle group').selectOption('chest');
 await page.getByLabel('Search exercises').fill('alias press');
 await page.getByRole('button',{name:/Fixture Dumbbell Press/}).click();
 await page.getByRole('button',{name:'Apply to this workout'}).click();await page.getByRole('alert').waitFor();
 await page.getByLabel('Target reps or range').fill('10-12');
 await page.getByLabel('Target RPE (1–10)').fill('7');
 await page.getByLabel('Counting').selectOption('each');
 await page.getByRole('button',{name:'Apply to this workout'}).click();
 await page.getByRole('heading',{name:'Fixture Dumbbell Press',exact:true}).waitFor();
 const selected=JSON.parse(await page.getByTestId('prescription').innerText());
 assert.equal(selected.loadUnit,'lb / hand');assert.equal(selected.load,undefined);assert.equal(selected.reps,'10-12');
 assert.equal(selected.catalogRelease,'v0.4');assert.equal(await page.getByTestId('sets').innerText(),'3');
 await page.getByRole('button',{name:'Browse again'}).click();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.equal(JSON.parse(await page.getByTestId('prescription').innerText()).id,'pb-fixture-dumbbell');
 assert.deepEqual(errors,[]);
 console.log('PASS PB2 mobile-web catalog search, equipment and muscle filters, alias, held/unsupported suppression, explicit prescription, cancel, preserved set count and no load transfer.');
 await context.close();
}finally{if(browser)await browser.close();server.kill()}
