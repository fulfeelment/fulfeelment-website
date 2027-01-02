const ROUTES = new Map([
  ['consulting', 'consult@fulfeelment.com'],
  ['coaching', 'coach@fulfeelment.com'],
  ['general', 'info@fulfeelment.com'],
]);
const TOPICS = new Set([
  'Consulting and Innovation Adoption Leadership', 'AI adoption',
  'Initiative recovery', 'Team development', 'Executive coaching',
  'Career coaching', 'Other',
]);
const ACTION = 'contact';
const MAX_BYTES = 32_768;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...extra },
});
const error = (message, status, extra) => json({ok: false, message}, status, extra);
const unavailable = () => error('Online sending is unavailable. Please use the email or copy option below.', 503);
const ambiguous = () => error('Delivery could not be confirmed. Your message is still here. Retry the same inquiry or contact us by email with the possibility that it was already submitted.', 502);
function ready(env) {
  return Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY && env.RESEND_API_KEY &&
    env.CONTACT_FROM && env.CONTACT_RATE_LIMITER && env.CONTACT_HOSTNAMES &&
    !/^\d+x0+/.test(env.TURNSTILE_SITE_KEY) && !/^\d+x0+/.test(env.TURNSTILE_SECRET_KEY));
}
function hostAllowed(env, hostname) {
  return (env.CONTACT_HOSTNAMES || '').split(',').map(s => s.trim().toLowerCase()).includes(hostname.toLowerCase());
}
async function boundedJson(request) {
  const declared = request.headers.get('Content-Length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > MAX_BYTES)) throw new RangeError('body');
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError('body');
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let size = 0, text = '';
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw new RangeError('body'); }
      text += decoder.decode(value, {stream:true});
    }
    return JSON.parse(text + decoder.decode());
  } finally { reader.releaseLock(); }
}
function clean(value, max, required = false, multiline = false) {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value) || (!multiline && /[\r\n\t]/.test(value))) throw Error('field');
  const out = value.trim().replace(/\r\n?/g, '\n');
  if (required && !out) throw Error('field');
  return out;
}
function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('body');
  const keys = ['name','email','company','topics','message','context','token','requestId'];
  if (Object.keys(data).some(k => !keys.includes(k))) throw Error('field');
  const name = clean(data.name,100,true);
  const email = clean(data.email,254,true);
  const company = clean(data.company,150);
  const message = clean(data.message,4000,true,true);
  if (!EMAIL.test(email) || email.split('@')[0].length > 64 || /^\.|\.\.|\.@/.test(email)) throw Error('email');
  if (!ROUTES.has(data.context) || (typeof data.requestId !== 'string' || !UUID.test(data.requestId)) || !Array.isArray(data.topics) || data.topics.length > TOPICS.size || data.topics.some(t => !TOPICS.has(t))) throw Error('field');
  const topics = [...new Set(data.topics)].sort();
  const token = clean(data.token,2048,true);
  return {name,email,company,message,topics,context:data.context,token,requestId:data.requestId};
}
function emailBody(data) {
  return [
    'New inquiry from the Fulfeelment website',
    `Reference: ${data.requestId}`, `Name: ${data.name}`, `Email address: ${data.email}`,
    data.company && `Company: ${data.company}`, data.topics.length && `Topics: ${data.topics.join(', ')}`,
    `Inquiry route: ${data.context}`, '', 'Message:', data.message,
  ].filter(line => line !== false && line !== 0 && line !== '').join('\n');
}
// Dependency injection is for local tests only. The deployed entry point always uses platform fetch.
export function makeWorker(fetchExternal = fetch) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
      const config = url.pathname === '/api/contact-config';
      const contact = url.pathname === '/api/contact';
      if (!config && !contact) return error('Not found.',404);
      if (request.method !== (config ? 'GET' : 'POST')) return error('Method not allowed.',405,{Allow:config?'GET':'POST'});
      if (!ready(env) || !hostAllowed(env,url.hostname)) return unavailable();
      if (config) return json({siteKey:env.TURNSTILE_SITE_KEY});
      if (request.headers.get('Origin') !== url.origin) return error('Open the contact form on our website to submit an inquiry.',403);
      if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return error('Invalid submission format.',415);
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
      try {
        // Approximate per-location limit; no IP logging or database. Turnstile is mandatory.
        const rate = await env.CONTACT_RATE_LIMITER.limit({key:ip});
        if (!rate.success) return error('Too many attempts. Please try again later or use email.',429,{'Retry-After':'60'});
      } catch { return unavailable(); }
      let data;
      try { data = validate(await boundedJson(request)); }
      catch (err) { return error('Please check the required fields, email address and message length.',err instanceof RangeError ? 413 : 400); }
      try {
        const verification = await fetchExternal('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:data.token,...(ip==='unknown'?{}:{remoteip:ip})}),
          signal:AbortSignal.timeout(10_000),
        });
        if (!verification.ok) return unavailable();
        const check = await verification.json();
        if (!check.success || check.action !== ACTION || check.hostname !== url.hostname) return error('Verification expired or failed. Please complete the check and try again.',403);
      } catch { return unavailable(); }
      // The requester cannot specify the destination, sender, subject, or custom headers.
      // Plain text body avoids HTML injection; validated single email becomes Reply-To only.
      const payload = {from:env.CONTACT_FROM, to:[ROUTES.get(data.context)], reply_to:data.email,
        subject:'Fulfeelment website inquiry', text:emailBody(data)};
      try {
        const response = await fetchExternal('https://api.resend.com/emails',{
          method:'POST', headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json',
            'Idempotency-Key':`fulfeelment/contact/${data.requestId}`},
          body:JSON.stringify(payload), signal:AbortSignal.timeout(15_000),
        });
        if (response.status === 429) return error('The mail service is temporarily at capacity. Please try later or use email.',503);
        if (!response.ok) return ambiguous();
        const accepted = await response.json();
        if (!accepted || typeof accepted.id !== 'string' || !accepted.id || accepted.id.length > 128) return ambiguous();
        // Provider accepted, not a claim of mailbox delivery. Never return content or secrets.
        return json({ok:true,receipt:accepted.id});
      } catch { return ambiguous(); }
    },
  };
}
export default makeWorker();
