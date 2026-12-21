import { FetchRequest, JsonRpcProvider } from 'ethers';

export const SEPOLIA_CHAIN_ID = 11155111n;
export const SEPOLIA_RPC_URLS = [
  'https://ethereum-sepolia-rpc.publicnode.com',
  'https://sepolia.drpc.org',
  'https://rpc.sepolia.org'
];

export function assertSepoliaChainId(value) {
  let chainId;
  try {
    chainId = typeof value === 'bigint' ? value : BigInt(value);
  } catch {
    throw new Error('The RPC endpoint returned an invalid network identifier.');
  }
  if (chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error('Wrong blockchain network. ORBIT only permits Ethereum Sepolia testnet transactions.');
  }
  return true;
}

let providerPromise;

export async function getSepoliaProvider() {
  if (providerPromise) return providerPromise;
  providerPromise = (async () => {
    const failures = [];
    for (const url of SEPOLIA_RPC_URLS) {
      const request = new FetchRequest(url);
      request.timeout = 10000;
      const provider = new JsonRpcProvider(
        request,
        { name: 'sepolia', chainId: Number(SEPOLIA_CHAIN_ID) },
        { staticNetwork: true, batchMaxCount: 1 }
      );
      try {
        const chainId = await provider.send('eth_chainId', []);
        assertSepoliaChainId(chainId);
        await provider.getBlockNumber();
        return provider;
      } catch (error) {
        failures.push(error?.message || String(error));
        provider.destroy();
      }
    }
    throw new Error('Unable to reach Ethereum Sepolia through the available RPC services. Check your internet connection and try again.');
  })();
  try {
    return await providerPromise;
  } catch (error) {
    providerPromise = null;
    throw error;
  }
}
