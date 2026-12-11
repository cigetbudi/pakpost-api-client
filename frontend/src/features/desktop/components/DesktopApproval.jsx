import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GoogleSignInButton } from '../../auth/components/GoogleSignInButton.jsx';
import { createAuthTabSync } from '../../auth/services/authTabSync.js';
import { safeGoogleAvatar } from '../../auth/services/googleAvatar.js';
import { api } from '../../../services/httpClient.js';

import './desktop-approval-signin.css';

const GOOGLE_CLIENT_ID=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()||'';

// Display the same verified Google photo as ProfileMenu; never load arbitrary URLs.
function ApprovalAvatar({url, initials}) {
  const [failed,setFailed] = useState(false);
  return <div className="pp-desktop-approval-avatar" aria-hidden="true">
    {url && !failed ? <img src={url} alt="" referrerPolicy="no-referrer"
      onError={()=>setFailed(true)}/> : initials}
  </div>;
}

// Rendered in a normal SYSTEM BROWSER at /desktop-connect?request=<public-id>.
// The desktop secret is deliberately not present in the URL or this page.
export function DesktopApproval() {
  const requestId = new URLSearchParams(window.location.search).get('request') || '';
  const isValidRequest = /^[a-zA-Z0-9_-]{43}$/.test(requestId);

  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(5);
  const [closeAttempted, setCloseAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const signingInRef = useRef(false);
  const mountedRef = useRef(false);
  const checkRef = useRef(null);
  const approvingRef = useRef(false);

  const avatarUrl = safeGoogleAvatar(session?.user?.avatarUrl);
  const displayName =
    session?.user?.displayName?.trim() ||
    session?.user?.email?.trim() ||
    'PakPost user';

  const initials = useMemo(() => {
    const source =
      session?.user?.displayName?.trim() ||
      session?.user?.email?.trim() ||
      'P';
    const parts = source.split(/\s+/).filter(Boolean).slice(0, 2);
    return parts.map(part => part[0]?.toUpperCase() || '').join('') || 'P';
  }, [session]);

  async function check() {
    if (!isValidRequest || done || checkRef.current || approvingRef.current) return;
    const controller = new AbortController();
    checkRef.current = controller;
    setChecking(true);
    setError('');
    try {
      const response = await fetch('/api/auth/session', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Session check failed: ${response.status}`);
      const nextSession = await response.json();
      if (!controller.signal.aborted) setSession(nextSession);
    } catch (e) {
      if (!controller.signal.aborted) {
        setSession(null);
        setError(String(e.message || e));
      }
    } finally {
      if (checkRef.current === controller) {
        checkRef.current = null;
        setChecking(false);
      }
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    check();
    return () => {
      mountedRef.current = false;
      checkRef.current?.abort();
      checkRef.current = null;
    };
  }, []);

  async function signIn(credential) {
    if (!isValidRequest || done || session?.authenticated || !credential ||
        checkRef.current || approvingRef.current || signingInRef.current) return;
    signingInRef.current = true;
    setSigningIn(true);
    setError('');
    try {
      // The credential is used only for the existing server-side login. The
      // server rotates/establishes an HttpOnly cookie. Do not persist tokens.
      await api('/api/auth/google', 'POST', { credential });
      const sync = createAuthTabSync();
      try { sync.announceSession(); } catch { /* advisory only */ }
      finally { sync.close(); }
      if (mountedRef.current) await check();
    } catch (e) {
      if (mountedRef.current) setError(String(e.message || e));
    } finally {
      signingInRef.current = false;
      if (mountedRef.current) setSigningIn(false);
    }
  }

  async function approve() {
    if (!isValidRequest || done || !session?.authenticated || !session?.csrfToken || checkRef.current || approvingRef.current || signingInRef.current) return;
    approvingRef.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/desktop-auth/approve', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-PakPost-CSRF': session.csrfToken,
        },
        body: JSON.stringify({ requestId }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.message || `Approval failed: ${response.status}`);
      }
      setDone(true);
      setError('');
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      approvingRef.current = false;
      setBusy(false);
    }
  }

  function closePage() {
    setCloseAttempted(true);
    // System browsers may refuse to close tabs opened by a native app.
    // Leave the approved screen usable if closing is blocked.
    try { window.close(); } catch { /* manual close remains available */ }
  }

  useEffect(() => {
    if (!done || closeAttempted) return;
    const deadline = Date.now() + 5000;
    const ticker = window.setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    }, 250);
    const timeout = window.setTimeout(closePage, 5000);
    return () => {
      window.clearInterval(ticker);
      window.clearTimeout(timeout);
    };
  }, [done, closeAttempted]);

  return (
    <main className="pp-desktop-approval-page">
      <section className="pp-desktop-approval-card">
        <div className="pp-desktop-approval-badge"><img className="pp-auth-brand-mark" src="/branding/pakpost-favicon.svg" alt=""/> PakPost Desktop</div>

        <header className="pp-desktop-approval-header">
          <div>
            <h1>Connect PakPost Desktop</h1>
            <p>
              Only approve this request if it was started from your own desktop app.
              Approval gives that desktop app access to your PakPost workspaces.
            </p>
          </div>
          <div className="pp-desktop-approval-status" role="status" aria-live="polite">
            <span
              className={`pp-desktop-approval-pill ${
                done
                  ? 'is-success'
                  : session?.authenticated
                    ? 'is-ready'
                    : 'is-neutral'
              }`}
            >
              {done
                ? 'Approved'
                : !isValidRequest
                  ? 'Invalid request'
                  : signingIn
                    ? 'Signing in…'
                    : checking
                      ? 'Checking sign-in…'
                      : busy
                      ? 'Approving…'
                      : session?.authenticated
                        ? 'Ready to approve'
                        : 'Sign-in required'}
            </span>
          </div>
        </header>

        <div className="pp-desktop-approval-panel">
          {!isValidRequest ? (
            <div className="pp-desktop-approval-state">
              <div className="pp-desktop-approval-icon">!</div>
              <div>
                <h2>Invalid request link</h2>
                <p>
                  This approval link is missing or malformed. Start the sign-in flow again
                  from PakPost Desktop, then reopen the new browser page.
                </p>
              </div>
              <div className="pp-desktop-approval-actions">
                <a className="pp-desktop-button is-primary" href="/" target="_blank" rel="noopener noreferrer">
                  Open PakPost
                </a>
              </div>
            </div>
          ) : done ? (
            <div className="pp-desktop-approval-state is-success">
              <div className="pp-desktop-approval-icon">✓</div>
              <div>
                <h2>Desktop access approved</h2>
                <p>
                  Approval was successful. Return to the PakPost Desktop app to finish
                  the connection and start using your remote workspace.
                </p>
                <p className="pp-desktop-approval-countdown">
                  {closeAttempted
                    ? 'You can safely close this tab manually.'
                    : <>This tab will close in <strong>{secondsLeft}</strong> {secondsLeft === 1 ? 'second' : 'seconds'}.</>}
                </p>
              </div>
              <div className="pp-desktop-approval-actions">
                <button className="pp-desktop-button is-primary" type="button" onClick={closePage}>
                  Return to desktop
                </button>
                <a className="pp-desktop-button" href="/" target="_blank" rel="noopener noreferrer">
                  Open PakPost home
                </a>
              </div>
            </div>
          ) : session?.authenticated ? (
            <>
              <div className="pp-desktop-approval-account">
                <ApprovalAvatar key={avatarUrl} url={avatarUrl} initials={initials}/>
                <div className="pp-desktop-approval-account-text">
                  <strong>{displayName}</strong>
                  <span>
                    Signed in and ready to approve this desktop connection.
                  </span>
                </div>
              </div>

              <div className="pp-desktop-approval-checklist">
                <div>
                  <strong>Before you approve</strong>
                  <ul>
                    <li>Make sure you started this request yourself from PakPost Desktop.</li>
                    <li>Only continue if you trust the computer running the desktop app.</li>
                    <li>This page never receives the desktop secret directly.</li>
                  </ul>
                </div>
              </div>

              <div className="pp-desktop-approval-actions">
                <button
                  className="pp-desktop-button is-primary"
                  type="button"
                  disabled={busy || checking || signingIn || !session?.csrfToken}
                  onClick={approve}
                >
                  {busy ? 'Approving…' : 'Approve desktop access'}
                </button>
                <button className="pp-desktop-button" type="button" disabled={checking || busy || signingIn} onClick={check}>
                  {checking ? 'Refreshing…' : 'Refresh session'}
                </button>
                <a className="pp-desktop-button" href="/" target="_blank" rel="noopener noreferrer">
                  Open PakPost
                </a>
              </div>
            </>
          ) : (
            <>
              <div className="pp-desktop-approval-state">
                <div className="pp-desktop-approval-icon">1</div>
                <div>
                  <h2>Sign in to connect</h2>
                  <p>Continue with your Google account here. After sign-in, review the account and explicitly approve desktop access.</p>
                </div>
              </div>
              <div className="pp-desktop-approval-checklist pp-desktop-approval-signin">
                {GOOGLE_CLIENT_ID ? <>
                  <GoogleSignInButton clientId={GOOGLE_CLIENT_ID} disabled={checking || signingIn}
                    onCredential={signIn} onError={setError}/>
                  {(checking || signingIn) && <p role="status" aria-live="polite">{signingIn?'Signing in…':'Checking sign-in…'}</p>}
                  <p>New accounts are created after Google verification. PakPost never receives your Google password.</p>
                </> : <p role="alert">Google sign-in is not configured on this PakPost instance. Contact the administrator.</p>}
              </div>
              <div className="pp-desktop-approval-actions">
                <button className="pp-desktop-button" type="button" disabled={checking || signingIn} onClick={check}>
                  {checking ? 'Checking…' : 'Refresh session'}
                </button>
              </div>
            </>
          )}

          {error ? (
            <div className="pp-desktop-approval-error" role="alert">
              {error}
            </div>
          ) : null}

          <footer className="pp-desktop-approval-footer">
            <span>
              Tip: after approval, you can close this tab and continue in PakPost Desktop.
            </span>
          </footer>
        </div>
      </section>
    </main>
  );
}
