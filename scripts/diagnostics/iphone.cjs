const { webkit, devices } = require(process.env.PW_MODULE || "playwright");
const origin = process.env.QA_ORIGIN || "https://secret-santa-navy-gamma.vercel.app";
const invite = "CODICEQA13";
const defaultDevice = devices["iPhone 13"];
const version = process.env.PW_VERSION;
const old = version !== "1.65.1";
const candidate = process.env.QA_CANDIDATE === "1";
const failed = [];
const ua = ios => `Mozilla/5.0 (iPhone; CPU iPhone OS ${ios.replaceAll(".", "_")} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${ios} Mobile/15E148 Safari/604.1`;
const safari = version === "1.27.1" ? ua("15.7") : version.startsWith("1.3") ? ua("16.4") : ua("18.5");
const shell = safari.replace(/ Version\/\S+| Safari\/\S+/g, "") + " WhatsApp/2.26.1.1";
const settings = { ...defaultDevice, userAgent:safari, reducedMotion:"no-preference" };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const timeout = { timeout: 5000 };
const describe = error => String(error.message || error).replace(/https?:\/\/[^\s]+/g,"[URL]").split("\n")[0].slice(0,200);
const notice = outcome => console.log(`::notice::${JSON.stringify(outcome)}`);
function tracking(page) {
  const events = { js:[], hydration:[], assets:[], requests:0, documentStatus:0, revision:"" };
  function add(where, value) { if (where.length < 6 && !where.includes(value)) where.push(value); }
  page.on("crash", () => { events.crashed = true; });
  page.on("pageerror", error => add(events.js, describe(error)));
  page.on("console", message => {
    if (/(hydration|hydrate|react error #4(?:18|22|23|25)|react error #185)/i.test(message.text()))
      add(events.hydration, describe(message.text()));
  });
  page.on("requestfailed", request => {
    if (request.url().startsWith(origin+"/_next/static/")) add(events.assets, request.resourceType()+":"+(request.failure()?.errorText || "failed"));
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === origin && url.pathname.startsWith("/_next/static/")) {
      events.requests++;
      if (response.status() >= 400) add(events.assets,response.request().resourceType()+":"+response.status());
    }
  });
  return events;
}
async function inspect(page, events, path) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await page.goto(origin+path, {waitUntil:"commit",timeout:18000});
    if (!response) throw Error("Documento privo di risposta");
    events.documentStatus = response.status();
    const revision = response.headers()["x-sottolalbero-revision"];
    events.revision = (revision || "").slice(0,12);
    if (!process.env.QA_EXPECTED || revision === process.env.QA_EXPECTED) {
      await page.waitForLoadState("domcontentloaded", {timeout:18000});
      return;
    }
    await delay(2500);
  }
  throw Error("Commit Vercel inatteso dopo sei richieste pubbliche");
}
async function hit(locator) {
  return locator.evaluate(element => {
    const r = element.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const target = document.elementFromPoint(x,y);
    return { x,y, inside: target !== null && element.contains(target),
      blocker: target?.closest(".install-banner,.modal-backdrop,.notice,.app-update,.scene-snow,.tree-light")?.className.toString() || "",
      viewport: window.visualViewport?.height || innerHeight };
  });
}
async function homepage(page, outcome) {
  const button = page.getByRole("button",{name:"Organizza un Secret Santa",exact:true});
  await button.waitFor(timeout);
  await button.scrollIntoViewIfNeeded(timeout);
  outcome.hitHome = await hit(button);
  await page.touchscreen.tap(outcome.hitHome.x, outcome.hitHome.y);
  await page.getByLabel("Nome del gruppo").waitFor(timeout);
  outcome.openedCreate = true;
  await page.getByRole("button",{name:"Chiudi",exact:true}).tap(timeout);
  const join = page.getByRole("button",{name:"Partecipa a un gruppo",exact:true});
  await join.tap(timeout);
  await page.getByLabel("Codice d’invito").waitFor(timeout);
  outcome.openedJoin = true;
}
async function inviteFlow(page,outcome) {
  const code = page.getByLabel("Codice d’invito");
  await code.waitFor(timeout);
  outcome.preservedCode = await code.inputValue() === invite;
  await page.getByLabel("Nome o soprannome").fill("Visitatore QA", timeout);
  const button = page.getByRole("button",{name:"Continua con email",exact:true});
  await button.scrollIntoViewIfNeeded(timeout);
  outcome.hitInvite = await hit(button);
  await button.tap(timeout);
  await page.getByLabel("La tua email").waitFor(timeout);
  outcome.openedAccess = true;
}
async function overlay(page,outcome) {
  const button = page.getByRole("button",{name:"Organizza un Secret Santa",exact:true});
  await button.waitFor(timeout);
  await page.evaluate(() => {
    const element = document.querySelector(".hero-actions .primary");
    window.scrollTo(0, (element?.getBoundingClientRect().top || 0) + scrollY - (innerHeight - 108));
  });
  outcome.before = await hit(button);
  if (candidate) await delay(13100);
  else {
    await page.locator(".install-banner").waitFor({timeout:15000});
    await delay(400);
  }
  const same = outcome.after = await hit(button);
  await page.touchscreen.tap(same.x, same.y);
  await delay(250);
  outcome.openedAfterPhysicalTap = await page.getByLabel("Nome del gruppo").count() > 0;
  if (!outcome.openedAfterPhysicalTap) {
    await page.getByRole("button",{name:"Magari più tardi",exact:true}).tap(timeout);
    outcome.recovered = (await hit(button)).inside;
    await button.tap(timeout);
    await page.getByLabel("Nome del gruppo").waitFor(timeout);
    outcome.openedAfterDismissal = true;
  }
}
async function featureProbe(page) {
  return page.evaluate(() => ({
    dvh:CSS.supports("height","100dvh"), cqi:CSS.supports("width","1cqi"),
    colorMix:CSS.supports("color","color-mix(in srgb, red, blue)"),
    mql:typeof matchMedia("screen").addEventListener === "function",
    locks:"locks" in navigator, serviceWorker:"serviceWorker" in navigator,
    promiseWithResolvers:typeof Promise.withResolvers
  }));
}
async function cache(page, outcome) {
  const info = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return { supported:false };
    const worker = await Promise.race([navigator.serviceWorker.ready,new Promise(resolve => setTimeout(() => resolve(null),4000))]);
    if (!worker) return { supported:true, registered:false };
    const entries = {};
    for (const name of (await caches.keys()).filter(entry => entry.startsWith("sottolalbero-offline-"))) {
      entries[name.slice(0,45)] = (await (await caches.open(name)).keys()).map(({url})=>new URL(url).pathname).sort();
    }
    return { supported:true,registered:true,controlled:Boolean(navigator.serviceWorker.controller),entries };
  });
  outcome.worker = info;
  await page.reload({waitUntil:"domcontentloaded"});
  await inviteFlow(page,outcome);
}
async function run(browser, options, path, scenario, test, prepare, mandatory=true) {
  const context = await browser.newContext({...settings,...options});
  const page = await context.newPage();
  const events = tracking(page);
  // Diagnostics only use public navigation. Refuse all writes to the real backend.
  await page.route(/https:\/\/[^/]+\.supabase\.co\//, route =>
    ["GET","HEAD","OPTIONS"].includes(route.request().method()) ? route.continue() : route.abort());
  if (old) await page.addInitScript(() => {
    window.qaErrors = [];
    addEventListener("error", event => {
      if (!event.message) return;
      window.qaErrors.push({
        message: event.message, file: event.filename ? new URL(event.filename).pathname : "",
        line: event.lineno, column: event.colno, stack: event.error?.stack?.split("\n").slice(0, 3)
      });
    });
    for (const type of ["touchstart", "touchend", "click"]) {
      addEventListener(type, event => {
        (window.qaEvents ??= []).push([type, event.target?.nodeName, event.target?.className?.toString()]);
      }, true);
    }
  });
  const outcome = {scenario};
  try {
    if (prepare) await prepare(context,page);
    await inspect(page,events,path);
    if (scenario === "Safari homepage") outcome.features = await featureProbe(page);
    await test(page,outcome);
    outcome.ok = !events.js.length && !events.hydration.length && !events.crashed &&
      (!candidate || scenario !== "WhatsApp short viewport delayed banner" || outcome.openedAfterPhysicalTap);
  } catch (error) {
    outcome.error = describe(error);
    outcome.ok = false;
  } finally {
    await delay(100);
    if (old && !outcome.ok) outcome.debug = await Promise.race([page.evaluate(async () => {
      const badParse = [];
      for (const script of document.querySelectorAll('script[src^="/_next/"]')) {
        const path = new URL(script.src).pathname;
        const code = await (await fetch(path)).text();
        try { new Function(code); } catch (error) {
          badParse.push({path, error: error.message, bytes: code.length,
            isModule: script.type === "module"});
        }
      }
      return {errors: window.qaErrors, touches: window.qaEvents, badParse,
        scripts: [...document.scripts].filter(s => s.src).map(s => new URL(s.src).pathname),
        interactive: Boolean(document.querySelector('button').closest('main')?.onclick),
        state: document.readyState, dialog: document.querySelector('[role=dialog]')?.getAttribute('aria-labelledby')};
    }).catch(error => ({inspector:String(error.message).split("\n")[0]})), delay(3000).then(()=>({inspector:"timeout"}))]);
    notice({...outcome,...events});
    if (candidate && mandatory && !outcome.ok) failed.push(scenario);
    await context.close();
  }
}
(async () => {
  const browser = await webkit.launch();
  notice({scriptVersion:version,engine:browser.version()});
  try {
    await run(browser,{},"/","Safari homepage",homepage);
    await run(browser,{userAgent:shell,viewport:{width:390,height:630}},"/?invito="+invite,"WhatsApp iPhone invite",inviteFlow);
    await run(browser,{userAgent:shell,viewport:{width:390,height:630}},"/","WhatsApp iPhone homepage",homepage);
    await run(browser,{userAgent:shell,viewport:{width:390,height:630}},"/accesso/invito/"+invite,"WhatsApp iPhone callback",inviteFlow);
    if (old) await run(browser,{reducedMotion:"reduce"},"/","Legacy WebKit reduced motion",homepage);
    if (!old) {
      await run(browser,{userAgent:shell,viewport:{width:390,height:605}},"/","WhatsApp short viewport delayed banner",overlay);
      await run(browser,{userAgent:shell,viewport:{width:390,height:650}},"/","WhatsApp storage denied (fault injected)",homepage,
        context => context.addInitScript(() => {
          for (const storage of ["localStorage","sessionStorage"])
            Object.defineProperty(window,storage,{ get(){throw new DOMException("Storage denied","SecurityError");} });
        }));
      await run(browser,{userAgent:shell},"/?invito="+invite,"WhatsApp serviceWorker access denied (fault injected)",inviteFlow,
        context => context.addInitScript(() => Object.defineProperty(navigator,"serviceWorker",{
          get(){throw new DOMException("Service worker denied","SecurityError");}
        })));
      if (!candidate) await run(browser,{},"/","MQL addListener only (fault injected)",homepage,context=>context.addInitScript(()=>{
        Object.defineProperty(MediaQueryList.prototype,"addEventListener",{value:undefined});
        Object.defineProperty(MediaQueryList.prototype,"removeEventListener",{value:undefined});
      }));
      await run(browser,{userAgent:shell,reducedMotion:"reduce"},"/?invito="+invite,"Standalone worker and reload",cache,
        context=>context.addInitScript(()=>Object.defineProperty(navigator,"standalone",{value:true})));
    }
  } finally { await browser.close(); }
  if (failed.length) throw Error(failed.join(", "));
})().catch(error=>{console.error(describe(error)); process.exitCode=1;});
