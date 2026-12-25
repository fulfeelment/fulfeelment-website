// Use the same calendar year for every visitor, based on Flower Mound, Texas.
(() => {
  const year = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric'
  });
  const end = document.getElementById('copyright-year');
  function update() {
    end.textContent = year.format(new Date());
  }
  update();
  window.addEventListener('pageshow', update);
  document.addEventListener('visibilitychange', update);
})();
