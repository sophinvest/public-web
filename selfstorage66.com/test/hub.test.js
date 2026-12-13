const test=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const http=require('node:http');
const P=require('../tenant-portal');
const H=require('../hub-views');
const C=require('../hub-config');
const host='thehub-winslow.51-81-243-93.sslip.io';
const units=[{id:'586d4514-fed4-41a4-a70f-3f91c88d2bd5',label:'Hub 2',squareFeet:400,marketRent:'800.00',status:'available',tenant_name:'PRIVATE'},
 {id:'other',label:'Hub 3',squareFeet:134,marketRent:'300.00',status:'occupied'}];
function harness(portalCall=async()=>({status:401,json:{}})) {
 const app=express();let inventory=units,mail=[],reads=0;
 P.install(app,{env:{NODE_ENV:'production',HUB_PORTAL_ORIGIN:'https://'+host},secret:'local-session-secret',loadTenants:()=>[],who:()=>null,setLegacySession:()=>{},payEnabled:false,
  sendInquiry:async m=>mail.push(m),callAdmin:async body=>{
   if(body.action==='hub_availability'){reads++;return inventory===null?{status:503,json:{}}:{status:200,json:{units:inventory}};}
   return portalCall(body);
  }});
 app.get('/',(_q,r)=>r.send('storage home'));
 const server=app.listen(0,'127.0.0.1');const ready=new Promise(r=>server.once('listening',r));
 async function request(path='/',body,headers={}){
  await ready;return new Promise((resolve,reject)=>{
   const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method:body?'POST':'GET',headers:{host,origin:'https://'+host,...(body?{'content-type':'application/x-www-form-urlencoded'}:{}),...headers}},res=>{let text='';res.on('data',x=>text+=x);res.on('end',()=>resolve({status:res.statusCode,text,headers:res.headers}));});req.on('error',reject);req.end(body?new URLSearchParams(body).toString():undefined);
  });
 }
 return {request,setInventory:x=>inventory=x,mail,reads:()=>reads,close:()=>new Promise(r=>server.close(r))};
}
const cookies=r=>(r.headers['set-cookie']||[]).map(c=>c.split(';')[0]).join('; ');
const csrf=r=>r.text.match(/name="csrf" value="([^"]+)"/)[1];
test('Hub host, public contract, shared branding and storage isolation',async()=>{
 const h=harness();try{
  const page=await h.request();assert.equal(page.status,200);assert.match(page.text,/The Hub/);assert.match(page.text,/Office use for professional services/);assert.match(page.text,/\$800\.00\/month/);assert.doesNotMatch(page.text,/PRIVATE|675|375-3883|SelfStorage66/);assert.equal(page.headers['cache-control'],'no-store, max-age=0');
  const data=await h.request('/hub/availability');assert.equal(data.status,200);assert.doesNotMatch(data.text,/tenant_name|PRIVATE/);assert.equal(JSON.parse(data.text).units[0].marketRent,'800.00');
  for(const path of ['/rent','/book','/portal/pay','/portal/stripe-webhook'])assert.equal((await h.request(path)).status,404);
  const login=await h.request('/portal');assert.match(login.text,/The Hub/);assert.match(login.text,/name="email"/);assert.doesNotMatch(login.text,/Edgewood|Sophinvest · Tenant portal/);
  assert.match((await h.request('/set-password')).text,/The Hub/);
  assert.equal((await h.request('/hub/availability',null,{host:'tenant.sophinvest.com'})).status,404);
  assert.equal((await h.request('/hub/availability',null,{host:'evil.test'})).status,421);
  assert.equal(C.origin({HUB_PORTAL_ORIGIN:'http://'+host}),null);assert.equal(C.origin({HUB_PORTAL_ORIGIN:'https://'+host+'/path'}),null);
 }finally{await h.close();}
});
test('one inventory drives map/list; empty and failure are distinct; stored prices are escaped',async()=>{
 const h=harness();try{
  h.setInventory([]);const empty=await h.request();assert.match(empty.text,/No offices are currently listed/);assert.doesNotMatch(empty.text,/Live availability is temporarily unavailable/);
  h.setInventory(null);const failure=await h.request();assert.equal(failure.status,503);assert.match(failure.text,/Live availability is temporarily unavailable/);assert.doesNotMatch(failure.text,/No offices are currently listed/);
  const escaped=H.home({units:[{...units[0],label:'<script>BAD</script>',marketRent:null}]});assert.doesNotMatch(escaped,/<script>BAD/);assert.match(escaped,/Ask for rent/);
 }finally{await h.close();}
});
test('inquiry uses same-host CSRF and rechecks available unit without creating a hold/payment',async()=>{
 const h=harness();try{
  const page=await h.request(),body={csrf:csrf(page),name:'Test Fixture',email:'fixture@example.test',phone:'5555550100',unit:units[0].id,notes:'Local harness only'};
  const headers={cookie:cookies(page)};
  assert.equal((await h.request('/hub/inquiry',body,{...headers,origin:'https://evil.test'})).status,403);assert.equal(h.mail.length,0);
  h.setInventory(units.map(u=>({...u,status:'occupied'})));
  assert.equal((await h.request('/hub/inquiry',body,headers)).status,400);assert.equal(h.mail.length,0);
  h.setInventory(units);const sent=await h.request('/hub/inquiry',body,headers);assert.equal(sent.status,200);assert.match(sent.text,/No office is held/);assert.equal(h.mail.length,1);assert.match(h.mail[0].text,/Hub 2/);assert.doesNotMatch(h.mail[0].text,/PRIVATE/);assert.equal(h.mail[0].replyTo,'fixture@example.test');
  const invalid=await h.request('/hub/inquiry',{...body,unit:'cross-property-unit'},headers);assert.equal(invalid.status,400);assert.equal(h.mail.length,1);
 }finally{await h.close();}
});

