function isPrime(num) {
  if (!Number.isInteger(num) || num < 2) return false;
  if (num < 4) return true;
  if (num % 2 === 0) return false;
  for (let i = 3; i * i <= num; i += 2) {
    if (num % i === 0) return false;
  }
  return true;
}

module.exports.isPrime = isPrime;
