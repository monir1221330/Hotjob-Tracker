const stateLimit = 2 * 1024 * 1024;
const noCache = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

function json(data, status = 200) {
  return Response.json(data, { status, headers: noCache });
}

async function readState(request) {
  const chunks = [];
  let size = 0;
  for await (const bytes of request.body) {
    size += bytes.length;
    if (size > stateLimit) return null;
    chunks.push(bytes);
  }
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(buffer));
}

const publicRecordFields = [
  'id','date','draftDate','company','service','quantity','comments','legacyDone','draft',
  'isUpdate','cm','onlinePayment','free','eRecruitment','manualTotal','foreignBdtTotal',
  'foreignTotal','discount','fixedTaxTotal','tickerDate','tickerComment'
];
const statusFields = ['live','categoryLive','idInput','updateDone','link'];
const billFields = ['rate','grossSubtotal','onlineDiscount','subtotal','vat','total','manual'];

function pick(source,fields) {
  return Object.fromEntries(fields.filter(key => Object.hasOwn(source ?? {},key)).map(key => [key,source[key]]));
}

function publicRecord(record) {
  const result = pick(record,publicRecordFields);
  if (record.bill) result.bill = pick(record.bill,billFields);
  if (record.companyChecks) result.companyChecks = pick(record.companyChecks,statusFields);
  if (Array.isArray(record.checks)) result.checks = record.checks.map(check => pick(check,statusFields));
  return result;
}

function html(content,status = 200) {
  return new Response(content,{status,headers:{
    ...noCache,'Content-Type':'text/html; charset=utf-8','X-Frame-Options':'SAMEORIGIN'
  }});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const owner = request.headers.get('oai-authenticated-user-id');
    const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
    const adminEmail = env.TRACKER_ADMIN_EMAIL?.trim().toLowerCase();
    const canEdit = Boolean(owner && adminEmail && email === adminEmail);

    if (url.pathname === '/' && request.method === 'GET') {
      return html(trackerHtml.replace('<body data-view="admin">','<body data-view="public">'));
    }

    if (url.pathname === '/api/public-records' && request.method === 'GET') {
      const state = await env.DB.prepare('SELECT s.revision, s.payload FROM tracker_state s JOIN tracker_public_owner p ON p.owner_id = s.owner_id WHERE p.slot = 1').first();
      const records = state ? JSON.parse(state.payload).records.map(publicRecord) : [];
      return json({revision:state?.revision ?? 0,records,companies:[]});
    }

    if (url.pathname === '/admin' && request.method === 'GET') {
      if (!owner) {
        return html('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tracker Admin Login</title><body><main><h1>Tracker Admin Login</h1><p><a href="/signin-with-chatgpt?return_to=%2Fadmin" target="_top">Sign in with ChatGPT</a></p><p><a href="/">Back to Public View</a></p></main></body></html>',401);
      }
      if (!canEdit) return json({error:'This account is not an administrator.'},403);
      await env.DB.prepare('INSERT INTO tracker_public_owner (slot,owner_id) VALUES (1,?) ON CONFLICT(slot) DO NOTHING').bind(owner).run();
      return html(trackerHtml);
    }

    if (url.pathname !== '/api/state') return json({error:'Not found.'},404);
    if (!canEdit) return json({error:'Administrator access required.'},owner ? 403 : 401);
    if (request.method === 'GET') {
      const state = await env.DB.prepare('SELECT revision, payload FROM tracker_state WHERE owner_id = ?').bind(owner).first();
      return json(state ? {revision:state.revision,...JSON.parse(state.payload)} : {revision:0,records:[],companies:[]});
    }
    if (request.method !== 'PUT') return json({ error: 'Method not allowed.' }, 405);
    if (request.headers.get('Origin') !== url.origin) return json({ error: 'Invalid origin.' }, 403);

    let state;
    try {
      state = await readState(request);
    } catch {
      return json({ error: 'Invalid tracker data.' }, 400);
    }
    if (!state || !Number.isSafeInteger(state.revision) || state.revision < 0 ||
        !Array.isArray(state.records) || !Array.isArray(state.companies)) {
      return json({ error: 'Invalid or oversized tracker data.' }, 400);
    }
    const payload = JSON.stringify({ records: state.records, companies: state.companies });
    const write = state.revision === 0
      ? env.DB.prepare('INSERT INTO tracker_state (owner_id, revision, payload) VALUES (?, 1, ?) ON CONFLICT(owner_id) DO NOTHING RETURNING revision').bind(owner, payload)
      : env.DB.prepare('UPDATE tracker_state SET revision = revision + 1, payload = ? WHERE owner_id = ? AND revision = ? RETURNING revision').bind(payload, owner, state.revision);
    const result = await write.first();
    return result ? json(result) : json({ error: 'The tracker changed on another device.' }, 409);
  }
};
