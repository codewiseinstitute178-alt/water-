import { useEffect, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';

export function OfflineBanner() {
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (!offline) return null;
  return (
    <div className="offline-banner">
      <WifiOff size={15} /> You are offline. The app still opens, but data needs the local server on this computer or on the same Wi-Fi.
    </div>
  );
}

export function InstallButton({ className = 'btn btn-soft btn-sm' }) {
  const [promptEvent, setPromptEvent] = useState(null);
  const [installed, setInstalled] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const isStandalone = typeof window !== 'undefined'
    && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone);
  const isIOS = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setPromptEvent(e); };
    const onInstalled = () => { setInstalled(true); setPromptEvent(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || isStandalone) return null;

  const install = async () => {
    if (promptEvent) {
      promptEvent.prompt();
      try { await promptEvent.userChoice; } catch { /* ignore */ }
      setPromptEvent(null);
    } else {
      setShowHelp(true);
    }
  };

  return (
    <>
      <button className={className} onClick={install} title="Install this app on your device">
        <Download size={15} /> Install app
      </button>
      {showHelp && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowHelp(false); }}>
          <div className="modal" role="dialog" aria-modal="true">
            <div className="modal-head">
              <div>
                <h3>Install the app</h3>
                <p className="modal-sub">Works offline once installed</p>
              </div>
              <button className="icon-btn" onClick={() => setShowHelp(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="modal-body">
              <ul className="info-list info-steps">
                <li><strong>Computer (Chrome or Edge):</strong> click the install icon in the address bar. Or open the menu and choose Install page as app.</li>
                <li><strong>Android phone:</strong> open the HTTPS link in Chrome, tap menu and choose Add to Home screen, then Install.</li>
                <li><strong>iPhone:</strong> open the link in Safari, tap Share and choose Add to Home Screen.</li>
              </ul>
              <p className="confirm-text">
                {isIOS ? 'On iPhone, use Safari Share to add the app.' : 'A phone needs an HTTPS link to install. On local Wi-Fi, use Add to Home screen.'}
              </p>
            </div>
            <div className="modal-foot">
              <button className="btn btn-primary" onClick={() => setShowHelp(false)}>OK</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
