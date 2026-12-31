import React from 'react';
import { TonConnectUIProvider } from '@tonconnect/ui-react';
import OrbitSelfConnectors from './OrbitSelfConnectors.jsx';

export default function OrbitSelfConnectorsRoute() {
  return <TonConnectUIProvider manifestUrl="https://dejachbirru-commits.github.io/orbit-wallet/tonconnect-manifest.json" analytics={{ mode: 'off' }}>
    <OrbitSelfConnectors />
  </TonConnectUIProvider>;
}
