import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeBooksWithCanonical } from '../src/data/canonicalBooks';
import { INITIAL_BOOKS } from '../src/data/initialBooks';
import { createBackupPayload, validateBackupPayload } from '../src/utils/backupValidation';

test('restoring a personal backup preserves edits, covers and deletions', () => {
  const book = { ...INITIAL_BOOKS[0], title: 'Minha edição', coverUrl: 'data:image/webp;base64,Y292ZXI=' };
  assert.deepEqual(mergeBooksWithCanonical([book]), [book]);
});

test('backup round trip preserves embedded cover and bibliographic notes', () => {
  const book = { ...INITIAL_BOOKS[0], coverUrl: 'data:image/webp;base64,Y292ZXI=', fichamento: { reference: 'Minha referência', items: [] } };
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(createBackupPayload([book]))));
  assert.equal(restored.isValid, true);
  assert.equal(restored.books?.[0].coverUrl, book.coverUrl);
  assert.deepEqual(restored.books?.[0].fichamento, book.fichamento);
});

test('duplicate IDs cannot silently overwrite another book on restore', () => {
  assert.equal(validateBackupPayload([INITIAL_BOOKS[0], INITIAL_BOOKS[0]]).isValid, false);
});

test('restoring keeps an unknown publication year instead of replacing it with the reading year', () => {
  const unknown = INITIAL_BOOKS.find((book) => book.year === 0)!;
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(createBackupPayload([unknown]))));
  assert.equal(restored.isValid, true);
  assert.equal(restored.books?.[0].year, 0);
});

test('restoring keeps the table of contents and the text chosen for each quote', () => {
  const fichamento = { items: [{ id: 'q', page: '20', text: 'x', sectionId: 's2' }], sections: [{ id: 's2', title: 'Modesta proposta', startPage: 17, author: 'Swift' }] };
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(createBackupPayload([{ ...INITIAL_BOOKS[0], fichamento }]))));
  assert.deepEqual(restored.books?.[0].fichamento?.sections, fichamento.sections);
  assert.equal(restored.books?.[0].fichamento?.items[0].sectionId, 's2');
});

test('a backup round trip keeps every field of every book, nothing added or dropped', () => {
  const extra = {
    ...INITIAL_BOOKS[1],
    coverUrl: 'https://lh3.googleusercontent.com/d/abc=w1000',
    coverFallback: 'data:image/webp;base64,Y292ZXI=',
    secondCoverUrl: 'https://lh3.googleusercontent.com/d/second=w1000',
    secondCoverFallback: 'data:image/webp;base64,c2Vjb25k',
    activeCover: 2 as const,
    genre: 'Romance',
    notes: 'Lido em voz alta.',
    fichamento: {
      reference: 'REF',
      items: [{ id: 'q1', page: '12', text: 'Trecho.' }, { id: 'q2', page: 'p. xiv', text: 'Prefácio.', sectionId: 's1' }],
      sections: [{ id: 's1', title: 'Prefácio', startPage: 0, author: 'Tradutora' }],
    },
  };
  const original = [...INITIAL_BOOKS.slice(2), extra];
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(createBackupPayload(original))));
  assert.equal(restored.isValid, true, restored.error);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.books)), JSON.parse(JSON.stringify(original)));
});

test('validateBackupPayload round-trips standalone status: fichamento books cleanly', () => {
  const standalone = {
    ...INITIAL_BOOKS[0],
    id: 999,
    pages: 0,
    rating: 0,
    yearBookId: undefined,
    status: 'fichamento' as const,
    fichamento: {
      reference: 'BENJAMIN, Walter. 1994.',
      items: [{ id: 'f1', page: 'p. 114', text: 'A experiência que passa de boca em boca.' }],
    },
  };
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(createBackupPayload([standalone]))));
  assert.equal(restored.isValid, true, restored.error);
  assert.equal(restored.books?.[0].status, 'fichamento');
  assert.equal(restored.books?.[0].yearBookId, undefined);
  assert.equal(restored.books?.[0].pages, 0);
  assert.equal(restored.books?.[0].rating, 0);
  assert.deepEqual(restored.books?.[0].fichamento, standalone.fichamento);
});

test('validateBackupPayload ignores null and non-object entries in fichamento.items and sanitizes monthId and yearBookId', () => {
  const raw = [
    {
      ...INITIAL_BOOKS[0],
      id: 101,
      monthId: -4,
      yearBookId: -1,
      fichamento: {
        reference: 'REF',
        items: [null, undefined, 'invalido', [], { id: 'ok', page: '10', text: 'Citação válida.' }, { id: '', page: '12', text: 'Sem id.' }],
      },
    },
    {
      ...INITIAL_BOOKS[1],
      id: 102,
      monthId: Number.NaN,
      yearBookId: Number.NaN,
    },
    {
      ...INITIAL_BOOKS[2],
      id: 103,
      monthId: 'abc',
      yearBookId: 0,
    },
  ];
  const restored = validateBackupPayload(raw);
  assert.equal(restored.isValid, true, restored.error);
  assert.equal(restored.books?.[0].monthId, 1);
  assert.equal(restored.books?.[0].yearBookId, undefined);
  assert.equal(restored.books?.[0].fichamento?.items.length, 2);
  assert.equal(restored.books?.[0].fichamento?.items[0].id, 'ok');
  assert.ok(restored.books?.[0].fichamento?.items[1].id.length);
  assert.equal(restored.books?.[1].monthId, 1);
  assert.equal(restored.books?.[1].yearBookId, undefined);
  assert.equal(restored.books?.[2].monthId, 1);
  assert.equal(restored.books?.[2].yearBookId, undefined);
});

