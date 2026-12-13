// Keep the invitation token in this page's memory only; erase the query before loading other resources.
(() => {
  const token = new URLSearchParams(location.search).get('token') || '';
  history.replaceState(null, '', '/set-password');
  addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('password-form');
    if (/^[A-Za-z0-9_-]{16,512}$/.test(token)) document.getElementById('password-token').value = token;
    else { form.parentElement.hidden = true; document.getElementById('link-error').hidden = false; }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (document.getElementById('password').value !== document.getElementById('password2').value) {
        event.preventDefault();
        document.getElementById('password2').setCustomValidity('Enter the same password twice.');
        document.getElementById('password2').reportValidity();
        return;
      }
      const button = form.querySelector('button'); button.disabled = true;
      const error = document.getElementById('save-error'); error.hidden = true;
      try {
        const response = await fetch('/set-password', { method: 'POST', credentials: 'same-origin',
          headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams(new FormData(form)), signal: AbortSignal.timeout(20000) });
        const result = await response.json();
        if (result.ok) { location.replace('/portal?password=updated'); return; }
        error.textContent = result.error || 'We could not save your password. Please try again.';
      } catch { error.textContent = 'We could not save your password. Please try again.'; }
      error.hidden = false; button.disabled = false;
    });
    document.getElementById('password2').addEventListener('input', event => event.target.setCustomValidity(''));
  });
})();
