// A page the iPhone app opened (?from=app) must not lead to a purchase outside the App Store. This marks the page,
// and the rest of this browser tab, with class="from-app" on <html>; styles.css then hides every pass, sign-in and
// price link. A classic script loaded first in <head>, so the class is set before the page draws.
// See docs/IOS-EXTERNAL-LINK-RISK.md.
(function () {
  let on = new URLSearchParams(location.search).get('from') === 'app';
  try {
    if (on) sessionStorage.setItem('ei_from_app', '1');
    else on = sessionStorage.getItem('ei_from_app') === '1';
  } catch (e) { /* storage blocked: this page only */ }
  if (on) document.documentElement.classList.add('from-app');
}());
