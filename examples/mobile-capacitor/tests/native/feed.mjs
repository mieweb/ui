// Exercise the real URLSession transport with an ephemeral publisher and key.
import { execFileSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

// Only write into a fresh subdirectory of the test's temporary root.
mkdirSync(process.argv[2]);
process.chdir(process.argv[2]);
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const key = publicKey.export({ format: 'jwk' }).x;
const archives = new Map();
const catalog = [];
for (const dir of ['playground-assets', 'kerebron-wasm']) {
  mkdirSync('dist/' + dir, { recursive: true });
  writeFileSync('dist/' + dir + '/asset', 'data');
}
for (const file of ['storybook.html', 'iframe.html', 'index.json']) {
  writeFileSync('dist/' + file, 'data');
}

for (let pr = 0; pr < 8; pr++) {
  writeFileSync('dist/index.html', String(pr));
  if (pr === 7) symlinkSync('index.html', 'dist/link');
  const path = pr === 6 ? 'index.html' : '.';
  execFileSync('zip', ['-qXDry', '../' + pr + '.zip', path], { cwd: 'dist' });
  const data = readFileSync(pr + '.zip');
  const sha256 = createHash('sha256').update(data).digest('hex');
  const payload = Buffer.from(
    JSON.stringify({
      pr,
      sha: 'a'.repeat(40),
      title: 'Preview',
      author: 'test',
      runtime: pr === 4 ? 'different' : 'current',
      builtAt: '2027-01-01T00:00:00Z',
      sha256,
      bytes: data.length,
    })
  );
  catalog.push({
    payload: payload.toString('base64'),
    signature: sign(null, payload, privateKey).toString('base64'),
  });
  if (pr === 5) data[0] ^= 1;
  archives.set('/' + sha256 + '.zip', data);
}

const server = createServer(({ url }, response) => {
  if (url === '/catalog.json') response.end(JSON.stringify(catalog));
  else if (url === '/invalid/catalog.json') {
    response.end(
      JSON.stringify([{ ...catalog[0], signature: catalog[1].signature }])
    );
  } else if (url === '/redirect/catalog.json') {
    response.writeHead(302, { location: '/catalog.json' }).end();
  } else if (url === '/oversize/catalog.json') {
    response.write('[]');
    response.end(' '.repeat(1024 * 1024));
  } else if (archives.has(url)) response.end(archives.get(url));
  else response.writeHead(404).end();
});

server.listen(0, '127.0.0.1', () => {
  console.log(
    server.address().port,
    Buffer.from(key, 'base64url').toString('base64')
  );
});
