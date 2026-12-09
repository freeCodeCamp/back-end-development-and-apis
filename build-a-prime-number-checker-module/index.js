function isPrime(n){
    if (n === 2 || n === 3) return true
    if( n > 1 & n % 2 !== 0 & n % 3 !==0) return true
    return false
}



module.exports ={
    isPrime
} 