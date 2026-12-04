// Screens shown before someone can use the portal: sign in, waiting for approval, disabled, errors.
import { html, useState } from '../../vendor/preact-htm.js';
import { api } from '../store.js';
import { GoogleG } from '../ui/icons.js';
import { Avatar } from '../ui/components.js';
import { firebaseConfig } from '../config.js';

function Gate({ children }) {
  return html`<div class="gate"><div class="box">
    <img src="../images/logo.png" alt="CyberSugar Studios" width="92" height="90" />
    ${children}
  </div></div>`;
}

export function SignIn({ s }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (s.mode === 'demo') return html`<${DemoSignIn} />`;
  const signIn = async () => {
    setBusy(true); setErr('');
    try { await api().signIn(); } catch (e) {
      const code = e?.code ?? '';
      setErr(code.includes('popup-blocked') ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'
        : code.includes('popup-closed') || code.includes('cancelled') ? ''
        : code.includes('unauthorized-domain') ? 'This website isn’t on the sign-in allow list yet. An admin needs to add it in Firebase (see SETUP.md).'
        : `Sign-in didn’t work: ${e.message}`);
    } finally { setBusy(false); }
  };
  return html`<${Gate}>
    <h1>Team <em>Portal</em></h1>
    <p>Projects, tasks, and schedules for the CyberSugar Studios team.</p>
    <button class="btn google" onClick=${signIn} disabled=${busy}><${GoogleG} />${busy ? 'Opening Google…' : 'Sign in with Google'}</button>
    ${err && html`<p class="fine" style="color:var(--brand-rose)">${err}</p>`}
    <p class="fine">New here? Sign in with your Google account and an admin will add you to your team.</p>
  </${Gate}>`;
}

function DemoSignIn() {
  const people = api().people();
  const configured = !!firebaseConfig.projectId;
  return html`<${Gate}>
    <h1>Team <em>Portal</em> demo</h1>
    <p>Pick someone to see the portal as they would. Each role has its own dashboard and only sees its team’s tasks.</p>
    <div class="demo-people">
      ${people.map((p) => html`<button key=${p.uid} onClick=${() => api().signIn(p.uid)}>
        <${Avatar} user=${p} size=${36} /><span><b>${p.name}</b><small>${[p.title, p.blurb].filter(Boolean).join(' · ')}</small></span></button>`)}
    </div>
    <p class="fine">${configured
      ? html`Sample data only, saved in this browser. <a href="./">Go to the real portal</a>.`
      : 'Sample data only, saved in this browser. Real sign-in turns on once Firebase is connected (portal-backend/SETUP.md).'}</p>
  </${Gate}>`;
}

export function Pending({ s }) {
  return html`<${Gate}>
    <h1>You’re almost in</h1>
    <p>Thanks, ${s.me?.name?.split(' ')[0] || 'there'}. An admin needs to approve your account and add you to your team. You’ll get in as soon as they do; this page updates on its own.</p>
    <p class="fine">Signed in as ${s.me?.email}. <a href="#" onClick=${(e) => { e.preventDefault(); api().signOut(); }}>Use a different account</a></p>
  </${Gate}>`;
}

export function Disabled({ s }) {
  return html`<${Gate}>
    <h1>Access turned off</h1>
    <p>Your portal access has been turned off. If that’s a mistake, contact a studio admin at <a href="mailto:info@cybersugarstudios.com">info@cybersugarstudios.com</a>.</p>
    <p class="fine">Signed in as ${s.me?.email}. <a href="#" onClick=${(e) => { e.preventDefault(); api().signOut(); }}>Sign out</a></p>
  </${Gate}>`;
}

export function Problem({ s }) {
  // A missing database index comes with a Firebase console link that creates it in one click.
  const msg = s.authError || 'The portal couldn’t load.';
  const indexLink = msg.match(/https:\/\/console\.firebase\.google\.com\/[^\s"')]+/)?.[0];
  return html`<${Gate}>
    <h1>Something went wrong</h1>
    ${indexLink
      ? html`<p>The database needs an index for this. An admin can create it in one click, then reload in a few minutes.</p>
        <p><a class="btn secondary" href=${indexLink} target="_blank" rel="noopener">Create the missing index</a></p>`
      : html`<p>${msg}</p>`}
    <button class="btn primary" onClick=${() => location.reload()}>Try again</button>
    <p class="fine"><a href="#" onClick=${(e) => { e.preventDefault(); api().signOut(); }}>Sign out</a></p>
  </${Gate}>`;
}
