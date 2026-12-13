// Selection is shared by pointer and keyboard; details remain usable without JS.
document.addEventListener('click', event => {
  const room=event.target.closest('[data-office]');
  if(room){const details=document.getElementById('office-'+room.dataset.office);if(details)details.open=true;}
  const ask=event.target.closest('[data-request-unit]');
  if(ask){const select=document.getElementById('unit');if(select){select.value=ask.dataset.requestUnit;select.focus();}}
});
