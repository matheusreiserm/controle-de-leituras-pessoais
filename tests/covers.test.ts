import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCoverUrl, fetchCoverBlob } from '../src/utils/covers';

test('GitHub covers resolve under the published project path', () => {
  assert.equal(resolveCoverUrl('/covers/0551.webp', '/controle-de-leituras-pessoais/'), '/controle-de-leituras-pessoais/covers/0551.webp');
  assert.equal(resolveCoverUrl('covers/0001.webp', '/'), '/covers/0001.webp');
  assert.equal(resolveCoverUrl('data:image/webp;base64,AA==', '/project/'), 'data:image/webp;base64,AA==');
  assert.equal(resolveCoverUrl('https://example.com/cover.jpg', '/project/'), 'https://example.com/cover.jpg');
  assert.equal(resolveCoverUrl('javascript:alert(1)', '/'), '');
});

test('URL import downloads image bytes without cross-site credentials', async (t) => {
  let options: RequestInit | undefined;
  t.mock.method(globalThis, 'fetch', async (_input, init) => { options = init; return new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'image/png' } }); });
  const image = await fetchCoverBlob('https://example.com/cover.png');
  assert.equal(image.type, 'image/png');
  assert.equal(image.size, 2);
  assert.equal(options?.credentials, 'omit');
});

test('a blocked URL asks for a file instead of preserving a fragile link', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(fetchCoverBlob('https://example.com/cover.jpg'), /arquivo/i);
});

test('HTML and oversized downloads are rejected as covers', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>login</html>', { headers: { 'Content-Type': 'text/html' } }));
  await assert.rejects(fetchCoverBlob('https://example.com/page'), /imagem/i);
  t.mock.method(globalThis, 'fetch', async () => new Response('', { headers: { 'Content-Type': 'image/png', 'Content-Length': '99999999' } }));
  await assert.rejects(fetchCoverBlob('https://example.com/huge.png'), /10 MB/);
});

test('catalog books with a degraded embedded copy go back to the full-size file', async () => {
  const { restoreCatalogCovers, catalogCoverPath } = await import('../src/utils/covers');
  assert.equal(catalogCoverPath(7), '/covers/0007.webp');
  const { books, restored } = restoreCatalogCovers([
    { id: 7, coverUrl: 'data:image/webp;base64,AA==' },
    { id: 8, coverUrl: '/covers/0008.webp' },
    { id: 600, coverUrl: 'data:image/webp;base64,AA==' },
    { id: 9, coverUrl: 'https://firebasestorage.googleapis.com/x.webp' },
  ]);
  assert.equal(restored, 1);
  assert.deepEqual(books.map((b) => b.coverUrl), ['/covers/0007.webp', '/covers/0008.webp', 'data:image/webp;base64,AA==', 'https://firebasestorage.googleapis.com/x.webp']);
});

test('cover slot helpers attach seamlessly into slot 2, swap, and promote on removal', async () => {
  const { attachCoverSlot, removeCoverSlot, swapCoverSlots } = await import('../src/utils/covers');
  const empty = { coverUrl: '', coverFallback: undefined, secondCoverUrl: '', secondCoverFallback: undefined };

  const one = attachCoverSlot(empty, { coverUrl: 'https://lh3.googleusercontent.com/d/one=w1000', coverFallback: 'data:image/webp;base64,MQ==' });
  assert.deepEqual(one, {
    coverUrl: 'https://lh3.googleusercontent.com/d/one=w1000',
    coverFallback: 'data:image/webp;base64,MQ==',
    secondCoverUrl: '',
    secondCoverFallback: undefined,
  });

  const two = attachCoverSlot(one, { coverUrl: 'https://lh3.googleusercontent.com/d/two=w1000', coverFallback: 'data:image/webp;base64,Mg==' });
  assert.deepEqual(two, {
    coverUrl: 'https://lh3.googleusercontent.com/d/one=w1000',
    coverFallback: 'data:image/webp;base64,MQ==',
    secondCoverUrl: 'https://lh3.googleusercontent.com/d/two=w1000',
    secondCoverFallback: 'data:image/webp;base64,Mg==',
  });

  const swapped = swapCoverSlots(two);
  assert.deepEqual(swapped, {
    coverUrl: 'https://lh3.googleusercontent.com/d/two=w1000',
    coverFallback: 'data:image/webp;base64,Mg==',
    secondCoverUrl: 'https://lh3.googleusercontent.com/d/one=w1000',
    secondCoverFallback: 'data:image/webp;base64,MQ==',
  });

  const promoted = removeCoverSlot(two, 1);
  assert.deepEqual(promoted, {
    coverUrl: 'https://lh3.googleusercontent.com/d/two=w1000',
    coverFallback: 'data:image/webp;base64,Mg==',
    secondCoverUrl: '',
    secondCoverFallback: undefined,
  });

  const droppedSecond = removeCoverSlot(two, 2);
  assert.deepEqual(droppedSecond, one);
});

