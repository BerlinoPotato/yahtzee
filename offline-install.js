const status = document.querySelector('#offline-readiness');
async function prepare() {
  if (!('serviceWorker' in navigator)) {
    status.textContent = 'This browser cannot save the app for offline use.';
    return;
  }
  status.textContent = 'Preparing for offline play…';
  try {
    const registration = await navigator.serviceWorker.register('./offline-sw.js', {scope:'./offline.html'});
    if (!registration.active) {
      const worker = registration.installing || registration.waiting;
      if (!worker) throw new Error('Installation unavailable');
      await new Promise((resolve, reject) => {
        function changed() {
          if (worker.state === 'activated') resolve();
          if (worker.state === 'redundant') reject(new Error('Download incomplete'));
        }
        worker.addEventListener('statechange', changed);
        changed();
      });
    }
    const ready = await new Promise(resolve => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => { channel.port1.close(); resolve(false); }, 20000);
      channel.port1.onmessage = event => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(event.data === true);
      };
      registration.active.postMessage('verify-offline', [channel.port2]);
    });
    if (!ready) throw new Error('Download incomplete');
    status.dataset.ready = 'true';
    status.textContent = 'Ready for offline play';
  } catch {
    status.textContent = 'Offline download incomplete. Reopen this page while connected to try again.';
  }
}
prepare();
