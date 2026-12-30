// Direct file previews need a filename where a web server would resolve the directory.
if (location.protocol === 'file:') {
  for (const link of document.querySelectorAll('a[href="./"], a[href^="./#"]')) {
    link.setAttribute('href', 'index.html' + link.hash);
  }
}

(() => {
  const current = document.currentScript.dataset.release;
  if (!/^https?:$/.test(location.protocol)) return;
  let busy = false;
  function editing() {
    return [...document.forms].some(form =>
      form.contains(document.activeElement) || form.querySelector('button:disabled') ||
      [...form.elements].some(field => field.type !== 'hidden' &&
        (field.checked || field.value?.length)));
  }
  async function check() {
    if (busy || document.hidden || editing()) return;
    busy = true;
    try {
      const response = await fetch('release.json?t=' + Date.now(), {
        cache: 'no-store', signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) return;
      const {version} = await response.json();
      const url = new URL(location.href);
      if (!/^[a-f0-9]{16}$/.test(version) || version === current ||
          url.searchParams.get('v') === version || document.hidden || editing()) return;
      url.searchParams.set('v', version);
      location.replace(url.href);
    } catch {
      // A failed check leaves the page usable. Retry on return or next interval.
    } finally {
      busy = false;
    }
  }
  window.addEventListener('pageshow', check);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  setInterval(check, 60000);
})();
