// Delegation keeps the hold active through live scorecard redraws.
let compareInput;
const stopComparing = () => {
  compareInput = undefined;
  document.documentElement.removeAttribute('data-comparing');
};
function startComparing(event, input) {
  if (!event.target.closest?.('[data-compare]') || compareInput !== undefined) return;
  event.preventDefault();
  compareInput = input;
  document.documentElement.setAttribute('data-comparing','');
}
document.addEventListener('pointerdown', event => {
  if (event.button === 0) startComparing(event,event.pointerId);
});
for (const type of ['pointerup','pointercancel']) {
  window.addEventListener(type,event => { if (compareInput === event.pointerId) stopComparing(); },true);
}
document.addEventListener('keydown', event => {
  if (!event.repeat && [' ','Enter'].includes(event.key)) startComparing(event,event.key);
});
window.addEventListener('keyup', event => { if (compareInput === event.key) stopComparing(); },true);
document.addEventListener('focusout', () => { if (typeof compareInput === 'string') stopComparing(); });
document.addEventListener('contextmenu', event => { if (event.target.closest?.('[data-compare]')) event.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopComparing(); });
for (const type of ['blur','pagehide','hashchange']) window.addEventListener(type,stopComparing);
