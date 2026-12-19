// Keep unrelated layout and persistence scenarios deterministic in their isolated context.
export async function startAsHuman(page){
  await page.waitForSelector('[data-draw]');
  await page.evaluate(()=>{
    const sample=crypto.getRandomValues.bind(crypto);
    let first=true;
    crypto.getRandomValues=bytes=>{
      if(bytes instanceof Uint8Array && bytes.length===1){
        bytes[0]=first?5:0;
        first=false;
        return bytes;
      }
      return sample(bytes);
    };
    window.restoreDice=()=>{crypto.getRandomValues=sample;delete window.restoreDice};
  });
  await page.click('[data-draw]');
  await page.waitForSelector('[data-advance]');
  await page.evaluate(()=>window.restoreDice());
  await page.click('[data-advance]');
  await page.waitForSelector('.opening-layer',{state:'detached'});
}
export async function openPreferences(page){
  await page.locator('.offline-dice-opener').press('Shift+F10');
  await page.click('#offline-options');
}
