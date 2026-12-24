// Local, isolated browser QA. This never opens an SSH or VNC connection.
const {createRequire}=require('node:module');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const load=process.env.PI_RELAY_NODE_MODULES?createRequire(path.join(process.env.PI_RELAY_NODE_MODULES,'package.json')):require;
const {chromium}=load('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PI_RELAY_CHROME?{executablePath:process.env.PI_RELAY_CHROME}:{})});
 try{
  const page=await browser.newPage({viewport:{width:900,height:760}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Content Security Policy/i.test(m.text()))errors.push(m.text());});
  const output=path.resolve(__dirname,'../qa');fs.mkdirSync(output,{recursive:true});
  await page.goto(process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/?design=1&viewer-update=1');
  await page.getByRole('heading',{name:'Pi Relay',exact:true}).waitFor();
  assert.equal(await page.locator('.agent-logo').count(),0);
  assert.equal(await page.locator('.agent .avatar').count(),2);
  const vncButton=await page.locator('.screen-button').boundingBox(),settingsButton=await page.getByRole('button',{name:'Einstellungen',exact:true}).boundingBox(),badge=await page.locator('.screen-button .vnc-badge').boundingBox();
  assert(vncButton.width>settingsButton.width&&badge.x+badge.width<=vncButton.x+vncButton.width,'Wider VNC control contains its badge');
  assert.equal(await page.locator('.connection-hint').count(),0);
  const ip=await page.locator('.device-copy .ip').boundingBox();
  const deviceStatus=await page.locator('.device-copy .device-state').boundingBox();
  assert(deviceStatus.y>=ip.y+ip.height&&deviceStatus.x===ip.x,'Device status sits directly below the IP');
  assert.equal(await page.getByRole('button',{name:'Ersatzzugang ausklappen'}).getAttribute('aria-expanded'),'false');
  assert.equal((await page.locator('#backup-accesses').boundingBox()).height,0);
  assert.equal(await page.locator('.sessions>.session').first().evaluate(e=>getComputedStyle(e).borderBottomWidth),'0px','No duplicate divider below MeinPi');
  assert.equal(await page.locator('.agents-strip').evaluate(e=>getComputedStyle(e).borderTopWidth),'1px');
  await page.waitForTimeout(300);
  const compactBox=await page.locator('.panel-viewport').boundingBox();
  const primaryBox=await page.locator('.sessions').boundingBox(),companionsBox=await page.locator('.agents-strip').boundingBox();
  assert(companionsBox.y-primaryBox.y-primaryBox.height<20,'Companions immediately follow the access rows');
  // No info control beside the board name; its hints live in the titles of the address pencil and the access buttons.
  assert.equal(await page.locator('.device-info,#connection-help,.ip-hint').count(),0);
  assert((await page.getByRole('button',{name:'Pi-Adresse ändern'}).getAttribute('title')).includes('neue IP aus dem Router'));
  // Pencil fades in on hover of the address and edits it inline.
  assert.equal(await page.locator('.ip-edit').evaluate(e=>getComputedStyle(e).opacity),'0');
  await page.locator('.ip-row').hover();await page.waitForFunction(()=>getComputedStyle(document.querySelector('.ip-edit')).opacity==='1',null,{timeout:3000}).catch(()=>{});
  assert.equal(await page.locator('.ip-edit').evaluate(e=>getComputedStyle(e).opacity),'1','Pencil fades in on hover');
  await page.getByRole('button',{name:'Pi-Adresse ändern'}).click();
  await page.getByLabel('Pi-Adresse').fill('1.2.3.4 -oProxyCommand=x');
  assert.equal(await page.getByRole('button',{name:'Adresse speichern'}).isEnabled(),false,'Invalid addresses cannot be saved');
  await page.getByLabel('Pi-Adresse').press('Escape');
  assert.equal(await page.locator('.ip-row .ip').innerText(),'192.168.1.50','Escape cancels');
  // Board facts from the Pi: model without "Model B Rev", RAM rounded to the board size, drive size and type.
  assert.equal(await page.locator('.device-title h2').innerText(),'Raspberry Pi 5');
  // Drive first; a pointer entry from the left turns it to RAM, an entry from the right turns it back.
  assert.equal(await page.locator('.spec-flip').getAttribute('data-face'),'front');
  assert.equal(await page.locator('.spec-front').innerText(),'128GB USB');assert.equal(await page.locator('.spec-back').innerText(),'16GB RAM');
  {const route=await page.locator('.session-line.first').evaluate(e=>[getComputedStyle(e).borderLeftStyle,getComputedStyle(e,'::after').animationName]);assert.deepEqual(route,['solid','route-ping'],'Connected first route is solid with a ping-and-answer shimmer');
   {const box=await page.locator('.check-label.check-after').evaluate(e=>[e.querySelector('.check-visual').getBoundingClientRect().left,e.getBoundingClientRect().left]);assert(box[0]>box[1]+40,'Minimiert-starten box sits right of its text');}
   assert.equal(await page.locator('.brand div>span').evaluate(e=>getComputedStyle(e).fontWeight),'700','Subtitle is bold');}
  {const [num,unit,title]=await page.evaluate(()=>[document.querySelector('.spec-back .spec-num'),document.querySelector('.spec-back .spec-unit'),document.querySelector('.device-copy h2')].map(e=>parseFloat(getComputedStyle(e).fontSize)));assert(Math.abs(num-title)<0.6&&Math.abs(unit-title*0.72)<0.6,'Spec number matches the heading, unit at lowercase height: '+[num,unit,title]);}
  const flip=await page.locator('.spec-flip').boundingBox();
  await page.mouse.move(flip.x-10,flip.y+flip.height/2);await page.mouse.move(flip.x+3,flip.y+flip.height/2);await page.waitForTimeout(600);
  assert.equal(await page.locator('.spec-flip').getAttribute('data-face'),'back','Left entry shows RAM');
  assert.equal(await page.locator('.spec-flip-rotor').evaluate(e=>e.style.transform),'rotateY(180deg)');
  await page.mouse.move(flip.x+flip.width+30,flip.y+flip.height/2);await page.mouse.move(flip.x+flip.width-3,flip.y+flip.height/2);await page.waitForTimeout(600);
  assert.equal(await page.locator('.spec-flip-rotor').evaluate(e=>e.style.transform),'rotateY(0deg)','Right entry turns back');
  await page.mouse.move(5,5);
  // Header order: collapse arrow, Pi screen, settings rightmost (where subviews place their X).
  const [collapseX,screenX,gearX]=await Promise.all(['In den Infobereich minimieren','Pi-Bildschirm öffnen','Einstellungen'].map(name=>page.getByRole('button',{name,exact:true}).boundingBox().then(b=>b.x)));
  assert(collapseX<screenX&&screenX<gearX,'Header order arrow, screen, gear');
  // The Ersatzzugang toggle is a round node centred on the tree line, like the ball above it.
  const toggle=await page.getByRole('button',{name:'Ersatzzugang ausklappen'}).boundingBox(),ball=await page.locator('.session-line.first').boundingBox();
  // The gutter of the first access is the Ersatzzugang toggle: a + fades in on hover, the solid route stays visible.
  assert.equal(await page.locator('.backup-toggle svg').evaluate(e=>getComputedStyle(e).opacity),'0');
  await page.getByRole('button',{name:'Ersatzzugang ausklappen'}).hover();await page.waitForTimeout(450);
  assert.equal(await page.locator('.backup-toggle svg').evaluate(e=>getComputedStyle(e).opacity),'1','Plus fades in over the route');
  assert.equal(await page.locator('.session-line.first').evaluate(e=>getComputedStyle(e).borderBottomStyle),'solid','Main route is a solid line');
  assert(await page.locator('.session-line.first').evaluate(e=>e.classList.contains('live')),'Connected access draws the red route');
  assert(Math.abs(toggle.x+toggle.width/2-ball.x)<=2,'Toggle sits on the tree line');
  assert.equal(await page.getByRole('button',{name:'MeinPi Pi-Bildschirm öffnen'}).count(),1,'Quick screen button beside the terminal');
  const quick=await page.getByRole('button',{name:'MeinPi Pi-Bildschirm öffnen'}).boundingBox(),term=await page.getByRole('button',{name:'MeinPi Terminal öffnen'}).boundingBox();
  assert(quick.x+quick.width<=term.x,'Quick screen button sits left of the terminal button');
  await page.getByRole('button',{name:'Ersatzzugang ausklappen'}).click();
  assert.equal(await page.getByRole('button',{name:'Ersatzzugang einklappen'}).getAttribute('aria-expanded'),'true','Arrow flips when expanded');
  await page.waitForTimeout(700);
  // The route bends into the access name (not the status line); expanding shows the Ersatzzugang branch.
  const name=await page.locator('.sessions>.session').first().locator('.session-copy strong').boundingBox(),route=await page.locator('.session-line.first').boundingBox();
  // The horizontal stroke meets the name at half the height of its lowercase letters.
  const xMid=await page.locator('.sessions>.session').first().locator('.session-copy strong').evaluate(e=>{const probe=document.createElement('span');probe.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';e.appendChild(probe);const base=probe.getBoundingClientRect().top;probe.remove();const cs=getComputedStyle(e),c=document.createElement('canvas').getContext('2d');c.font=cs.fontWeight+' '+cs.fontSize+' '+cs.fontFamily;return base-c.measureText('a').actualBoundingBoxAscent/2;});
  const stroke=await page.locator('.session-line.first').evaluate(e=>e.getBoundingClientRect().bottom-parseFloat(getComputedStyle(e).borderBottomWidth)/2);
  assert(Math.abs(stroke-xMid)<=1.5,'Route ends at half the lowercase height of the access name: '+stroke+' vs '+xMid);
  assert.equal(await page.locator('.backup-session .backup-route').evaluate(e=>e.classList.contains('live')),false,'Unconnected Ersatzzugang route is grey');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.backup-route-stub')).opacity==='1',null,{timeout:2000});
  await page.waitForTimeout(280);
  const expandedBox=await page.locator('.panel-viewport').boundingBox();
  assert(expandedBox.height>compactBox.height+45,'Backup increases the shared panel height');
  assert(Math.abs(expandedBox.y+expandedBox.height-compactBox.y-compactBox.height)<1,'Bottom stays anchored while expanding upward');
  for(const alias of ['MeinPi','Ersatzzugang']){
   const button=page.getByRole('button',{name:alias+' Terminal öffnen'});
   assert.equal(await button.locator('.terminal-face-front svg').count(),1);
   assert.equal(await button.locator('.terminal-face-front svg').getAttribute('width'),'29');
   assert.equal(await button.locator('.terminal-face-back img').count(),1);
   const shell=button.locator('..');
   const box=await shell.boundingBox();
   await page.mouse.move(box.x-8,box.y+box.height/2);await page.mouse.move(box.x+1,box.y+box.height/2);
   assert.equal(await shell.getAttribute('data-symbol'),'key');
   assert.equal(await shell.locator('.terminal-morph-rotor').evaluate(e=>e.style.transform),'rotateY(180deg)');
   await page.mouse.move(box.x-8,box.y+box.height/2);
   assert.equal(await shell.getAttribute('data-symbol'),'key','Leaving keeps the alternate icon');
   await page.mouse.move(box.x+1,box.y+box.height/2);
   assert.equal(await shell.getAttribute('data-symbol'),'terminal');
   assert.equal(await shell.locator('.terminal-morph-rotor').evaluate(e=>e.style.transform),'rotateY(360deg)');
   await page.mouse.move(box.x+box.width+8,box.y+box.height/2);await page.mouse.move(box.x+box.width-1,box.y+box.height/2);
   assert.equal(await shell.locator('.terminal-morph-rotor').evaluate(e=>e.style.transform),'rotateY(180deg)','Right entry reverses the turn direction');
   assert.equal(await button.evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await shell.locator('.terminal-glitter').count(),0,'No sparkle effect');
  }
  assert(await page.locator('.view-home').evaluate(e=>e.scrollHeight<=e.clientHeight+1),'Expanded overview fits without agent scrolling');
  await page.getByRole('button',{name:'Ersatzzugang einklappen'}).click();
  await page.locator('.brand h1').hover();
  // Pointer is over the header, outside both companion boxes.
  await page.waitForTimeout(260);
  const looks=await page.locator('.agents-strip [data-companion]').evaluateAll(nodes=>nodes.map(n=>n.style.getPropertyValue('--look')));
  assert(looks.every(angle=>angle&&angle!=='0deg'),'Both companions follow movement outside their own boxes');
  const agentButton=await page.locator('.agent-status').first().evaluate(e=>getComputedStyle(e).backgroundColor);
  assert.equal(agentButton,'rgba(0, 0, 0, 0)','Agent status has no separate background');
  for(const agent of await page.locator('.agent').all()){
   const name=await agent.locator('.agent-name').boundingBox();
   const status=await agent.locator('.agent-status').boundingBox();
   assert(status.y>=name.y+name.height,'Status button belongs below the name');
  }
  const settled=async selector=>{let last=null;for(let i=0;i<40;i++){const box=await page.locator(selector).boundingBox();if(last&&box.x===last.x&&box.y===last.y&&box.height===last.height)return box;last=box;await page.waitForTimeout(100);}return last;};
  const panel=await settled('.relay');
  // Positions are read only once they stop moving (pictures and animations can still settle on slow machines).
  await page.waitForFunction(()=>[...document.querySelectorAll('.brand img')].every(i=>i.complete&&i.naturalWidth>0),null,{timeout:10000});
  const homeHeader=await settled('.app-header');
  const homeTitle=await settled('.brand h1');
  // Layout position of the title inside its header row: unaffected by transforms and arrival animations,
  // which made the screen position flaky on CI.
  const titleLeft=()=>page.locator('.brand h1').evaluate(h=>h.offsetLeft);
  const homeTitleLeft=await titleLeft();
  const save=async name=>{await page.waitForTimeout(270);return page.locator('.panel-viewport').screenshot({path:path.join(output,'views-'+name+'-20261111.png')});};
  await save('overview');
  await page.getByRole('button',{name:'Schlüssel verwalten',exact:true}).click();
  await page.getByRole('heading',{name:'SSH-Schlüssel',exact:true}).waitFor();
  // Measure once the view has settled: on slow machines the arrival animation and the key picture
  // can still shift things for a moment after the heading appears.
  await page.waitForFunction(()=>[...document.querySelectorAll('.brand img')].every(i=>i.complete&&i.naturalWidth>0)&&document.getAnimations().every(a=>a.playState!=='running'||a.effect?.getComputedTiming().iterations===Infinity),null,{timeout:5000}).catch(()=>{});
  const keysHeader=await settled('.app-header');
  const keysTitle=await settled('.brand h1');
  // Compared inside the panel: the whole panel may sit elsewhere in the test page (seen on CI), the title must not move within it.
  const keysPanel=await settled('.relay');
  assert.equal(keysHeader.y+keysHeader.height-keysPanel.y,homeHeader.y+homeHeader.height-panel.y,'Divider stays aligned across views');
  const keysTitleLeft=await titleLeft();
  assert.equal(keysTitleLeft,homeTitleLeft,`Larger key icon does not move the title (${keysTitleLeft} vs ${homeTitleLeft})`);
  assert.equal(await page.getByRole('checkbox',{name:'Minimiert starten'}).count(),0);
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.locator('.agents-strip').count(),0);
  assert.equal(await page.locator('header').getByRole('button',{name:'SSH-Ordner öffnen'}).count(),1);
  assert.equal(await page.locator('header').getByRole('button',{name:'Schlüssel zuordnen'}).count(),1);
  assert.equal(await page.locator('header').getByRole('button',{name:'Einstellungen',exact:true}).count(),0);
  await save('keys');
  await page.getByRole('button',{name:'Schlüssel schließen',exact:true}).click();
  await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
  await page.getByRole('heading',{name:'Einstellungen',exact:true}).waitFor();
  assert.equal(await page.locator('footer').getByRole('button',{name:'Verlauf anzeigen'}).count(),1);
  assert.equal(await page.locator('footer').getByRole('button',{name:'Pi Relay beenden'}).count(),1);
  {const names=['Verlauf anzeigen','Pi herunterfahren','Pi Relay beenden'],[left,middle,right]=await Promise.all(names.map(name=>page.locator('footer').getByRole('button',{name}).boundingBox())),foot=await page.locator('footer').boundingBox();
   assert(left.x+left.width+8<=middle.x&&middle.x+middle.width+8<=right.x&&left.y===right.y&&middle.y===left.y,'Three footer actions on one line without touching');
   assert(Math.abs(middle.x+middle.width/2-foot.x-foot.width/2)<1,'Shut down sits exactly in the middle');
   const icons=await page.locator('footer button').evaluateAll(all=>all.map(e=>e.querySelector('svg').innerHTML));assert.equal(icons[1],icons[2],'Same symbol as quitting Pi Relay');}
  assert(!await page.getByLabel('FPS-Anzeige im Pi-Bildschirm').isChecked(),'FPS display is off by default');
  // Clipboard: one switch per direction, both on by default.
  for(const name of ['Text vom Pi übernehmen','Windows-Text an den Pi geben'])assert(await page.getByLabel(name).isChecked(),name+' is on by default');
  await page.getByLabel('Text vom Pi übernehmen').uncheck();assert(!await page.getByLabel('Text vom Pi übernehmen').isChecked());
  await page.getByLabel('Text vom Pi übernehmen').check();
  assert(await page.locator('.view-settings').evaluate(e=>e.scrollHeight<=e.clientHeight+1),'Settings fit without scrolling');
  await save('settings');
  await page.getByRole('button',{name:'Verlauf anzeigen'}).click();
  await page.getByRole('heading',{name:'Verlauf',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('heading',{name:'Einstellungen',exact:true}).waitFor();
  await page.getByRole('button',{name:'Einstellungen schließen'}).click();
  await page.getByRole('button',{name:'Pi-Bildschirm öffnen',exact:true}).click();
  await page.getByRole('heading',{name:'Pi-Bildschirm',exact:true}).waitFor();
  assert.equal(await page.locator('.screen-intro').count(),0);
  assert((await page.locator('.app-footer button').innerText()).startsWith('Externer Viewer (Rückfall)'),'Screen footer is the functional fallback link, not a close-only footer');
  assert.equal(await page.locator('.view-screen button').first().innerText(),'Bildschirm öffnen');
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.locator('header .vnc-badge').innerText(),'x11vnc','Badge names the Pi\'s VNC server once known');
  assert(await page.locator('.view-screen').evaluate(e=>e.scrollHeight<=e.clientHeight+1),'Screen view has no scrolling content');
  assert.equal(await page.locator('.vnc-server-card code').innerText(),'x11vnc 0.9.17');
  // VNC server re-check: spinning, then 'Auf dem neuesten Stand' in place of the subtitle with a green version flash; no height change.
  {const h0=(await page.locator('.vnc-server-card').boundingBox()).height;await page.getByRole('button',{name:'VNC-Server erneut prüfen'}).click();
   assert.equal(await page.locator('.vnc-server-card [role=status]').innerText(),'Suche nach Updates …');
   await page.locator('.vnc-server-card [role=status]').filter({hasText:'Auf dem neuesten Stand'}).waitFor({timeout:3000});
   assert.equal(await page.locator('.vnc-server-card code.version-flash').count(),1);assert(Math.abs((await page.locator('.vnc-server-card').boundingBox()).height-h0)<.5,'Card keeps its height');}
  assert.equal(await page.getByRole('button',{name:'Bildschirm öffnen',exact:true}).isEnabled(),true);
  await save('screen');
  const screen=await page.locator('.relay').boundingBox();assert.equal(screen.width,panel.width);assert.equal(screen.height,panel.height);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Codex-Zugang verwalten',exact:true}).click();
  await page.getByRole('heading',{name:'Codex-Zugang',exact:true}).waitFor();
  assert.equal(await page.locator('.app-footer').count(),0,'Agent uses its header X instead of a close-only footer');
  await save('agent');
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'In den Infobereich minimieren'}).click();
  await page.waitForTimeout(150);
  const translate=await page.locator('.relay').evaluate(e=>new DOMMatrix(getComputedStyle(e).transform).m42);
  assert(translate>0,'Collapse moves content downward inside the fixed lower boundary');
  await page.waitForTimeout(900);
  await page.setViewportSize({width:360,height:760});
  await save('mobile');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No horizontal document overflow');
  await page.getByRole('button',{name:'Schlüssel verwalten',exact:true}).click();
  const controls=await page.locator('header').getByRole('button').all();
  for(const control of controls){const box=await control.boundingBox();assert(box.x>=0&&box.x+box.width<=360,'Header controls fit small widths');}
  await page.getByRole('button',{name:'Schlüssel schließen',exact:true}).click();
  await page.getByRole('button',{name:'Pi-Bildschirm öffnen',exact:true}).click();
  for(const control of await page.locator('.screen-access-row').locator('label,select,button').all()){const box=await control.boundingBox();assert(box.x>=0&&box.x+box.width<=360,'Compact SSH access row fits at 360px');}
  await save('screen-mobile');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('.ambient-gradient').evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.deepEqual(errors,[]);
  assert.equal(page.context().pages().length,1);
  // Unreachable Pi (ping only): grey case, model kept, specs replaced by a grey "nicht erreichbar".
  const offlinePage=await browser.newPage({viewport:{width:900,height:760}});
  await offlinePage.goto((process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/').split('?')[0]+'?design=1&pi-offline=1');
  await offlinePage.getByRole('heading',{name:'Raspberry Pi 5'}).waitFor();
  assert.equal(await offlinePage.locator('.spec-chip').innerText(),'nicht erreichbar');
  assert.equal(await offlinePage.locator('.device-state .state-rest').innerText(),'Aus oder nicht im Netz');
  await offlinePage.waitForTimeout(600);
  assert((await offlinePage.locator('.case-image').evaluate(e=>getComputedStyle(e).filter)).includes('grayscale(1)'),'Case turns grey');
  await offlinePage.locator('.panel-viewport').screenshot({path:path.join(output,'views-offline.png')});
  await offlinePage.close();
  // Explicit connect while the Pi restarts: amber "Wartet auf den Pi …", hover offers cancelling.
  const waitPage=await browser.newPage({viewport:{width:900,height:760}});
  await waitPage.goto((process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/').split('?')[0]+'?design=1&pi-waiting=1');
  await waitPage.getByRole('heading',{name:'Raspberry Pi 5'}).waitFor();
  assert.equal(await waitPage.locator('.device-state.waiting .state-rest').innerText(),'Wartet auf den Pi …');
  assert(await waitPage.locator('.session-connect').first().isDisabled(),'Access row is locked while waiting');
  await waitPage.locator('.device-state.waiting').click();
  await waitPage.locator('.device-state.waiting').waitFor({state:'detached'});
  await waitPage.close();
  // Disconnected companions sleep (grey, z's); the main route is dashed while the Pi is not connected.
  const sleepPage=await browser.newPage({viewport:{width:900,height:760}});
  await sleepPage.goto((process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/').split('?')[0]+'?design=1&agents-off=1&pi-offline=1');
  await sleepPage.getByRole('heading',{name:'Raspberry Pi 5'}).waitFor();
  assert.equal(await sleepPage.locator('.sleep-z').count(),2,'Both companions sleep while disconnected');
  assert((await sleepPage.locator('.agent.codex .avatar').evaluate(e=>getComputedStyle(e).filter)).includes('grayscale(1)'),'Sleeping companion is grey');
  assert.equal(await sleepPage.locator('.session-line.first').evaluate(e=>getComputedStyle(e).borderBottomStyle),'dashed','Disconnected route is dashed');
  await sleepPage.close();
  // Agent folder: the home folder with write rights is refused right at the field, a subfolder is fine.
  const agentPage=await browser.newPage({viewport:{width:900,height:760}});
  const termPage=await browser.newPage({viewport:{width:900,height:500}});
  await termPage.goto((process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/').split('?')[0]+'?terminal=MeinPi');
  const keys=termPage.locator('.terminal-keys');await keys.waitFor();
  assert.equal((await keys.innerText()).replace(/\s+/g,' ').trim(),'Kopieren Strg+Shift+C · Einfügen Strg+Shift+V','Terminal names the copy and paste keys');
  const kb=await keys.boundingBox();assert(Math.abs(kb.x+kb.width/2-450)<40,'Key hint sits centered at the top');
  if(process.env.S)await termPage.screenshot({path:require('node:path').join(process.env.S,'terminal.png')});
  await termPage.close();
  await agentPage.goto((process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/').split('?')[0]+'?design=1');
  await agentPage.getByRole('button',{name:'Claude-Zugang verwalten'}).click();
  await agentPage.getByLabel('SSH-Zugang').selectOption('MeinPi');
  const folder=agentPage.getByLabel('Projektordner auf dem Pi'),grant=agentPage.getByRole('button',{name:/freigeben/});
  await folder.fill('/home/pi');assert.equal(await agentPage.locator('.field-hint').count(),0,'Home folder read-only is allowed');
  await agentPage.getByText('Dateien ändern erlauben').click();
  await agentPage.locator('.field-hint').waitFor();assert(await grant.isDisabled(),'Home folder with write rights cannot be saved');
  await folder.fill('/');assert((await agentPage.locator('.field-hint').innerText()).includes('„/“'));
  await folder.fill('/home');assert((await agentPage.locator('.field-hint').innerText()).includes('darüber'),'A folder above home is refused with write rights');
  await folder.fill('/home/pi/.config');assert((await agentPage.locator('.field-hint').innerText()).includes('~/.config'),'Hidden folder with write rights needs commands');
  await folder.fill('/home/pi/Desktop/Claude');
  assert.equal(await agentPage.locator('.field-hint').count(),0);assert(await grant.isEnabled(),'A subfolder can be saved');
  // Folder picker: a chip opens its subfolders, the selected chip leads the row, a click on it goes back up.
  const picker=agentPage.locator('.setup-section').first().locator('.folder-picker');
  await picker.getByRole('button',{name:'Desktop',exact:true}).click();
  await picker.locator('.folder-crumb-wrap').first().waitFor();
  assert((await folder.inputValue()).endsWith('/Desktop'),'Picking a chip fills the folder');
  await picker.locator('.folder-chips').getByRole('button',{name:'Claude',exact:true}).click();
  await agentPage.waitForFunction(()=>document.querySelectorAll('.setup-section .folder-crumb-wrap').length===2);
  assert((await folder.inputValue()).endsWith('/Desktop/Claude'),'Second level picked');
  await picker.locator('.folder-crumb-wrap').first().getByRole('button').click();
  await agentPage.waitForFunction(()=>!document.querySelector('.setup-section .folder-trail'));
  assert.equal(await folder.inputValue(),'','Clicking the first selected chip goes back to the start');
  assert(await picker.getByRole('button',{name:'Projekte',exact:true}).isVisible(),'Start folders are back');
  await picker.getByRole('button',{name:'Desktop',exact:true}).click();
  await picker.locator('.folder-crumb-wrap').first().waitFor();
  await picker.getByRole('button',{name:'Neuer Ordner'}).click();
  const newName=picker.getByRole('textbox',{name:'Name des neuen Ordners'});
  await newName.fill('../weg');await newName.press('Enter');
  await picker.getByRole('alert').waitFor();
  await newName.fill('Claude-Zugang');await newName.press('Enter');
  await agentPage.waitForFunction(()=>document.querySelectorAll('.setup-section .folder-crumb-wrap').length===2);
  assert((await folder.inputValue()).endsWith('/Desktop/Claude-Zugang'),'A new folder is created inside the shown folder and picked');
  await picker.locator('.folder-crumb-wrap').first().getByRole('button').click();
  await agentPage.waitForFunction(()=>!document.querySelector('.setup-section .folder-trail'));
  await agentPage.evaluate(()=>document.querySelectorAll('.setup-section').forEach(d=>d.open=true));
  const versions=agentPage.locator('.pi-versions');await versions.waitFor();
  assert((await versions.innerText()).includes('Auf dem Pi: Claude Code 2.1.3 · tmux 3.3a'),'Pi versions are shown');
  assert.equal(await versions.locator('code').count(),0,'Current tmux needs no update command');
  await agentPage.setViewportSize({width:420,height:760});await agentPage.evaluate(()=>document.querySelectorAll('.setup-section').forEach(d=>d.open=true));await agentPage.waitForTimeout(300);
  assert(await agentPage.locator('.view-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'Agent setup sections fit a narrow window without sideways scrolling');
  await agentPage.close();
  // Shut down / restart: a question in the panel first; nothing is sent before one of its two buttons is clicked.
  const powerBase=(process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/').split('?')[0];
  const openPower=async(query,lang)=>{const p=await browser.newPage({viewport:{width:900,height:760}});await p.goto(powerBase+'?design=1'+(lang==='en'?'&lang=en':'')+query);
   await p.getByRole('button',{name:lang==='en'?'Settings':'Einstellungen',exact:true}).click();await p.locator('footer').getByRole('button',{name:lang==='en'?'Shut down Pi':'Pi herunterfahren'}).click();
   await p.getByRole('heading',{name:lang==='en'?'Shut down Pi':'Pi herunterfahren',exact:true}).waitFor();return p;};
  const fits=async(p,what)=>{await p.waitForTimeout(300);assert(await p.locator('.view-power').evaluate(e=>e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1),what+' fits without scrolling');};
  {const p=await openPower('&slow=1');
   assert(await p.getByRole('button',{name:'Herunterfahren',exact:true}).isDisabled(),'No shutdown before the check for running backups');
   await p.getByText('Keine laufende Sicherung erkannt.').waitFor();
   assert((await p.locator('.power-view').innerText()).includes('Einschaltknopf'));await fits(p,'Question');
   await p.keyboard.press('Escape');await p.getByRole('heading',{name:'Einstellungen',exact:true}).waitFor();
   assert.equal(await p.locator('.notice').count(),0,'Leaving the question triggers nothing');
   await p.locator('footer').getByRole('button',{name:'Pi herunterfahren'}).click();
   await p.getByRole('button',{name:'Herunterfahren',exact:true}).click();
   await p.getByRole('heading',{name:'Pi Relay',exact:true}).waitFor();
   assert.equal(await p.locator('.device-state .state-rest').innerText(),'Getrennt','The expected disconnect is no error');await p.close();}
  for(const lang of ['de','en']){const p=await openPower('&backup-running=1',lang);
   await p.getByText(lang==='en'?'borgmatic check is running.':'borgmatic check läuft.').waitFor();assert((await p.locator('.power-check').innerText()).includes('sicherungen'));
   assert(await p.getByRole('button',{name:lang==='en'?'Restart':'Neu starten',exact:true}).isEnabled(),'A warning does not block');await fits(p,'Warning ('+lang+')');
   const rows=await p.locator('.power-actions button').evaluateAll(all=>all.map(e=>Math.round(e.getBoundingClientRect().bottom)));assert.equal(new Set(rows).size,1,'Buttons stay on one line ('+lang+')');
   if(lang==='en')assert(!/[äöüß„]/.test(await p.locator('.relay').innerText()),'No German left in the English question');
   await p.close();}
  {const p=await openPower('&shares-unknown=1');await p.getByText(/Ob ein PC gerade auf eine Freigabe schreibt/).waitFor();await p.close();}
  {const p=await openPower('&no-sudo=1');await p.getByRole('button',{name:'Neu starten',exact:true}).click();await p.getByText(/nicht ohne Passwort ausschalten/).waitFor();
   await p.waitForTimeout(400);assert(await p.locator('.power-error').isVisible(),'Refusal stays visible after the next check');assert.equal(await p.locator('input[type=password]').count(),0);assert.equal(await p.getByRole('heading',{name:'Pi herunterfahren',exact:true}).count(),1);await fits(p,'Refusal');await p.close();}
  {const p=await openPower('&pi-offline=1');assert.equal(await p.getByRole('button',{name:'Herunterfahren',exact:true}).count(),0,'Without a connection there is nothing to click but connecting');
   await p.getByText(/Der Pi ist nicht verbunden/).waitFor();await p.getByRole('button',{name:'Verbinden',exact:true}).waitFor();await p.close();}
  // A longer server name (TigerVNC) widens the button a little; the badge stays inside it.
  const tigerPage=await browser.newPage({viewport:{width:900,height:760}});
  await tigerPage.goto((process.env.PI_RELAY_QA_URL||'http://127.0.0.1:4173/').split('?')[0]+'?design=1&vnc-tiger=1');
  await tigerPage.getByRole('heading',{name:'Pi Relay',exact:true}).waitFor();
  {const button=await tigerPage.locator('.screen-button').boundingBox(),tag=await tigerPage.locator('.screen-button .vnc-badge').boundingBox();
   assert.equal(await tigerPage.locator('.screen-button .vnc-badge').innerText(),'TigerVNC');
   assert(tag.x>=button.x&&tag.x+tag.width<=button.x+button.width,'TigerVNC badge stays inside its button');}
  await tigerPage.close();
  console.log('PASS: compact overview, refused agent folders flagged at the field, TigerVNC badge inside its button, stacked device status, waiting for a restarting Pi (cancel), sleeping companions and dashed route while disconnected, backup drawer/key icon, shutdown question (warning, refusal, offline, English), agent buttons, views, keyboard return, collapse direction, 360px layout and reduced motion.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
