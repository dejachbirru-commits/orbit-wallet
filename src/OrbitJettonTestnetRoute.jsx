import React from 'react';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import OrbitJettonTestnet from './OrbitJettonTestnet.jsx';

export default function OrbitJettonTestnetRoute() {
  return (
    <TonConnectUIProvider
      manifestUrl="https://dejachbirru-commits.github.io/orbit-wallet/tonconnect-manifest.json"
      analytics={{ mode: 'off' }}
    >
      <OrbitJettonTestnet />
    </TonConnectUIProvider>
  );
}
