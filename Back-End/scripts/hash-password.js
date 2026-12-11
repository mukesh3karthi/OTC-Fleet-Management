// Read password from stdin (not command-line arguments).
const crypto=require('crypto');
let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',x=>input+=x);process.stdin.on('end',()=>{const password=input.replace(/\r?\n$/,'');if(password.length<14)throw Error('Use at least 14 characters');const salt=crypto.randomBytes(16).toString('hex');console.log(salt+':'+crypto.scryptSync(password,salt,64).toString('hex'));});
