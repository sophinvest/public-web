// SOP-13066: one named origin setting, same value on public-web and admin.
function origin(env = process.env) {
  try {
    const url = new URL(env.HUB_PORTAL_ORIGIN);
    return url.protocol === 'https:' && !url.username && !url.password && url.origin === env.HUB_PORTAL_ORIGIN ? url.origin : null;
  } catch { return null; }
}
// Public contacts are one list. Until staff names/numbers are confirmed, use
// the existing inquiry pattern; never borrow the Edgewood phone for Winslow.
const contacts = [{ name: 'The Hub leasing office', href: '/#request', label: 'Request a viewing or ask about an office' }];
module.exports = { origin, contacts, address: '601 West Desmond Street, Winslow, AZ 86047' };
