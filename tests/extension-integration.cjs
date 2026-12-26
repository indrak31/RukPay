// Unpacked Chrome MV3. Real action, windows, side panel, ports, storage and worker.
// HTTPS pages are fulfilled in memory. No merchant or provider traffic.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const {setTimeout: sleep} = require("node:timers/promises");
const dir = path.resolve("extension");
async function until(fn, label) {
  for (let i=0;i<100;i++) {
    if (await fn()) return;
    await sleep(80);
  }
  throw Error("Timeout: " + label);
}
const layouts = {
  "www.swiggy.com": ['data-test-id="cart-item"', 'data-test-id="item-name"'],
  "blinkit.com": ['data-testid="basket-row"', 'data-testid="product-title"'],
  "www.amazon.in": ['class="sc-list-item"', 'class="sc-product-title"'],
  "www.flipkart.com": ['data-item-index="0"', 'href="/p/apple"'],
  "www.zomato.com": ['data-cart-item', 'itemprop="name"'],
  "www.zepto.com": ['data-testid="cartItem"', 'data-testid="product-name"'],
  "www.myntra.com": ['data-testid="bag-item"', 'class="product-title"'],
};
function fixture(host) {
  const [row,name] = layouts[host] || layouts["blinkit.com"];
  return `<meta charset="utf-8"><main data-order-id="one">
   <div ${row}><a ${name}>Apples</a><span class="variant">500 g</span>
   <span class="quantity">2</span><s>₹300</s><b data-testid="line-total">₹200</b></div>
   <p hidden>Grand total ₹999</p><div class="saved-for-later"><p>To pay ₹60</p></div>
   <div>Item total ₹200</div><div id="delivery">Delivery fee ₹20</div>
   <div>Platform fee ₹5</div><div>Platform fee ₹5</div>
   <label><input type="checkbox">Tip ₹25</label><p id="total">To pay ₹225</p>
   <button id="pay">Pay</button></main>`;
}
(async()=>{
  const ctx=await chromium.launchPersistentContext("",{
    channel:"chromium",headless:true,reducedMotion:"reduce",
    args:["--proxy-server=127.0.0.1:9","--enable-unsafe-extension-debugging","--disable-extensions-except="+dir,"--load-extension="+dir],
  });
  try {
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent("serviceworker",{timeout:10000});
    const origin = new URL(worker.url());
    const id=origin.hostname;
    const cart=ctx.pages()[0];
    const unexpected = [];
    await ctx.route(/^https?:/, r=>{
      const url=new URL(r.request().url());
      if(url.protocol==="https:") return r.fulfill({contentType:"text/html; charset=utf-8",body:fixture(url.hostname)});
      if (url.origin === "http://127.0.0.1:8000" && r.request().method()==="GET") return r.continue();
      if (r.request().method()==="POST") unexpected.push(url.pathname);
      return r.abort();
    });
    // An inert resource from the extension gives access to Chrome's extension views.
    const inspector=await ctx.newPage();
    await inspector.goto(new URL("icons/icon48.png",origin).href);
    await inspector.evaluate(async()=>chrome.tabs.move((await chrome.tabs.getCurrent()).id,{index:0}));
    await cart.goto("https://blinkit.com/cart");
    await cart.bringToFront();
    const cdp=await ctx.newCDPSession(cart);
    await until(()=>worker.evaluate(async()=> (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick),"action registration");
    const browserCDP=await ctx.browser().newBrowserCDPSession();
    const action=async session=>{
      const {targetInfo}=await session.send("Target.getTargetInfo");
      const {targetInfos}=await browserCDP.send("Target.getTargets",{filter:[{type:"tab"}]});
      const tab=targetInfos.find(t=>t.url===targetInfo.url);
      assert(tab,JSON.stringify(targetInfos));
      await browserCDP.send("Extensions.triggerAction",{id,targetId:tab.targetId});
    };
    await action(cdp);
    const panels=()=>inspector.evaluate(()=>chrome.extension.getViews()
      .filter(v=>v.location.pathname==="/sidepanel.html")
      .map(v=>v.document.body?.innerText || ""));
    const has=async str=>(await panels()).some(t=>t.includes(str));
    await until(()=>has("Apples"),"toolbar → panel");
    assert(await worker.evaluate(async()=> (await chrome.runtime.getContexts({contextTypes:["SIDE_PANEL"]})).length===1));
    const text=(await panels())[0];
    assert.match(text,/500 g × 2/);
    assert.equal(text.match(/Platform fee/g)?.length,1);
    assert.doesNotMatch(text,/₹300|₹999|Tip|difference/);
    console.log("Toolbar, worker, isolated reader and duplicate layout passed");
    await cart.evaluate(()=>{
      window.clicks=0;
      document.addEventListener("click",()=>clicks++);
      for(let n=1;n<=20;n++) {
        delivery.textContent="Delivery fee ₹"+(20+n);
        total.textContent="To pay ₹"+(225+n);
      }
    });
    await until(()=>has("Total +₹20"),"mutation summary");
    await inspector.evaluate(()=>chrome.extension.getViews().find(w=>w.document.querySelector(".locate")).document.querySelector(".locate").click());
    await cart.waitForFunction(()=>delivery.getAnimations().length>0,null,{timeout:3000});
    assert.equal(await cart.evaluate(()=>clicks),0);
    assert.equal(await worker.evaluate(async()=> (await chrome.storage.local.get("passiveHistory")).passiveHistory.length),1);
    await cart.evaluate(()=>document.querySelector("main").dataset.orderId="two");
    await until(async()=>!await has("What changed?"),"order reset");
    for(const host of Object.keys(layouts)){
      await cart.goto("https://"+host+"/cart");
      await until(async()=>await has("Apples") && await has(host.split(".").at(-2).replace(/^./,c=>c.toUpperCase())),"reader "+host);
    }
    console.log("Seven synthetic layouts passed");
    const next=await ctx.newPage();
    await next.goto("https://blinkit.com/home");
    await until(async()=>!await has("Apples"),"tab isolation");
    await next.evaluate(()=>document.querySelector("main").setAttribute("data-testid","cart-drawer"));
    await until(()=>has("Blinkit"),"SPA drawer");
    await until(()=>has("Apples"),"drawer bill");
    await next.close();
    await until(async()=>!(await panels()).some(t=>t.includes("Blinkit") && t.includes("Apples")),"closed tab cleared");
    await cart.bringToFront();
    await until(async()=>await has("Myntra") && await has("Apples"),"closed tab");
    const created=ctx.waitForEvent("page");
    const otherId=await inspector.evaluate(async()=> (await chrome.windows.create({url:"about:blank"})).id);
    const other=await created;
    await other.goto("https://blinkit.com/cart");
    assert.match(await other.locator("body").innerText(),/Apples/);
    await action(await ctx.newCDPSession(other));
    await until(async()=> (await panels()).filter(t=>t.includes("Apples")).length===2,"two windows");
    await other.goto("https://example.test/unsupported");
    await until(async()=> (await panels()).filter(t=>t.includes("Apples")).length===1 && await has("Myntra"),"other window isolation");
    await inspector.evaluate(win=>chrome.windows.remove(win),otherId);
    console.log("Navigation, SPA, closed tab, unsupported origin and two windows passed");
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.stopAllWorkers");
    await sleep(500);
    await cart.reload();
    await until(()=>has("Apples"),"worker restart");
    await until(()=>inspector.evaluate(async()=> (await chrome.runtime.sendMessage({type:"GET_STATE"})).ok),"service worker reply");
    console.log("Worker stop and reconnect passed");

    // Open the same packaged document in an extension tab for pointer + keyboard tests.
    const ui=await ctx.newPage();
    ui.setDefaultTimeout(5000);
    await ui.emulateMedia({reducedMotion:"no-preference"});
    await inspector.evaluate(()=>chrome.storage.session.remove("introShown"));
    await ui.goto(new URL("sidepanel.html",origin).href);
    await ui.waitForSelector("#splash-screen.playing");
    await ui.click("#splash-screen button");
    await ui.reload();
    await ui.waitForSelector(".stores");
    assert.equal(await ui.locator("#splash-screen").count(),0);
    await ui.click("#settings-toggle");
    await ui.locator("#theme-dark-btn").press("Enter");
    await until(()=>ui.evaluate(async()=> (await chrome.storage.local.get("theme")).theme==="dark"),"theme persisted");
    for(const mode of ["light","dark"]){
      await ui.click("#theme-"+mode+"-btn");
      await ui.waitForFunction(mode=>document.querySelector("#brand-logo").src.endsWith("wordmark-"+mode+".png"),mode);
      for(const size of [16,32,48,128]){
        assert(await ui.evaluate(async({size,mode})=>{
          const img=new Image();img.src="icons/icon"+size+"-"+mode+".png";
          await img.decode();
          return img.naturalWidth===size && img.naturalHeight===size;
        },{size,mode}));
      }
    }
    await ui.click("#settings-close");
    await ui.click("[data-scan]");
    await ui.waitForFunction(()=>document.querySelector("#hint")?.innerText.includes("site access"));
    await ui.goto("http://127.0.0.1:8000/#demo");
    await ui.waitForTimeout(800);
    assert.equal(await ui.locator("#rukpay-overlay").count(),0);
    await ui.goto("http://127.0.0.1:8000/?overlay=1#demo");
    await ui.waitForSelector("#rukpay-overlay.rp-dark");
    await ui.waitForFunction(()=>document.querySelector(".rp-logo")?.naturalWidth>0);
    assert.match(await ui.locator(".rp-logo").getAttribute("src"),/wordmark-dark/);
    await ui.click(".header a");
    await ui.waitForSelector("#rukpay-overlay.rp-hidden",{state:"attached"});
    assert.deepEqual(unexpected,[]);
    console.log("Panel intro, skip, repeat, icons, settings, missing reader, overlay opt-in and exit passed");
  } finally { await ctx.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