test('Hub participates in shared one-use login transfer and three-portal chooser',async()=>{
 const token='T'.repeat(43)+'.'+'S'.repeat(43);let portals=[{host,name:'The Hub',units:[{leaseId:'hub-lease',propertyAddress:'Desmond',unitLabel:'Hub 2'}]}];
 const h=harness(async b=>{
  if(b.action==='login')return {status:200,json:{ok:true,session:'local-fixture-session',portals}};
  if(b.action==='handoff'){assert.equal(b.host,host);return {status:200,json:{ok:true,token,host}};}
  if(b.action==='redeem_handoff')return {status:200,json:{ok:true,session:'redeemed-local'}};
  return {status:200,json:{ok:true,leases:[],portals}};
 });
 try{
  const general='tenant.sophinvest.com',page=await h.request('/portal',null,{host:general});
  const signed=await h.request('/portal/login',{csrf:csrf(page),email:'local@example.test',password:'local-fixture-password'},{host:general,origin:'https://'+general,cookie:cookies(page)});
  assert.equal(signed.status,303);assert.equal(new URL(signed.headers.location).host,host);
  assert.match(signed.headers['content-security-policy'],new RegExp('form-action[^;]*https://'+host.replaceAll('.','\\.')));
  const target=await h.request('/portal/handoff');assert.equal(target.status,200);
  const accepted=await h.request('/portal/handoff',{csrf:csrf(target),token},{cookie:cookies(target)});assert.equal(accepted.status,200);
  const local=await h.request('/portal');const own=await h.request('/portal/login',{csrf:csrf(local),email:'local@example.test',password:'local-fixture-password'},{cookie:cookies(local)});
  assert.equal(own.headers.location,'/portal');
  const jar=cookies(local)+'; '+cookies(own);
  assert.equal((await h.request('/portal?view=account',null,{cookie:jar})).status,200);
  portals=[...portals,{host:general,name:'General',units:[{leaseId:'general',propertyAddress:'General property',unitLabel:'1'}]},{host:'selfstorage66.com',name:'Storage',units:[{leaseId:'storage',propertyAddress:'Storage property',unitLabel:'2'}]}];
  const chooser=await h.request('/portal',null,{cookie:jar});assert.equal(chooser.status,200);assert.match(chooser.text,/Choose your portal/);assert.match(chooser.text,/General property/);assert.match(chooser.text,/Storage property/);
 }finally{await h.close();}
});
