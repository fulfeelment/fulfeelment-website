(() => {
  'use strict';
  const form = document.querySelector('#contact form');
  const context = new URLSearchParams(location.search).get('inquiry');
  const route = context === 'coaching' ? 'coaching' : context === 'general' ? 'general' : 'consulting';
  const address = (route === 'coaching' ? 'coach' : route === 'general' ? 'info' : 'consult') + '@fulfeelment.com';
  const link = document.querySelector('#contact .actions a');
  const note = document.getElementById('send-status');
  const help = document.getElementById('send-help');
  const copy = document.getElementById('copy-text');
  const topics = document.getElementById('topics');
  const submit = form.querySelector('button[type="submit"]');
  const instructions = document.getElementById('contact-instructions');
  const challenge = document.getElementById('contact-challenge');
  const privacy = document.getElementById('contact-privacy');
  const copyStatus = document.getElementById('copy-status');
  link.textContent = address;
  link.href = 'mailto:' + address;
  document.getElementById('recipient').textContent = address;
  if (context) for (const a of document.querySelectorAll('a[href="#contact"]')) a.href = 'index.html#contact';
  let widgetId, token = '', online = false, busy = false, lastPayload = '', requestId = '', requestTime = 0;
  let successful = false;
  function say(message, success=false) { note.textContent = message; note.classList.toggle('is-success',success); if (!success) delete note.dataset.receipt; note.focus(); }
  function data() {
    const fd = new FormData(form);
    return {context:route,name:fd.get('name').trim(),email:fd.get('email').trim(),company:fd.get('company').trim(),
      topics:fd.getAll('topic'),message:fd.get('message').trim()};
  }
  function draftData() {
    const d = data();
    const fields = [['Name',d.name],['Email address',d.email],['Company',d.company],['Topics',d.topics.join(', ')],['Message',d.message]];
    const body = 'Hi Fulfeelment team,\r\n\r\nI’m reaching out through your website about the following.\r\n\r\n' +
      fields.filter(([,v])=>v).map(([label,v])=>label+': '+v).join('\n').replace(/\r?\n/g,'\r\n');
    return {body,url:link.href+'?subject=Website%20inquiry&body='+encodeURIComponent(body)};
  }
  function updateTopics() {
    const list = new FormData(form).getAll('topic');
    document.getElementById('topic-count').textContent = list.length>1 ? list.length+' topics selected' : list[0] || 'Choose one or more topics';
  }
  function showFallback() { copy.value = draftData().body; help.open = true; }
  function setOnline(value) {
    online = value;
    privacy.hidden = !online;
    submit.disabled = busy;
    submit.textContent = online ? 'Send inquiry →' : 'Open email draft →';
    instructions.textContent = online ? 'Your inquiry is sent directly using Cloudflare and Resend. We will follow up by email. Please leave out confidential information.' : 'Review and send your message in your email app. Please leave out confidential information.';
  }
  function resetChallenge() { token=''; if (widgetId!==undefined && window.turnstile) window.turnstile.reset(widgetId); }
  topics.addEventListener('change',updateTopics);
  window.addEventListener('pageshow',updateTopics);
  topics.addEventListener('keydown',e=>{if(e.key==='Escape'){topics.open=false;topics.querySelector('summary').focus();}});
  document.getElementById('copy-all').addEventListener('click',async()=>{
    const text=draftData().body; copy.value=text;
    try { await navigator.clipboard.writeText(text); if(copy.value===text) copyStatus.textContent='Inquiry copied.'; }
    catch { copy.focus(); copy.select(); copyStatus.textContent='Text selected. Use your device’s Copy command.'; }
  });
  document.getElementById('open-draft').addEventListener('click',()=>{
    if (!form.reportValidity()) return;
    const draft=draftData(); copy.value=draft.body;
    say('Press Send in your email app. If an earlier online attempt was not confirmed, it may already have been submitted.');
    window.location.href=draft.url;
  });
  help.addEventListener('toggle',()=>{copyStatus.textContent='';if(help.open) copy.value=draftData().body;});
  form.addEventListener('input',()=>{
    form.elements.message.setCustomValidity(form.elements.message.value && !form.elements.message.value.trim() ? 'Please enter a message.' : '');
    if (!busy) {note.textContent='';note.classList.remove('is-success');delete note.dataset.receipt;}
    successful=false;
    copyStatus.textContent=''; if(help.open) copy.value=draftData().body;
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (busy || successful || !form.reportValidity()) return;
    if (!online) {
      const draft=draftData(); showFallback();
      say('Press Send in your email app. If the draft is missing or incomplete, copy your inquiry below.');
      window.location.href=draft.url; return;
    }
    if (!token) { say('Please complete the verification above, then send your inquiry.'); return; }
    const payload=data();
    const signature=JSON.stringify(payload);
    if (signature!==lastPayload) {
      lastPayload=signature; requestId=crypto.randomUUID(); requestTime=Date.now();
    }
    // Resend holds idempotency keys for 24h. Do not silently resend stale ambiguous requests.
    if (Date.now()-requestTime>=86_400_000) { showFallback(); say('This inquiry is more than a day old. Please check by email before sending it again.'); return; }
    busy=true; submit.disabled=true; submit.textContent='Sending.';
    form.setAttribute('aria-busy','true');
    const editable=[...form.querySelectorAll('input:not([type="hidden"]), textarea:not([readonly])')];
    for (const field of editable) field.disabled=true;
    try {
      const response=await fetch(new URL('api/contact',location.href),{
        method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',
        body:JSON.stringify({...payload,token,requestId}),signal:AbortSignal.timeout(30_000),
      });
      const result=await response.json();
      if (!response.ok || result.ok!==true || typeof result.receipt!=='string') {
        throw Error(typeof result.message==='string' ? result.message : 'Delivery could not be confirmed. Please retry or use email.');
      }
      successful=true;
      form.reset(); lastPayload='';requestId='';requestTime=0;help.open=false;copy.value='';
      note.dataset.receipt=result.receipt;
      say('Thank you for reaching out! Your inquiry has been submitted. We will be in touch by email.', true);
    } catch (err) {
      for (const field of editable) field.disabled=false;
      showFallback();
      // Keep all fields and reuse the same ID if submitted unchanged.
      const message=err instanceof Error && err.name==='Error' ? err.message : 'Delivery could not be confirmed. Your inquiry is still here. Retrying unchanged will avoid duplicate sending within 24 hours.';
      say(message);
    } finally {
      for (const field of editable) field.disabled=false;
      busy=false;form.removeAttribute('aria-busy');submit.disabled=false;setOnline(true);updateTopics();resetChallenge();
    }
  });
  async function configure() {
    if (!/^https?:$/.test(location.protocol)) {setOnline(false);return;}
    try {
      const response=await fetch(new URL('api/contact-config',location.href),{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(5000)});
      if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) throw Error('unavailable');
      const {siteKey}=await response.json(); if (!siteKey) throw Error('unavailable');
      // Only the first-party API can enable direct sending. Static GitHub Pages remains usable.
      challenge.hidden=false;
      await new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async=true;script.onload=resolve;script.onerror=reject;document.head.appendChild(script);
      });
      widgetId=window.turnstile.render(challenge,{sitekey:siteKey,action:'contact',size:window.innerWidth<500?'compact':'flexible',
        callback:value=>{token=value;},'expired-callback':()=>{token='';},'error-callback':()=>{token='';say('Verification is unavailable. Retry the check or use the email option below.');help.open=true;},
        'timeout-callback':()=>{token='';},'response-field':false});
      setOnline(true);
    } catch { challenge.hidden=true;setOnline(false); }
  }
  // Keep the fallback immediately usable even when the verification script is slow or blocked.
  setOnline(false); configure();
})();
