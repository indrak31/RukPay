const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:8000/";
(async () => {
  const browser = await chromium.launch({channel: "chromium"});
  try {
    for (const scale of [1,2]) {
      const page = await browser.newPage({
        deviceScaleFactor: scale, colorScheme: "dark",
        viewport: scale===1 ? {width:1280,height:830} : {width:390,height:810}
      });
      await page.route("**/api/**",r=>r.abort());
      await page.route("**/health",r=>r.fulfill({json:{ready:false}}));
      await page.addInitScript(()=>{
        const observer=new MutationObserver(()=>{
          const splash=document.querySelector("#splash-screen");
          if (splash && !window.started) window.started=performance.now();
          if (splash?.classList.contains("fade")) window.elapsed ??= performance.now()-started;
        });
        observer.observe(document,{childList:true,subtree:true,attributes:true});
      });
      await page.goto(base);
      await page.waitForSelector("#splash-screen.playing",{timeout:1800});
      assert.equal(await page.locator("#site").evaluate(el=>el.inert),true);
      if(scale===1){
        await page.waitForSelector("#splash-screen",{state:"detached",timeout:3000});
        const elapsed=await page.evaluate(()=>elapsed);
        assert(elapsed>1900 && elapsed<2220,elapsed);
        console.log("Intro fade started after",Math.round(elapsed),"ms");
      } else await page.keyboard.press("Escape");
      await page.reload();
      assert.equal(await page.locator("#splash-screen").count(),0);
      for (const mode of ["dark","light"]) {
        if(mode==="light") await page.locator(".home-head .appearance").click();
        await page.waitForFunction(mode=>Array.from(document.querySelectorAll(".home-head img,.brand-logo"))
          .every(i=>i.src.endsWith("wordmark-"+mode+".png") && i.naturalWidth>0),mode);
        assert.equal(await page.locator('link[rel="icon"]').getAttribute("href"),"/assets/rukpay-logo"+(mode==="dark"?"":"-light")+".png");
        await page.evaluate(()=>document.fonts.ready);
        if (process.env.RUKPAY_PREVIEW) await page.screenshot({path:process.env.RUKPAY_PREVIEW+"/home-"+mode+scale+".png",scale:"css"});
        await page.click('a[href="#demo"]');
        await page.waitForSelector("#home",{state:"hidden"});
        await page.waitForTimeout(650);
        assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
        if (process.env.RUKPAY_PREVIEW) await page.screenshot({path:process.env.RUKPAY_PREVIEW+"/demo-"+mode+scale+".png",scale:"css"});
        await page.click('.header a[href="#home"]');
        await page.waitForSelector("#home");
      }
      await page.close();
      console.log(scale+"× light/dark wordmarks, favicon and demo passed");
    }
    const page=await browser.newPage({reducedMotion:"reduce"});
    await page.goto(base);
    assert.equal(await page.locator("#splash-screen").count(),0);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
