import assert from 'node:assert/strict';
import { readGame } from './live.mjs';

export async function verifyDisposedWrite(page, id, slot) {
  const path = '/games/' + id + '/players/' + slot + '/scores/2';
  let blocking = true;
  let held = 0;
  let writerClosed = false;
  const forwarded = [];

  await page.routeWebSocket(/127\.0\.0\.1:9000/, socket => {
    const server = socket.connectToServer();
    let heldOnThisSocket = false;
    socket.onMessage(message => {
      let frame;
      try { frame = JSON.parse(message.toString()).d; } catch { /* RTDB transport control frame. */ }
      if (frame?.a === 'p' && frame.b?.p === path) {
        if (blocking) {
          held++;
          heldOnThisSocket = true;
          return;
        }
        forwarded.push(frame.b.d.value);
      }
      server.send(message);
    });
    socket.onClose(() => {
      if (heldOnThisSocket) writerClosed = true;
      server.close();
    });
  });
  const score = page.locator('input[data-category="1"]');
  const confirm = page.locator('form[data-action="score"] button[type="submit"]');
  await score.fill('2');
  await confirm.click();
  await page.getByText('The score is still unconfirmed.', {exact: false}).waitFor({timeout: 25000});
  assert.ok(held > 0, 'a real score request was held before reaching RTDB');
  assert.ok(writerClosed, 'timed-out writer connection was closed');
  assert.ok(!(await readGame(id)).players[slot].scores?.[2], 'unacknowledged write did not reach RTDB');
  blocking = false;
  await page.context().setOffline(true);
  await page.context().setOffline(false);
  await page.getByText('Live', {exact:true}).waitFor();
  await score.fill('4');
  await confirm.click();
  await confirm.waitFor({state:'detached'});
  assert.deepEqual(forwarded, [4], 'only the explicitly resubmitted score was sent after reconnect');
  assert.deepEqual((await readGame(id)).players[slot].scores[2], {category:1, value:4, extra:0});
  console.log('PASS timed-out pre-commit writer disposed; reconnect sent only the explicit replacement score.');
}
