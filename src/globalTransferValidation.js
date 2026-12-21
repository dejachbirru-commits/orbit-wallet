export function validateGlobalTransferAmount(amount) {
  if (typeof amount !== 'string' || !/^\d+(\.\d{1,2})?$/.test(amount) ||
      !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return 'Enter a positive amount with no more than two decimal places.';
  }
  return '';
}
