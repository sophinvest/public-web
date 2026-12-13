const nodemailer = require('nodemailer');
async function sendInquiry({ subject,text,replyTo }, env = process.env) {
  const tx=nodemailer.createTransport(env.SMTP_HOST
    ? {host:env.SMTP_HOST,port:Number(env.SMTP_PORT||25),secure:env.SMTP_SECURE==='true',auth:env.SMTP_USER?{user:env.SMTP_USER,pass:env.SMTP_PASS}:undefined,
       connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000}
    : {host:'aspmx.l.google.com',port:25,secure:false,tls:{rejectUnauthorized:false},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000});
  return tx.sendMail({from:env.MAIL_FROM||'Leasing office <mail@sophinvest.com>',to:env.BOOKING_TO||'jean@sophinvest.com',replyTo,subject,text});
}
module.exports = {sendInquiry};
