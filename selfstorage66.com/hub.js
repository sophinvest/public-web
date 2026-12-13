const H = require('./hub-views');
const L = require('./lib');
const C = require('./hub-config');
// Keep only the public contract even if an upstream implementation changes.
function publicUnits(data) {
  if (!Array.isArray(data?.units) || data.units.length > 100) throw new Error('inventory');
  return data.units.map(u => {
    if (typeof u.id !== 'string' || typeof u.label !== 'string' || typeof u.status !== 'string') throw new Error('inventory');
    return { id:u.id,label:u.label,squareFeet:u.squareFeet ?? null,marketRent:u.marketRent ?? null,status:u.status };
  });
}
function install(router, { callAdmin, sendInquiry, limited }) {
  async function inventory() {
    const r = await callAdmin({ action:'hub_availability' });
    if (r.status !== 200) throw new Error('inventory');
    return publicUnits(r.json);
  }
  const render = (req,res,opts) => res.send(H.home({ csrf:req.portalCsrf,...opts }));
  router.get('/', async (req,res,next) => {
    if (!req.portalProfile.hub) return next();
    try { render(req,res,{units:await inventory()}); }
    catch { render(req,res.status(503),{unavailable:true}); }
  });
  router.get('/hub/availability', async (req,res) => {
    if (!req.portalProfile.hub) return res.status(404).end();
    if (limited('hub-read:'+req.ip,120)) return res.status(429).json({error:'Please try again later'});
    try { res.json({units:await inventory()}); }
    catch { res.status(503).json({error:'Live availability is temporarily unavailable'}); }
  });
  router.post('/hub/inquiry', async (req,res) => {
    if (!req.portalProfile.hub) return res.status(404).end();
    if (limited('hub-inquiry:'+req.ip,5,3600e3)) return res.status(429).send('Too many requests. Please try again later.');
    if (req.body.website) return res.redirect(303,'/?request=received#request');
    let units;
    try { units=await inventory(); } catch { return render(req,res.status(503),{unavailable:true,result:'fail',values:req.body}); }
    const v=L.validateBooking(req.body), id=String(req.body.unit || '');
    for (const [key,max] of [['name',120],['email',254],['phone',40],['notes',1000]]) if (String(req.body[key]||'').length>max) v.errors[key]='Please use a shorter value.';
    const unit=units.find(u=>u.id===id && u.status==='available');
    if (id && !unit) v.errors.unit='This office is no longer listed as available. Please choose another office or a general enquiry.';
    if (Object.keys(v.errors).length) return render(req,res.status(400),{units,errors:v.errors,values:req.body});
    const text=`Viewing / office enquiry for The Hub, ${C.address}\n\nName: ${v.value.name}\nEmail: ${v.value.email}\nPhone: ${v.value.phone}\nOffice: ${unit?.label || 'General enquiry'}\nNotes: ${v.value.notes}`;
    try {
      await sendInquiry({ subject:'The Hub office enquiry',text,replyTo:v.value.email });
      // No account, lease, hold or payment is created by an enquiry.
      render(req,res,{units,result:'ok'});
    } catch { render(req,res.status(502),{units,result:'fail',values:req.body}); }
  });
}
module.exports = { install, publicUnits };
