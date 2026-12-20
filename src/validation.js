import { isAddress } from 'ethers';

export function validateTransfer(recipient, amount) {
  if (!isAddress(recipient || '')) return 'Enter a valid Ethereum address.';
  if (typeof amount !== 'string' || !/^\\d+(\\.\\d+)?$/.test(amount) || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return 'Enter a valid amount greater than zero.';
  }
  return '';
}
