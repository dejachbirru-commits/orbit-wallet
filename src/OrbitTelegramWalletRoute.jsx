import React from 'react';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import OrbitTelegramWallet from './OrbitTelegramWallet.jsx';

export default function OrbitTelegramWalletRoute() {
  return (
    <TonConnectUIProvider
      manifestUrl="https://dejachbirru-commits.github.io/orbit-wallet/tonconnect-manifest.json"
      analytics={{ mode: 'off' }}
    >
      <OrbitTelegramWallet />
    </TonConnectUIProvider>
  );
}