test('validateBackupPayload preserves trimmed translator and omits blank translator', () => {
  const raw = [
    { ...INITIAL_BOOKS[0], id: 201, translator: '  Paulo Bezerra  ' },
    { ...INITIAL_BOOKS[1], id: 202, translator: '   ' },
  ];
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(raw)));
  assert.equal(restored.isValid, true, restored.error);
  assert.equal(restored.books?.[0].translator, 'Paulo Bezerra');
  assert.equal(restored.books?.[1].translator, undefined);
});

test('validateBackupPayload preserves second cover and trimmed notes and drops blanks or orphaned fallback', () => {
  const raw = [
    {
      ...INITIAL_BOOKS[0],
      id: 301,
      secondCoverUrl: '  https://lh3.googleusercontent.com/d/second=w1000  ',
      secondCoverFallback: 'data:image/webp;base64,c2Vjb25k',
      activeCover: 2,
      notes: '  Edição rara com ilustrações.  ',
    },
    {
      ...INITIAL_BOOKS[1],
      id: 302,
      secondCoverUrl: '   ',
      secondCoverFallback: 'data:image/webp;base64,b3JwaGFu',
      activeCover: 2,
      notes: '   ',
    },
    {
      ...INITIAL_BOOKS[2],
      id: 303,
      secondCoverUrl: 'https://lh3.googleusercontent.com/d/third=w1000',
      secondCoverFallback: 'https://example.com/not-data-url.png',
      activeCover: 1,
    },
  ];
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(raw)));
  assert.equal(restored.isValid, true, restored.error);
  assert.equal(restored.books?.[0].secondCoverUrl, 'https://lh3.googleusercontent.com/d/second=w1000');
  assert.equal(restored.books?.[0].secondCoverFallback, 'data:image/webp;base64,c2Vjb25k');
  assert.equal(restored.books?.[0].activeCover, 2);
  assert.equal(restored.books?.[0].notes, 'Edição rara com ilustrações.');
  assert.equal(restored.books?.[1].secondCoverUrl, undefined);
  assert.equal(restored.books?.[1].secondCoverFallback, undefined);
  assert.equal(restored.books?.[1].activeCover, undefined);
  assert.equal(restored.books?.[1].notes, undefined);
  assert.equal(restored.books?.[2].secondCoverUrl, 'https://lh3.googleusercontent.com/d/third=w1000');
  assert.equal(restored.books?.[2].secondCoverFallback, undefined);
  assert.equal(restored.books?.[2].activeCover, undefined);
});

test('validateBackupPayload preserves trimmed per-quote translation and omits blank translation', () => {
  const raw = [
    {
      ...INITIAL_BOOKS[0],
      id: 401,
      fichamento: {
        reference: 'RÉTIF DE LA BRETONNE. 1788.',
        items: [
          { id: 't1', page: '7', text: 'Rétif de la Bretonne.', translation: '  Rétif permanece.  ' },
          { id: 't2', page: '8', text: 'Ces Nuits.', translation: '   ' },
        ],
      },
    },
  ];
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(raw)));
  assert.equal(restored.isValid, true, restored.error);
  const items = restored.books?.[0].fichamento?.items;
  assert.equal(items?.[0].translation, 'Rétif permanece.');
  assert.equal(items?.[1].translation, undefined);
  assert.equal('translation' in (items?.[1] ?? {}), false);
});

test('validateBackupPayload preserves Roman numeral section startPage and normalizes prefixes/invalids', () => {
  const raw = [
    {
      ...INITIAL_BOOKS[0],
      id: 402,
      fichamento: {
        reference: 'REF',
        items: [],
        sections: [
          { id: 's1', title: 'Prefácio', startPage: 'vii' },
          { id: 's2', title: 'Introdução', startPage: '  XIV  ' },
          { id: 's3', title: 'Nota', startPage: 'p. ix' },
          { id: 's4', title: 'Capítulo 1', startPage: 17 },
          { id: 's5', title: 'Inválido', startPage: 'abc' },
        ],
      },
    },
  ];
  const restored = validateBackupPayload(JSON.parse(JSON.stringify(raw)));
  assert.equal(restored.isValid, true, restored.error);
  assert.deepEqual(
    restored.books?.[0].fichamento?.sections?.map((s) => [s.id, s.startPage]),
    [
      ['s1', 'vii'],
      ['s2', 'XIV'],
      ['s3', 'ix'],
      ['s4', 17],
      ['s5', 0],
    ],
  );
});