test('getPreferredCover respects activeCover only when both covers are present', async () => {
  const { getPreferredCover } = await import('../src/utils/covers');
  assert.equal(getPreferredCover({ coverUrl: 'a', activeCover: 2 }), 1);
  assert.equal(getPreferredCover({ coverUrl: 'a', secondCoverUrl: 'b' }), 1);
  assert.equal(getPreferredCover({ coverUrl: 'a', secondCoverUrl: 'b', activeCover: 1 }), 1);
  assert.equal(getPreferredCover({ coverUrl: 'a', secondCoverUrl: 'b', activeCover: 2 }), 2);
  assert.equal(getPreferredCover({ coverUrl: '', secondCoverUrl: 'b', activeCover: 1 }), 2);
  assert.equal(getPreferredCover({}), 1);
});

test('replaceCoverSlot updates only the requested cover slot', async () => {
  const { replaceCoverSlot } = await import('../src/utils/covers');
  const initial = {
    coverUrl: 'data:image/webp;base64,MQ==',
    coverFallback: undefined,
    secondCoverUrl: 'data:image/webp;base64,Mg==',
    secondCoverFallback: undefined,
  };

  assert.deepEqual(
    replaceCoverSlot(initial, 1, {
      coverUrl: 'https://lh3.googleusercontent.com/d/one=w1000',
      coverFallback: 'data:image/webp;base64,MQ==',
    }),
    {
      coverUrl: 'https://lh3.googleusercontent.com/d/one=w1000',
      coverFallback: 'data:image/webp;base64,MQ==',
      secondCoverUrl: 'data:image/webp;base64,Mg==',
      secondCoverFallback: undefined,
    },
  );

  assert.deepEqual(
    replaceCoverSlot(initial, 2, {
      coverUrl: 'https://lh3.googleusercontent.com/d/two=w1000',
      coverFallback: 'data:image/webp;base64,Mg==',
    }),
    {
      coverUrl: 'data:image/webp;base64,MQ==',
      coverFallback: undefined,
      secondCoverUrl: 'https://lh3.googleusercontent.com/d/two=w1000',
      secondCoverFallback: 'data:image/webp;base64,Mg==',
    },
  );
});

test('formatDriveCoverError returns friendly Portuguese messages without raw Firebase popup codes', async () => {
  const { formatDriveCoverError } = await import('../src/utils/covers');

  const blockedByCode = Object.assign(new Error('Firebase: Error (auth/popup-blocked).'), {
    code: 'auth/popup-blocked',
  });
  assert.equal(
    formatDriveCoverError(blockedByCode),
    'A capa foi salva em tamanho reduzido porque o navegador bloqueou a janela de autorização do Google Drive.',
  );
  assert.equal(
    formatDriveCoverError(new Error('Firebase: Error (auth/popup-blocked).')),
    'A capa foi salva em tamanho reduzido porque o navegador bloqueou a janela de autorização do Google Drive.',
  );

  const closedByCode = Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' });
  assert.equal(
    formatDriveCoverError(closedByCode),
    'A capa foi salva em tamanho reduzido porque a autorização do Google Drive foi cancelada.',
  );
  assert.equal(
    formatDriveCoverError(new Error('Firebase: Error (auth/cancelled-popup-request).')),
    'A capa foi salva em tamanho reduzido porque a autorização do Google Drive foi cancelada.',
  );

  assert.equal(
    formatDriveCoverError(new Error('Sem conexão.')),
    'A capa foi salva em tamanho reduzido; o envio para o Drive falhou. Sem conexão.',
  );
  assert.equal(
    formatDriveCoverError('unexpected'),
    'A capa foi salva em tamanho reduzido; o envio para o Drive falhou.',
  );
});

