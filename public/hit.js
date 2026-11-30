// Beamsite: tells the globe about this page view. Put it on every page of your site:
//   <script async src="https://beamsite.YOURNAME.workers.dev/hit.js"></script>
(() => {
  const me = document.currentScript, to = new URL('api/hit', me ? me.src : location.href).href;
  const body = JSON.stringify({ path: location.pathname });
  if (!navigator.sendBeacon?.(to, body)) fetch(to, { method: 'POST', body, keepalive: true, mode: 'no-cors' }).catch(() => {});
})();
