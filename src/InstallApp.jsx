import React, {useEffect, useState} from 'react';

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

export default function InstallApp() {
  const [installEvent, setInstallEvent] = useState(null);
  const [installed, setInstalled] = useState(isStandalone);
  const [showHelp, setShowHelp] = useState(false);
  const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
  const isNative = window.Capacitor?.isNativePlatform?.() === true;

  useEffect(() => {
    const onBeforeInstall = (event) => {
      event.preventDefault();
      setInstallEvent(event);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
      setShowHelp(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed || isNative) return null;

  const install = async () => {
    if (!installEvent) {
      setShowHelp((value) => !value);
      return;
    }
    try {
      await installEvent.prompt();
      await installEvent.userChoice;
    } finally {
      setInstallEvent(null);
    }
  };

  return (
    <div className="install-wrap">
      <button className="install-app-button" type="button" onClick={install}>
        <span aria-hidden="true">↓</span> Install ORBIT
      </button>
      {showHelp && (
        <p className="install-help" role="status">
          {isIOS
            ? 'In Safari, tap Share, then choose “Add to Home Screen”.'
            : 'In Chrome on Android, open the browser menu (⋮) and choose “Install app” or “Add to Home screen”. If the option is missing, reload this page after it finishes loading.'}
        </p>
      )}
    </div>
  );
}
