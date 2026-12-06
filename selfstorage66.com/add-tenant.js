// Office tool: node add-tenant.js <email> <name> <unit> <rentDollars> <balanceDollars>   (password read from env TENANT_PASSWORD)
const fs = require("fs"), path = require("path"), L = require("./lib");
const f = path.join(process.env.DATA_DIR || path.join(__dirname, "data"), "tenants.json");
const [email, name, unit, rent, bal] = process.argv.slice(2);
if (!email || !process.env.TENANT_PASSWORD) { console.error("usage: TENANT_PASSWORD=... node add-tenant.js email name unit rent balance"); process.exit(1); }
let t = []; try { t = JSON.parse(fs.readFileSync(f, "utf8")); } catch {}
t = t.filter((x) => x.email !== email.toLowerCase());
t.push({ email: email.toLowerCase(), name, unit, rentCents: Math.round(rent * 100), balanceCents: Math.round(bal * 100), passwordHash: L.hashPassword(process.env.TENANT_PASSWORD), payments: [] });
fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(t, null, 2)); console.log("saved", email);
