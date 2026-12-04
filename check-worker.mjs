// Non-dispatching authorization smoke test. Never supplies a worker credential.
const origin = new URL(process.argv[2] || 'https://invalid.example');
if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash || origin.hostname === 'invalid.example') throw new Error('Pass your staging HTTPS origin only');
const res = await fetch(new URL('/api/rv-mail/worker',origin),{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000)});
console.log('Unauthenticated worker status:',res.status);
if(res.status!==401){console.error('Expected 401; verify configuration and route.');process.exitCode=1;}
