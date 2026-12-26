// Local browser regression checks. Chrome messaging, merchant HTML and AI output are simulated.
const fs = require("fs");
const { chromium } = require("playwright"),
  path = require("path"),
  assert = require("node:assert/strict");
const base = "http://127.0.0.1:8000/";
(async () => {
  let ctx = await chromium.launchPersistentContext("", {
    headless: true,
    args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"],
    executablePath: process.env.CHROMIUM_PATH || undefined,
    reducedMotion: "reduce",
  });
  try {
    let errors = [];
    ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
    const testHTML =
      '<meta charset="utf-8"><main><div class="cart-item"><h3>Whole wheat bread</h3><span class="quantity">2</span><b data-testid="unit-price">₹45</b></div><div class="cart-item"><h3>Oat milk</h3><b data-testid="unit-price">₹120</b><span>Qty: 1</span></div><p>Item total ₹210</p><div>Platform fee ₹6</div><div>Delivery fee ₹20</div><p>To pay <b id="amount">₹236</b></p></main>';
    // No real provider request is allowed, even with a configured local server.
    await ctx.route("**/api/**", r => r.abort());
    await ctx.route("**/health", r => r.fulfill({json:{service:"rukpay-checkout-intercept",ready:false}}));
    await ctx.route("https://**", (r) =>
      r.fulfill({ contentType: "text/html", body: testHTML }),
    );
    const url = base + "extension/sidepanel.html";
    await ctx.route(base + "extension/**", (route) =>
      route.fulfill({
        path: path.join(process.cwd(), new URL(route.request().url()).pathname),
      }),
    );
    const mock = () => {
      const event = () => ({
        ls: [],
        addListener(f) {
          this.ls.push(f);
        },
        emit(...a) {
          this.ls.forEach((f) => f(...a));
        },
      });
      let port,
        storage = {},
        handler = event(),
        active = 1;
      window.chrome = window.chrome || {};
      Object.assign(chrome, {
        runtime: {
          onMessage: handler,
          onInstalled: event(),
          onStartup: event(),
          onConnect: event(),
          sendMessage(m, cb) {
            let p = new Promise((ok) => handler.emit(m, {}, ok));
            if (cb) p.then(cb);
            return p;
          },
        },
        storage: {
          onChanged: event(),
          local: {
            async get(keys) {
              return { ...storage };
            },
            async set(obj) {
              Object.assign(storage, obj);
              setTimeout(() => chrome.storage.onChanged.emit(obj), 5);
            },
          },
        },
        tabs: {
          onUpdated: event(),
          onRemoved: event(),
          onActivated: event(),
          query: async () => [{ id: active }],
          connect() {
            return (port = {
              onMessage: event(),
              onDisconnect: event(),
              disconnect() {},
            });
          },
        },
        action: {
          setBadgeText: async () => {},
          setBadgeBackgroundColor: async () => {},
          setIcon: async () => {},
        },
      });
      window.bill = (x) => port.onMessage.emit({ result: x });
      window.switchMockTab = () => {
        active++;
        chrome.tabs.onActivated.emit();
      };
      window.importScripts = () => {};
    };
    let p = await ctx.newPage();
    p.setDefaultTimeout(5000);
    await p.goto(base);
    async function shot(p, name, width, height) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(360);
      await p.evaluate(() => document.fonts.ready);
      assert(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        name + " overflow",
      );
      assert.deepEqual(
        await p.evaluate(() =>
          Array.from(document.images)
            .filter((i) => !i.naturalWidth)
            .map((i) => i.src),
        ),
        [],
      );
      if (process.env.RUKPAY_PREVIEW && ["panel","dark","fixture"].includes(name))
        await p.screenshot({path:process.env.RUKPAY_PREVIEW+"/"+name+".png"});
      console.log(name, "passed");
    }
    await shot(p, "home", 1280, 810);
    await shot(p, "mobile", 390, 830);
    for (const width of [320, 360, 430, 768, 1024]) {
      await p.setViewportSize({ width, height: 800 });
      assert.equal(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        true,
      );
    }
    await p.click("#install");
    await p.click("#install-guide button");
    await p.click('a[href="#demo"]');
    await shot(p, "demo", 390, 830);
    await p.click('[data-key="Amazon"]');
    await p.click('[data-key="Swiggy"]');
    await p.click('[data-qty-idx="0"][data-delta="1"]');
    assert.equal(
      (await p.locator("#xray-total").innerText()).replace(",", ""),
      "₹1051",
    );
    await p.click('[data-qty-idx="0"][data-delta="-1"]');
    await p.fill("#budget-limit-input","620");
    await p.click("#budget-apply-btn");
    assert.match(await p.innerText("#budget-result"), /₹9 under/);
    await p.click("#strip-btn");
    console.log("confirm", await p.locator("#confirm-box").innerText());
    await p.locator("#confirm-box button").first().click();
    assert.equal(await p.locator("#xray-total").innerText(), "₹611");
    assert.equal(await p.innerText("#vault-junk"), "₹75");
    assert(await p.isDisabled("#strip-btn"));
    assert.match(await p.innerText("#budget-result"), /₹9 under/);
    for (const key of [
      "Zomato",
      "Amazon",
      "Blinkit",
      "Flipkart",
      "Myntra",
      "Zepto",
      "Swiggy",
    ]) {
      await p.click('[data-key="' + key + '"]');
      assert.match(
        await p.locator("#checkout-root h2").innerText(),
        new RegExp(key),
      );
    }
    let panel = await ctx.newPage();
    panel.setDefaultTimeout(5000);
    await panel.addInitScript(mock);
    await panel.route(url, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: fs
          .readFileSync("extension/sidepanel.html", "utf8")
          .replace(
            '<script src="sidepanel.js">',
            '<script src="background.js" type="module"></script><script defer src="sidepanel.js">',
          ),
      }),
    );
    await panel.goto(url);
    await shot(panel, "panel", 390, 830);
    console.log("errors", errors);
    await panel.click("#settings-toggle");
    await panel.fill("#api-base","http://127.0.0.1:8000");
    await panel.click("#api-test-btn");
    await panel.waitForFunction(()=>currentState.apiBase==="http://127.0.0.1:8000");
    await panel.click("#theme-dark-btn");
    await panel.waitForFunction(()=>document.querySelector("#brand-logo").src.endsWith("wordmark-dark.png"));
    await panel.selectOption("#lang-select-settings","ta-IN");
    await panel.waitForFunction(()=>currentState.languageCode==="ta-IN");
    await panel.click("#settings-close");
    await shot(panel, "dark", 320, 690);
    const popup=ctx.waitForEvent("page");
    await panel.locator(".stores a").first().press("Enter");
    const store=await popup;
    await store.waitForLoadState();
    assert.equal(new URL(store.url()).hostname,"www.swiggy.com");
    await store.close();
    let shop = await ctx.newPage();
    await shop.route(base + "cart", (r) =>
      r.fulfill({ contentType: "text/html", body: testHTML }),
    );
    await shop.goto(base + "cart");
    await shop.bringToFront();
    await shop.exposeFunction("postBill", (data) => {
      console.log(data);
      return panel.evaluate((data) => window.bill(data.result), data);
    });
    await shop.evaluate(() => {
      window.chrome = window.chrome || {};
      chrome.runtime = {
        onConnect: {
          addListener(f) {
            window.connectReader = f;
          },
        },
      };
    });
    const readerScripts = [
      "extension/services/fee-classifier.js",
      "extension/adapters/base.js",
      "extension/adapters/swiggy.js",
      "extension/adapters/blinkit.js",
      "extension/adapters/zepto.js",
      "extension/adapters/zomato.js",
      "extension/adapters/amazon.js",
      "extension/adapters/flipkart.js",
      "extension/adapters/myntra.js",
      "extension/adapters/generic.js",
      "extension/services/cart-reader.js",
      "extension/reader.js",
    ];
    for (const file of readerScripts) {
      await shop.addScriptTag({
        content: fs
          .readFileSync(file, "utf8")
          .replaceAll("location.hostname", JSON.stringify("www.swiggy.com")),
      });
    }
    await shop.evaluate(() =>
      window.connectReader({
        name: "rukpay-bill",
        postMessage: window.postBill,
        onMessage: { addListener() {} },
        onDisconnect: { addListener() {} },
      }),
    );

    await shot(panel, "fixture", 390, 852);
    console.log(
      "bill",
      errors,
      await shop.locator("body").innerText(),
      await panel.locator("#active-cart").innerText(),
    );
    assert.match(
      await panel.locator("#active-cart").innerText(),
      /Whole wheat bread × 2/,
    );
    assert.match(
      await panel.locator("#active-cart").innerText(),
      /Oat milk × 1/,
    );
    for (const w of [320,360,390,430,500]) {
      await shot(panel,"bill-"+w,w,460);
      assert(await panel.evaluate(()=>document.querySelector(".app").scrollWidth<=innerWidth));
    }
    await panel.setViewportSize({width:390,height:840});
    await panel.evaluate(()=>document.documentElement.style.zoom="2");
    assert(await panel.evaluate(()=>document.querySelector(".app").scrollWidth <= document.querySelector(".app").clientWidth),"200% bill overflow");
    await panel.evaluate(()=>document.documentElement.style.zoom="1");
    // Short silent PCM WAV exercises the browser decoder and play control.
    const wav=Buffer.alloc(844);
    wav.write("RIFF"); wav.writeUInt32LE(836,4); wav.write("WAVEfmt ",8);
    wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28);
    wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
    wav.write("data",36); wav.writeUInt32LE(800,40);
    await panel.route("**/api/intercept", async (r) => {
      const d = r.request().postDataJSON();
      assert(!JSON.stringify(d).includes("Oat milk"));
      assert.equal(d.total_paise, 23600);
      await r.fulfill({
        json: { analysis: { voice_script: "Order total ₹236" }, audio: {audio_base64:wav.toString("base64"),mime_type:"audio/wav"} },
      });
    });
    await panel.click("#ask");
    await panel.waitForFunction(() =>
      document.querySelector("#ai-result")?.innerText.includes("₹236"),
    );
    await panel.click("#ai-result button");
    await panel.waitForFunction(()=>activeSound?.ended);
    await panel.click("#mic-btn");
    await panel.waitForSelector("#cancel-mic");
    await panel.evaluate(()=>window.testTrack=activeStream.getTracks()[0]);
    await panel.click("#cancel-mic");
    assert(await panel.evaluate(()=>window.testTrack.readyState==="ended"));
    await panel.fill("#limit", "250");
    await panel.click("#limit-form button");
    assert.match(await panel.locator("output").innerText(), /14 under/);
    await shop
      .locator("#amount")
      .evaluate((el) => (el.firstChild.nodeValue = "₹242"));
    await panel.waitForFunction(
      () => document.querySelector(".due strong")?.innerText === "₹242",
    );
    assert.equal(await panel.inputValue("#limit"),"250");
    assert.match(await panel.innerText("output"),/₹8 under/);
    assert.match(await panel.innerText(".changes"),/Total \+₹6/);
    await shop.evaluate(()=>{
      document.querySelector(".quantity").textContent="3";
      document.querySelector("main > div:nth-of-type(3)").remove();
    });
    await panel.waitForFunction(()=>document.querySelector(".changes")?.innerText.includes("quantity"));
    assert.match(await panel.innerText(".changes"),/Platform fee removed/);
    await panel.click("#pause-cart-btn");
    await panel.waitForFunction(
      () => document.querySelector("#pause-cart-btn").disabled,
    );
    await panel.click("#tab-insights");
    await panel.click("#insights-sub-activity");
    await panel.click(".resume-pause-btn");
    await panel.click("#tab-shield");
    await shop
      .locator("main")
      .evaluate((n) =>
        n.insertAdjacentHTML("beforeend", '<p id="dup">Grand total ₹999</p>'),
      );
    await panel.waitForSelector("#hint");
    assert.match(await panel.innerText("#hint"),/Several totals/);
    await shop.locator("#dup").evaluate((n) => n.remove());
    await panel.waitForSelector(".due");
    await shop
      .locator("main")
      .evaluate(
        (n) =>
          (n.innerHTML =
            '<div>Item total ₹1,200.75</div><p>Coupon −₹10.50</p><label><input type="checkbox"><span>Tip ₹50</span></label><div>To pay ₹1,190.25</div>'),
      );
    await panel.waitForFunction(
      () =>
        document.querySelector(".due strong")?.innerText.replace(",", "") ===
        "₹1190.25",
    );
    assert.doesNotMatch(
      await panel.locator("#active-cart").innerText(),
      /Tip|Unexplained difference/,
    );
    // Hold a typed decision until after activation of an unrelated tab.
    let finish;
    const pending=new Promise(resolve=>finish=resolve);
    await panel.route("**/api/rebuttal/text",async route=>{
      await pending;
      await route.fulfill({json:{status:"OK",verdict:{decision:"ALLOW",voice_reply:"Old decision"}}});
    });
    const submitted=panel.waitForRequest("**/api/rebuttal/text");
    await panel.fill("#typed-defense","Synthetic reason");
    await panel.press("#typed-defense","Enter");
    await submitted;
    await panel.evaluate(() => switchMockTab());
    finish();
    await panel.waitForTimeout(200);
    assert.equal(await panel.inputValue("#typed-defense"),"");
    assert.doesNotMatch(await panel.innerText("body"),/Old decision/);
    await panel.click("#tab-insights");
    await panel.click("#insights-sub-activity");
    await panel.click("#reset-btn");
    await panel.click("#reset-btn");
    await panel.waitForSelector("#radar-stats.radar-empty");
    await panel.click("#tab-shield");
    await panel.waitForSelector("#hint");
    assert.doesNotMatch(
      await panel.locator("#active-cart").innerText(),
      /Coupon|Oat milk/,
    );
    console.log("tab isolation passed");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
