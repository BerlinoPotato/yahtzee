// Push only. No fetch handler, account data or private routes.
self.addEventListener('push',event=>{
  const {mode,gameId,slot,language}=event.data.json();
  const th=language==='th';
  event.waitUntil(self.registration.showNotification(th?'ถึงตาคุณแล้ว':'It’s your turn!',{
    body:th?'เปิดตารางคะแนน':'Open your scorecard.',icon:'./yahtzee-online-192.png',
    tag:'yahtzee-turn',data:{mode,gameId,slot}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const {mode,gameId,slot}=event.notification.data;
  if(!['virtual','physical'].includes(mode)||!(/^[a-f0-9]{32}$/).test(gameId)||!(/^\d{1,2}$/).test(slot))return;
  const url=new URL('./',self.location.href);
  url.hash='return/'+[mode,gameId,slot].join('/');
  event.waitUntil(self.clients.openWindow(url.href));
});
