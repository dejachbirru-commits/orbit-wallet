import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.jsx';
import InstallApp from './InstallApp.jsx';
import AccountGate from './AccountGate.jsx';
import './style.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch((error) => console.error('ORBIT offline setup failed:', error));
  });
}

createRoot(document.getElementById('root')).render(<><InstallApp/><AccountGate><App/></AccountGate></>);
