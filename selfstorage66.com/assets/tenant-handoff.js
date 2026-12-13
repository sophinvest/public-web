/* Consume only the short-lived transfer, then erase it before any request. */
(() => {
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  history.replaceState(null, '', '/portal/handoff');
  addEventListener('DOMContentLoaded', async () => {
    const status = document.getElementById('handoff-status');
    if (!token || token.length > 1024 || !/^(?:[\w-]{43}|[\w-]+\.[\w-]{43})$/.test(token)) {
      status.textContent = 'This login transfer is invalid or expired. Please log in again.'; return;
    }
    try {
      const form = document.getElementById('handoff-form');
      const body = new URLSearchParams(new FormData(form)); body.set('token', token);
      const response = await fetch('/portal/handoff', { method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body, signal: AbortSignal.timeout(20000) });
      const result = await response.json();
      if (response.ok && result.ok && ['/portal', '/portal?view=account'].includes(result.location)) { location.replace(result.location); return; }
    } catch {}
    status.textContent = 'This login transfer is invalid or expired. Please log in again.';
  });
})();
