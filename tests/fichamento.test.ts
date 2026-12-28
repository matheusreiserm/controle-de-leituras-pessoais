import test from 'node:test';
import assert from 'node:assert/strict';
import type { Book } from '../src/types';
import {
  firstPage,
  formatFichamentoText,
  groupFichamentosByAuthor,
  hasFichamentoContent,
  itemStatus,
  itemsToPublish,
  loadPublishedItems,
  pageLabel,
  summarize,
} from '../src/utils/fichamento';

const saved = [
  { id: 'a', page: '11', text: 'Yo sabía que estábamos en guerra.' },
  { id: 'b', page: '12-13', text: 'Durante mucho tiempo creí.' },
  { id: 'c', page: '15-16', text: 'Si bien seguíamos muy conectados.' },
];
const published = new Map(saved.map((item) => [item.id, item]));

test('each quote is published, edited, new or removed relative to what is saved', () => {
  const removed = new Set(['c']);
  const items = [
    saved[0],
    { ...saved[1], text: 'Durante mucho tiempo creí que me habían golpeado.' },
    saved[2],
    { id: 'n', page: '20', text: 'Nueva cita.' },
    { id: 'empty', page: '', text: '  ' },
  ];
  assert.deepEqual(items.map((item) => itemStatus(item, published, removed)), ['published', 'edited', 'removed', 'new', 'new']);
  assert.deepEqual(summarize(items, published, removed), { published: 1, edited: 1, new: 1, removed: 1, pending: 3 });
  assert.equal(summarize(items, published, removed, true).pending, 4);
});

test('an untouched fichamento has nothing to publish', () => {
  assert.equal(summarize(saved, published, new Set()).pending, 0);
  assert.equal(summarize([...saved, { id: 'blank', page: '', text: '' }], published, new Set()).pending, 0);
});

test('publishing keeps the order and drops removed and empty quotes', () => {
  const items = [saved[0], { id: 'blank', page: ' ', text: '' }, saved[1], { id: 'n', page: ' 20 ', text: 'Nova.\n' }];
  assert.deepEqual(itemsToPublish(items, new Set(['b'])), [saved[0], { id: 'n', page: '20', text: 'Nova.' }]);
});

test('saved quotes load with unique ids and without empty entries', () => {
  const loaded = loadPublishedItems([saved[0], { id: 'a', page: '2', text: 'repetido' }, { id: 'z', page: '', text: '' }]);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].id, 'a');
  assert.notEqual(loaded[1].id, 'a');
  assert.deepEqual(loadPublishedItems(undefined), []);
});

test('bare page numbers read as pages; other locations stay as typed and firstPage prefers explicit page markers', () => {
  assert.equal(pageLabel('11'), 'p. 11');
  assert.equal(pageLabel('12-13'), 'p. 12-13');
  assert.equal(pageLabel('p. 45'), 'p. 45');
  assert.equal(pageLabel('2024, p. 15'), '2024, p. 15');
  assert.equal(pageLabel('Kindle 120'), 'Kindle 120');
  assert.equal(firstPage('vol. 2, p. 45'), 45);
  assert.equal(firstPage('2024, p. 15'), 15);
  assert.equal(firstPage('12-13'), 12);
});

test('copied text lists the quotes under the reference', () => {
  const text = formatFichamentoText({ title: 'Pequeños Combatientes', author: 'Raquel Robles' }, 'ROBLES. 2013.', [saved[0], { id: 'x', page: '', text: 'Sem página' }]);
  assert.match(text, /^FICHAMENTO: PEQUEÑOS COMBATIENTES\nAutor: Raquel Robles\nReferência: ROBLES\. 2013\./);
  assert.match(text, /\[11\]\nYo sabía que estábamos en guerra\.\n\n\[#2\]\nSem página\n\n$/);
});

test('exports keep the quotes in order, as Markdown, printable HTML and a safe file name', async () => {
  const { formatFichamentoMarkdown, formatFichamentoHtml, fichamentoFileName } = await import('../src/utils/fichamento');
  const book = { title: 'Do Assassínio como uma das Belas Artes', author: 'Thomas De Quincey' };
  const items = [{ id: 'a', page: '6-7', text: 'Primeira linha\nsegunda <linha>' }, { id: 'b', page: '', text: 'Sem página' }];
  const md = formatFichamentoMarkdown(book, 'QUINCEY. 1827.', items);
  assert.match(md, /^# Do Assassínio como uma das Belas Artes\n\n\*\*Thomas De Quincey\*\*\n\nQUINCEY\. 1827\.\n\n## p\. 6-7\n\n> Primeira linha\n> segunda <linha>\n\n## #2\n\n> Sem página\n\n$/);
  const html = formatFichamentoHtml(book, '', items);
  assert.match(html, /segunda &lt;linha&gt;/);
  assert.ok(html.indexOf('<h3>p. 6-7</h3>') < html.indexOf('<h3>#2</h3>'));
  assert.equal(fichamentoFileName(book.title), 'fichamento-do-assassinio-como-uma-das-belas-artes');
});

test('a table of contents groups quotes by text through their page, with a manual choice winning', async () => {
  const { sectionOf, groupBySection, cleanSections, formatFichamentoMarkdown, formatFichamentoText, itemStatus } = await import('../src/utils/fichamento');
  const sections = cleanSections([
    { id: 's3', title: 'Meditação a respeito de um cabo de vassoura ', startPage: 39 },
    { id: 's1', title: 'Prefácio à guisa de antepasto', startPage: 7, author: 'Tradutor ' },
    { id: 's2', title: 'Modesta proposta', startPage: 17 },
    { id: 'blank', title: '  ', startPage: 50 },
  ]);
  assert.deepEqual(sections.map((s) => [s.id, s.startPage, s.author]), [['s1', 7, 'Tradutor'], ['s2', 17, undefined], ['s3', 39, undefined]]);
  assert.equal(sectionOf({ page: 'p. 23' }, sections)?.id, 's2');
  assert.equal(sectionOf({ page: '39-40' }, sections)?.id, 's3');
  assert.equal(sectionOf({ page: '3' }, sections), undefined);
  assert.equal(sectionOf({ page: '23', sectionId: 's3' }, sections)?.id, 's3');
  const items = [
    { id: 'a', page: '40', text: 'Vassoura' },
    { id: 'b', page: '2', text: 'Antes de tudo' },
    { id: 'c', page: '20', text: 'Proposta' },
  ];
  assert.deepEqual(groupBySection(items, sections).map((g) => [g.section?.id, g.items.map((i) => i.id)]), [[undefined, ['b']], ['s2', ['c']], ['s3', ['a']]]);
  assert.deepEqual(groupBySection(items, []).map((g) => g.items.length), [3]);
  const md = formatFichamentoMarkdown({ title: 'Modesta proposta', author: 'Jonathan Swift' }, '', items, sections);
  assert.ok(md.indexOf('## Modesta proposta') < md.indexOf('### p. 20') && md.indexOf('### p. 20') < md.indexOf('## Meditação'));
  assert.match(formatFichamentoText({ title: 'X', author: 'Y' }, '', items, sections), /== Modesta proposta \(p\. 17\) ==/);
  const published = new Map([['c', items[2]]]);
  assert.equal(itemStatus({ ...items[2], sectionId: 's3' }, published, new Set()), 'edited');
});

test('publishing over an unchanged cloud copy saves exactly what was edited', async () => {
  const { mergeFichamento } = await import('../src/utils/fichamento');
  const base = { reference: 'REF', items: saved };
  // The cloud returns the same content with its keys in another order.
  const remote = { items: saved.map(({ text, page, id }) => ({ text, page, id })), reference: 'REF' };
  const local = { reference: 'REF', items: [...saved.slice(0, 2), { id: 'd', page: '20', text: 'Novo trecho.' }] };
  assert.deepEqual(mergeFichamento(base, local, remote), { fichamento: local, merged: false });
});

test('quotes published from another device meanwhile are kept alongside the local ones', async () => {
  const { mergeFichamento } = await import('../src/utils/fichamento');
  const base = { reference: 'REF', items: saved };
  const remote = {
    reference: 'REF',
    items: [
      { ...saved[0], text: 'Corrigido no celular.' }, // edited there, untouched here
      saved[1],                                         // deleted here, untouched there
      { ...saved[2], text: 'Também editado lá.' },      // deleted here, but edited there
      { id: 'phone', page: '30', text: 'Adicionado no celular.' },
    ],
  };
  const local = {
    reference: 'REF',
    items: [saved[0], { id: 'pc', page: '25', text: 'Adicionado no computador.' }],
  };
  const { fichamento, merged } = mergeFichamento(base, local, remote);
  assert.equal(merged, true);
  assert.deepEqual(fichamento.items.map((item) => item.text), [
    'Corrigido no celular.',
    'Adicionado no computador.',
    'Também editado lá.',
    'Adicionado no celular.',
  ]);
  assert.equal(fichamento.reference, 'REF');
});

test('a local edit wins over the other device, and over its deletion', async () => {
  const { mergeFichamento } = await import('../src/utils/fichamento');
  const base = { reference: 'REF', items: saved, sections: [{ id: 's', title: 'Conto', startPage: 1 }] };
  const remote = { reference: 'OUTRA', items: [{ ...saved[0], text: 'Versão do celular.' }] };
  const local = {
    reference: 'REF',
    items: [{ ...saved[0], text: 'Versão do computador.' }, { ...saved[1], page: '14' }, saved[2]],
    sections: [{ id: 's', title: 'Conto', startPage: 1 }],
  };
  const { fichamento } = mergeFichamento(base, local, remote);
  // b was edited here (kept despite the deletion there); c was untouched here and deleted there.
  assert.deepEqual(fichamento.items.map((item) => item.id), ['a', 'b']);
  assert.equal(fichamento.items[0].text, 'Versão do computador.');
  // Reference and table of contents untouched here: the other device's version stands (no sections).
  assert.equal(fichamento.reference, 'OUTRA');
  assert.equal(fichamento.sections, undefined);
});

test('mergeFichamento preserves remote sections alongside remote quotes and prevents orphan sectionIds', async () => {
  const { mergeFichamento } = await import('../src/utils/fichamento');
  const base = {
    reference: 'REF',
    items: [saved[0]],
    sections: [{ id: 's1', title: 'Introdução', startPage: 1 }],
  };
  const remote = {
    reference: 'REF',
    items: [
      saved[0],
      { id: 'remote-q', page: '40', text: 'Trecho remoto do ensaio.', sectionId: 's-remote' },
    ],
    sections: [
      { id: 's1', title: 'Introdução revista', startPage: 1 },
      { id: 's-remote', title: 'Ensaio sobre o tempo', startPage: 35, author: 'Borges' },
    ],
  };
  const local = {
    reference: 'REF',
    items: [
      saved[0],
      { id: 'local-q', page: '20', text: 'Trecho local.', sectionId: 's-local' },
    ],
    sections: [
      { id: 's1', title: 'Introdução', startPage: 1 },
      { id: 's-local', title: 'Capítulo central', startPage: 15 },
    ],
  };

  const { fichamento, merged } = mergeFichamento(base, local, remote);
  assert.equal(merged, true);
  assert.deepEqual(
    fichamento.items.map((i) => i.id),
    ['a', 'local-q', 'remote-q'],
  );
  assert.deepEqual(fichamento.sections, [
    { id: 's1', title: 'Introdução revista', startPage: 1 },
    { id: 's-local', title: 'Capítulo central', startPage: 15 },
    { id: 's-remote', title: 'Ensaio sobre o tempo', startPage: 35, author: 'Borges' },
  ]);

  // If remote deleted a section that a locally added quote still references, that section survives.
  const remoteDeletedSection = { reference: 'REF', items: [saved[0]] };
  const localReferencingBaseSection = {
    reference: 'REF',
    items: [saved[0], { id: 'linked', page: '5', text: 'Ligado à introdução.', sectionId: 's1' }],
    sections: [{ id: 's1', title: 'Introdução', startPage: 1 }],
  };
  const rescued = mergeFichamento(base, localReferencingBaseSection, remoteDeletedSection);
  assert.deepEqual(rescued.fichamento.sections, [{ id: 's1', title: 'Introdução', startPage: 1 }]);
});

test('hasFichamentoContent detects standalone fichamentos and non-empty integrated fichamentos', () => {
  assert.equal(hasFichamentoContent({ status: 'fichamento', fichamento: undefined }), true);
  assert.equal(hasFichamentoContent({ status: 'read', fichamento: undefined }), false);
  assert.equal(
    hasFichamentoContent({
      status: 'read',
      fichamento: { reference: '   ', items: [{ id: '1', page: ' ', text: '  ' }], sections: [] },
    }),
    false,
  );
  assert.equal(
    hasFichamentoContent({
      status: 'read',
      fichamento: { items: [{ id: '1', page: '12', text: 'Uma citação.' }] },
    }),
    true,
  );
  assert.equal(
    hasFichamentoContent({
      status: 'reading',
      fichamento: { reference: 'ASSIS, 1899.', items: [] },
    }),
    true,
  );
});

test('groupFichamentosByAuthor groups integrated and standalone fichamentos, supports accent-insensitive search, filters and sorts', () => {
  const buildBook = (partial: Partial<Book> & Pick<Book, 'id' | 'title' | 'author'>): Book => ({
    year: 2000,
    pages: 200,
    nationality: 'Brasil',
    continent: 'América do Sul',
    format: 'Físico',
    language: 'Português',
    rating: 5,
    month: 'Janeiro',
    monthId: 1,
    readingYear: 2026,
    status: 'read',
    ...partial,
  });

  const books: Book[] = [
    buildBook({
      id: 1,
      title: 'Dom Casmurro',
      author: 'Machado de Assis',
      status: 'read',
      fichamento: {
        items: [
          { id: 'm1', page: '14', text: 'Olhos de *ressaca* e memória viva.' },
          { id: 'm2', page: '40', text: 'Outra passagem.' },
        ],
      },
    }),
    buildBook({
      id: 2,
      title: 'Papéis Avulsos',
      author: 'Machado de Assis',
      status: 'fichamento',
      pages: 0,
      rating: 0,
      fichamento: {
        items: [{ id: 'm3', page: '88', text: 'O espelho interior.' }],
      },
    }),
    buildBook({
      id: 3,
      title: 'Ficções',
      author: 'Jorge Luis Borges',
      nationality: 'Argentina',
      status: 'reading',
      fichamento: {
        items: [
          { id: 'b1', page: '10', text: 'A biblioteca interminável.' },
          { id: 'b2', page: '15', text: 'Labirinto circular.' },
          { id: 'b3', page: '22', text: 'Terceira nota.' },
          { id: 'b4', page: '30', text: 'Quarta nota.' },
        ],
      },
    }),
    buildBook({
      id: 4,
      title: 'Sobre a Fotografia',
      author: 'Susan Sontag',
      nationality: 'EUA',
      status: 'fichamento',
      fichamento: {
        reference: 'SONTAG, 1977.',
        items: [],
      },
    }),
    buildBook({
      id: 5,
      title: 'Leitura sem fichamento',
      author: 'Machado de Assis',
      status: 'read',
    }),
  ];

  // Accent/case variations of the same author merge into a single group preferring the accented name
  const accentMerge = groupFichamentosByAuthor([
    buildBook({ id: 10, title: 'Ensaio sobre a Cegueira', author: 'Jose Saramago', nationality: 'Portugal', status: 'read', fichamento: { items: [{ id: 's1', page: '1', text: 'Se podes olhar, vê.' }] } }),
    buildBook({ id: 11, title: 'Memorial do Convento', author: 'José Saramago', nationality: 'Portugal', status: 'fichamento', fichamento: { items: [{ id: 's2', page: '5', text: 'Baltasar e Blimunda.' }] } }),
  ]);
  assert.equal(accentMerge.length, 1);
  assert.equal(accentMerge[0].author, 'José Saramago');
  assert.equal(accentMerge[0].books.length, 2);
  assert.equal(accentMerge[0].totalQuotes, 2);

  // Default: all fichamentos, sorted by author (Borges, Machado, Sontag)
  const all = groupFichamentosByAuthor(books);
  assert.deepEqual(all.map((g) => g.author), ['Jorge Luis Borges', 'Machado de Assis', 'Susan Sontag']);
  const machado = all.find((g) => g.author === 'Machado de Assis')!;
  assert.equal(machado.books.length, 2);
  assert.equal(machado.totalQuotes, 3);
  assert.equal(machado.nationality, 'Brasil');
  const sontag = all.find((g) => g.author === 'Susan Sontag')!;
  assert.equal(sontag.nationality, 'Estados Unidos');

  // Filter: readings vs standalone
  const readingsOnly = groupFichamentosByAuthor(books, { filter: 'readings' });
  assert.deepEqual(readingsOnly.map((g) => [g.author, g.books.length]), [
    ['Jorge Luis Borges', 1],
    ['Machado de Assis', 1],
  ]);

  const standaloneOnly = groupFichamentosByAuthor(books, { filter: 'standalone' });
  assert.deepEqual(standaloneOnly.map((g) => [g.author, g.books.length]), [
    ['Machado de Assis', 1],
    ['Susan Sontag', 1],
  ]);

  // Accent-insensitive search across quote text, title, and author
  assert.deepEqual(
    groupFichamentosByAuthor(books, { search: 'memoria' }).map((g) => g.books.map((b) => b.title)),
    [['Dom Casmurro']],
  );
  assert.deepEqual(
    groupFichamentosByAuthor(books, { search: 'ficcoes' }).map((g) => g.author),
    ['Jorge Luis Borges'],
  );
  assert.deepEqual(
    groupFichamentosByAuthor(books, { search: 'papeis' }).map((g) => g.books.map((b) => b.title)),
    [['Papéis Avulsos']],
  );

  // Sort: quotes vs books vs author
  assert.deepEqual(
    groupFichamentosByAuthor(books, { sort: 'quotes' }).map((g) => [g.author, g.totalQuotes]),
    [
      ['Jorge Luis Borges', 4],
      ['Machado de Assis', 3],
      ['Susan Sontag', 0],
    ],
  );
  assert.deepEqual(
    groupFichamentosByAuthor(books, { sort: 'books' }).map((g) => [g.author, g.books.length]),
    [
      ['Machado de Assis', 2],
      ['Jorge Luis Borges', 1],
      ['Susan Sontag', 1],
    ],
  );

  // Search matches book translator and notes accent-insensitively
  const withTranslator = [
    ...books,
    buildBook({
      id: 6,
      title: 'Crime e Castigo',
      author: 'Fiódor Dostoiévski',
      translator: 'Paulo Bezerra',
      notes: 'Edição comemorativa com posfácio.',
      nationality: 'Rússia',
      status: 'read',
      fichamento: { items: [{ id: 'd1', page: '50', text: 'Raskólnikov.' }] },
    }),
  ];
  assert.deepEqual(
    groupFichamentosByAuthor(withTranslator, { search: 'paulo bezerra' }).map((g) => g.books.map((b) => b.title)),
    [['Crime e Castigo']],
  );
  assert.deepEqual(
    groupFichamentosByAuthor(withTranslator, { search: 'edicao comemorativa' }).map((g) => g.books.map((b) => b.title)),
    [['Crime e Castigo']],
  );
});

test('per-quote translation is tracked in content, status, publish, load, merge, search and all exports', async () => {
  const {
    hasContent,
    formatFichamentoClipboardHtml,
    formatFichamentoHtml,
    formatFichamentoMarkdown,
    mergeFichamento,
  } = await import('../src/utils/fichamento');

  assert.equal(hasContent({ page: '', text: '', translation: 'Tradução isolada.' }), true);
  assert.equal(hasContent({ page: '', text: '', translation: '   ' }), false);

  const baseItem = { id: 'q1', page: '13-14', text: 'car\n\\___\nil cherche.' };
  const pubMap = new Map([[baseItem.id, baseItem]]);
  assert.equal(itemStatus({ ...baseItem, translation: '' }, pubMap, new Set()), 'published');
  assert.equal(itemStatus({ ...baseItem, translation: 'pois ele procura.' }, pubMap, new Set()), 'edited');
  assert.equal(summarize([{ ...baseItem, translation: 'pois ele procura.' }], pubMap, new Set()).pending, 1);

  assert.deepEqual(
    itemsToPublish(
      [
        { ...baseItem, translation: '  pois ele procura.  ' },
        { id: 'q2', page: '15', text: 'Sem tradução.', translation: '   ' },
      ],
      new Set(),
    ),
    [
      { ...baseItem, translation: 'pois ele procura.' },
      { id: 'q2', page: '15', text: 'Sem tradução.' },
    ],
  );

  const loaded = loadPublishedItems([
    { id: 't1', page: '7', text: 'Original.', translation: 'Tradução.' },
    { id: 't2', page: '8', text: 'Sem tradução.', translation: '   ' },
  ]);
  assert.equal(loaded[0].translation, 'Tradução.');
  assert.equal('translation' in loaded[1], false);

  // Merge: remote translation-only edit survives local deletion; local translation edit wins over remote.
  const baseDoc = { reference: 'REF', items: [baseItem, { id: 'q2', page: '15', text: 'Deux.' }] };
  const remoteDoc = {
    reference: 'REF',
    items: [
      { ...baseItem, translation: 'Tradução remota.' },
      { id: 'q2', page: '15', text: 'Deux.', translation: 'Dois remoto.' },
    ],
  };
  const localDoc = {
    reference: 'REF',
    items: [{ id: 'q2', page: '15', text: 'Deux.', translation: 'Dois local.' }],
  };
  const merged = mergeFichamento(baseDoc, localDoc, remoteDoc);
  assert.equal(merged.merged, true);
  assert.deepEqual(merged.fichamento.items, [
    { id: 'q2', page: '15', text: 'Deux.', translation: 'Dois local.' },
    { ...baseItem, translation: 'Tradução remota.' },
  ]);

  // Search matches formatted text inside item.translation accent-insensitively.
  const bookForSearch: Book = {
    id: 50,
    title: 'Les Nuits de Paris',
    author: 'Rétif de La Bretonne',
    year: 1788,
    pages: 416,
    nationality: 'França',
    continent: 'Europa',
    format: 'Físico',
    language: 'Francês',
    rating: 0,
    month: 'Janeiro',
    monthId: 1,
    readingYear: 2026,
    status: 'reading',
    fichamento: {
      items: [{ id: 'n1', page: '13-14', text: 'le *spectateur* nocturne', translation: 'o *espectador*\n\\___\nnoturno às avessas' }],
    },
  };
  assert.deepEqual(
    groupFichamentosByAuthor([bookForSearch], { search: 'noturno as avessas' }).map((g) => g.books.map((b) => b.title)),
    [['Les Nuits de Paris']],
  );

  // All 4 exports include translation under the same quote and keep non-translated quotes clean.
  const exportItems = [
    { id: 'e1', page: '13-14', text: '*le* spectateur\n\\___\nnocturne', translation: '*o* espectador\n\\___\nnoturno' },
    { id: 'e2', page: '20', text: 'Sem tradução.' },
  ];
  const bookMeta = { title: 'Les Nuits de Paris', author: 'Rétif de La Bretonne' };

  const txt = formatFichamentoText(bookMeta, '', exportItems);
  assert.match(txt, /\[13-14\]\nle spectateur\nnocturne\n\nTradução:\no espectador\nnoturno\n\n\[20\]\nSem tradução\.\n\n$/);

  const clip = formatFichamentoClipboardHtml(bookMeta, '', exportItems);
  assert.match(clip, /\[13-14\]<br><em>le<\/em> spectateur<br>nocturne<br><br><strong>Tradução:<\/strong><br><em>o<\/em> espectador<br>noturno<br><br>\[20\]<br>Sem tradução\.<br>$/);

  const md = formatFichamentoMarkdown(bookMeta, '', exportItems);
  assert.match(md, /## p\. 13-14\n\n> \*le\* spectateur\n> nocturne\n\n\*\*Tradução:\*\*\n\n> \*o\* espectador\n> noturno\n\n## p\. 20\n\n> Sem tradução\.\n\n$/);

  const html = formatFichamentoHtml(bookMeta, '', exportItems);
  assert.match(
    html,
    /<section><h3>p\. 13-14<\/h3><blockquote><em>le<\/em> spectateur<br>nocturne<\/blockquote><div class="translation"><p class="translation-label">Tradução<\/p><blockquote><em>o<\/em> espectador<br>noturno<\/blockquote><\/div><\/section>/,
  );
  assert.match(html, /<section><h3>p\. 20<\/h3><blockquote>Sem tradução\.<\/blockquote><\/section>/);
  assert.doesNotMatch(html, /\\?___/);
});

test('Roman numerals sort strictly before Arabic pages in Sumário, Citações, exports and merge', async () => {
  const {
    cleanSections,
    formatFichamentoClipboardHtml,
    formatFichamentoHtml,
    formatFichamentoMarkdown,
    groupBySection,
    mergeFichamento,
    nextSectionStartPage,
    parsePagePosition,
    parseRoman,
    sectionOf,
    sectionPageLabel,
    sortSections,
    toRoman,
  } = await import('../src/utils/fichamento');

  // Strict canonical Roman parsing & formatting
  assert.equal(parseRoman(''), undefined);
  assert.equal(parseRoman('vii'), 7);
  assert.equal(parseRoman('XIV'), 14);
  assert.equal(parseRoman('mcmxcix'), 1999);
  assert.equal(parseRoman('iiii'), undefined);
  assert.equal(parseRoman('ic'), undefined);
  assert.equal(toRoman(8), 'viii');
  assert.equal(toRoman(15, true), 'XV');
  assert.equal(toRoman(0), '');
  assert.equal(nextSectionStartPage('vii'), 'viii');
  assert.equal(nextSectionStartPage('XIV'), 'XV');
  assert.equal(nextSectionStartPage(17), 18);
  assert.equal(nextSectionStartPage('mmmcmxcix'), 1);

  // Page labels
  assert.equal(pageLabel('vii'), 'p. vii');
  assert.equal(pageLabel('XIV'), 'p. XIV');
  assert.equal(pageLabel('vii-ix'), 'p. vii-ix');
  assert.equal(pageLabel('xix-2'), 'p. xix-2');
  assert.equal(pageLabel('p. xiv'), 'p. xiv');
  assert.equal(pageLabel('Prefácio'), 'Prefácio');
  assert.equal(sectionPageLabel('vii'), 'p. vii');
  assert.equal(sectionPageLabel('XIV'), 'p. XIV');
  assert.equal(sectionPageLabel(17), 'p. 17');
  assert.equal(sectionPageLabel(''), '');

  // parsePagePosition & firstPage avoid false positives on words/abbreviations
  assert.deepEqual(parsePagePosition('vii'), { kind: 'roman', value: 7 });
  assert.deepEqual(parsePagePosition('XIV'), { kind: 'roman', value: 14 });
  assert.deepEqual(parsePagePosition('vii-ix'), { kind: 'roman', value: 7 });
  assert.deepEqual(parsePagePosition('p. xiv'), { kind: 'roman', value: 14 });
  assert.deepEqual(parsePagePosition('pp. ix-xi'), { kind: 'roman', value: 9 });
  assert.deepEqual(parsePagePosition('vol. II, p. 45'), { kind: 'arabic', value: 45 });
  assert.deepEqual(parsePagePosition('vol. 2, p. xiv'), { kind: 'roman', value: 14 });
  assert.equal(parsePagePosition("l'avant-propos"), undefined);
  assert.equal(parsePagePosition('Prefácio'), undefined);
  assert.deepEqual(parsePagePosition('v. 2'), { kind: 'arabic', value: 2 });
  assert.deepEqual(parsePagePosition('cap. III'), { kind: 'roman', value: 3 });
  assert.equal(firstPage('p. xiv'), 14);
  assert.equal(firstPage('cap. III'), 3);

  // Ordering: legacy 0 → Roman (i, vii, xiv, xxv) → Arabic (1, 17, 39)
  const sections = cleanSections([
    { id: 'a39', title: 'Posfácio', startPage: '39' },
    { id: 'r25', title: 'Nota editorial', startPage: 'xxv' },
    { id: 'a17', title: 'Capítulo II', startPage: 17 },
    { id: 'r14', title: 'Introdução', startPage: 'p. XIV' },
    { id: 'a1', title: 'Capítulo I', startPage: 1 },
    { id: 'r1', title: 'Epígrafe', startPage: 'i' },
    { id: 'r7', title: 'Prefácio', startPage: 'vii' },
    { id: 'a0', title: 'Frontispício', startPage: 0 },
  ]);
  assert.deepEqual(
    sections.map((s) => [s.id, s.startPage]),
    [
      ['a0', 0],
      ['r1', 'i'],
      ['r7', 'vii'],
      ['r14', 'XIV'],
      ['r25', 'xxv'],
      ['a1', 1],
      ['a17', 17],
      ['a39', 39],
    ],
  );

  // Roman quotes match Roman sections (never Arabic section 25), and Arabic quotes match Arabic sections
  assert.equal(sectionOf({ page: 'iii' }, sections)?.id, 'r1');
  assert.equal(sectionOf({ page: 'ix-xi' }, sections)?.id, 'r7');
  assert.equal(sectionOf({ page: 'p. XIV' }, sections)?.id, 'r14');
  assert.equal(sectionOf({ page: 'xxv' }, sections)?.id, 'r25');
  assert.equal(sectionOf({ page: '25' }, sections)?.id, 'a17');
  assert.equal(sectionOf({ page: '1' }, sections)?.id, 'a1');

  // Roman quotes against an Arabic-only Sumário stay loose before section 1
  const arabicOnly = [{ id: 's1', title: 'Texto', startPage: 1 }];
  assert.equal(sectionOf({ page: 'vii' }, arabicOnly), undefined);
  assert.deepEqual(
    groupBySection(
      [
        { id: 'q-a', page: '5', text: 'Corpo.' },
        { id: 'q-r', page: 'vii', text: 'Intro.' },
      ],
      arabicOnly,
    ).map((g) => [g.section?.id, g.items.map((i) => i.id)]),
    [
      [undefined, ['q-r']],
      ['s1', ['q-a']],
    ],
  );

  // Exports render Roman headers and labels before Arabic sections
  const exportSections = sortSections([
    { id: 'body', title: 'Obra', startPage: 1 },
    { id: 'pref', title: 'Prefácio', startPage: 'vii' },
  ]);
  const exportItems = [
    { id: 'i-body', page: '3', text: 'Primeiro capítulo.' },
    { id: 'i-pref', page: 'ix-xi', text: 'Nota preliminar.' },
  ];
  const bookMeta = { title: 'Obra Exemplo', author: 'Autora' };

  const txt = formatFichamentoText(bookMeta, '', exportItems, exportSections);
  assert.match(txt, /== Prefácio \(p\. vii\) ==\n\n\[ix-xi\]\nNota preliminar\.\n\n== Obra \(p\. 1\) ==\n\n\[3\]\nPrimeiro capítulo\.\n\n$/);

  const clip = formatFichamentoClipboardHtml(bookMeta, '', exportItems, exportSections);
  assert.ok(clip.indexOf('== Prefácio (p. vii) ==') < clip.indexOf('[ix-xi]'));
  assert.ok(clip.indexOf('[ix-xi]') < clip.indexOf('== Obra (p. 1) =='));

  const md = formatFichamentoMarkdown(bookMeta, '', exportItems, exportSections);
  assert.ok(md.indexOf('## Prefácio') < md.indexOf('### p. ix-xi'));
  assert.ok(md.indexOf('### p. ix-xi') < md.indexOf('## Obra'));

  const html = formatFichamentoHtml(bookMeta, '', exportItems, exportSections);
  assert.ok(html.indexOf('<h2 class="text">Prefácio</h2>') < html.indexOf('<h3>p. ix-xi</h3>'));
  assert.ok(html.indexOf('<h3>p. ix-xi</h3>') < html.indexOf('<h2 class="text">Obra</h2>'));

  // mergeFichamento keeps Roman sections sorted strictly before Arabic sections
  const merged = mergeFichamento(
    { reference: 'REF', items: [], sections: [{ id: 'body', title: 'Obra', startPage: 1 }] },
    { reference: 'REF', items: [], sections: [{ id: 'body', title: 'Obra', startPage: 1 }] },
    {
      reference: 'REF',
      items: [],
      sections: [
        { id: 'body', title: 'Obra', startPage: 1 },
        { id: 'intro', title: 'Introdução', startPage: 'vii' },
      ],
    },
  );
  assert.deepEqual(
    merged.fichamento.sections?.map((s) => [s.id, s.startPage]),
    [
      ['intro', 'vii'],
      ['body', 1],
    ],
  );
});

test('quotes sort numerically by page (Roman before Arabic, ranges, stability, overrides)', async () => {
  const {
    compareQuotePages,
    formatFichamentoClipboardHtml,
    formatFichamentoHtml,
    formatFichamentoMarkdown,
    groupBySection,
    parsePageRange,
    sortItemsByPage,
  } = await import('../src/utils/fichamento');

  assert.deepEqual(parsePageRange('IX-X'), {
    start: { kind: 'roman', value: 9 },
    end: { kind: 'roman', value: 10 },
  });
  assert.deepEqual(parsePageRange('p. XII-XIV'), {
    start: { kind: 'roman', value: 12 },
    end: { kind: 'roman', value: 14 },
  });
  assert.deepEqual(parsePageRange('12-13'), {
    start: { kind: 'arabic', value: 12 },
    end: { kind: 'arabic', value: 13 },
  });
  assert.equal(parsePageRange('Sem página'), undefined);

  assert.ok(compareQuotePages('p. IX', 'p. IX-X') < 0);
  assert.ok(compareQuotePages('p. 13', 'p. 13-14') < 0);
  assert.equal(compareQuotePages('p. IX', 'p. IX'), 0);
  assert.ok(compareQuotePages('p. IV', 'p. 1') < 0);
  assert.ok(compareQuotePages('', 'p. IV') > 0);
  assert.ok(compareQuotePages('p. IV', '') < 0);

  // Full Rousseau sequence inserted out of order
  const rousseauOutOfOrder = [
    'XXXIII',
    'IV',
    'IX-X',
    'XV',
    'VII',
    'XXVIII',
    'XI',
    'IX',
    'X-XI',
    'XII-XIV',
    'XXV',
    'XVI-XVII',
    'VIII',
  ].map((page, index) => ({ id: `r-${index}`, page, text: `Citação ${page}` }));

  assert.deepEqual(
    sortItemsByPage(rousseauOutOfOrder).map((item) => item.page),
    ['IV', 'VII', 'VIII', 'IX', 'IX-X', 'X-XI', 'XI', 'XII-XIV', 'XV', 'XVI-XVII', 'XXV', 'XXVIII', 'XXXIII'],
  );

  // Mixed Roman + Arabic + unnumbered quotes without a Sumário, preserving insertion order on ties
  const mixed = [
    { id: 'u1', page: '', text: 'Sem página 1' },
    { id: 'a100', page: '100', text: '100' },
    { id: 'a12r', page: '12-13', text: '12-13' },
    { id: 'r14', page: 'XIV', text: 'XIV' },
    { id: 'a10', page: '10', text: '10' },
    { id: 'r9a', page: 'IX', text: 'IX primeiro' },
    { id: 'a2', page: '2', text: '2' },
    { id: 'r62', page: 'LXII', text: 'LXII' },
    { id: 'r9r', page: 'IX-X', text: 'IX-X' },
    { id: 'r9b', page: 'IX', text: 'IX segundo' },
    { id: 'a12', page: '12', text: '12' },
    { id: 'a1', page: '1', text: '1' },
    { id: 'r4', page: 'IV', text: 'IV' },
    { id: 'r1', page: 'I', text: 'I' },
  ];
  assert.deepEqual(
    groupBySection(mixed, undefined)[0].items.map((item) => item.id),
    ['r1', 'r4', 'r9a', 'r9b', 'r9r', 'r14', 'r62', 'a1', 'a2', 'a10', 'a12', 'a12r', 'a100', 'u1'],
  );

  // Quotes inside a Sumário section sort strictly in Roman numerical order across groupBySection, itemsToPublish, and all 4 exports
  const introSections = [{ id: 'intro', title: 'Introduction', startPage: 'VII' }];
  const introItems = [
    { id: 'q33', page: 'XXXIII', text: 'Fim' },
    { id: 'q7', page: 'VII', text: 'Início' },
    { id: 'q20', page: 'XX', text: 'Meio' },
    { id: 'q9r', page: 'IX-X', text: 'Intervalo' },
    { id: 'q9', page: 'IX', text: 'Nove' },
    { id: 'q8', page: 'VIII', text: 'Oito' },
  ];
  assert.deepEqual(
    groupBySection(introItems, introSections).map((g) => [g.section?.id, g.items.map((i) => i.page)]),
    [['intro', ['VII', 'VIII', 'IX', 'IX-X', 'XX', 'XXXIII']]],
  );
  assert.deepEqual(
    itemsToPublish(introItems, new Set(), introSections).map((i) => i.page),
    ['VII', 'VIII', 'IX', 'IX-X', 'XX', 'XXXIII'],
  );

  const bookMeta = { title: 'Les Rêveries', author: 'Rousseau' };
  const txt = formatFichamentoText(bookMeta, '', introItems, introSections);
  assert.ok(
    txt.indexOf('[VII]') < txt.indexOf('[VIII]') &&
      txt.indexOf('[VIII]') < txt.indexOf('[IX]') &&
      txt.indexOf('[IX]') < txt.indexOf('[IX-X]') &&
      txt.indexOf('[IX-X]') < txt.indexOf('[XX]') &&
      txt.indexOf('[XX]') < txt.indexOf('[XXXIII]'),
  );
  const clip = formatFichamentoClipboardHtml(bookMeta, '', introItems, introSections);
  assert.ok(clip.indexOf('[VII]') < clip.indexOf('[VIII]') && clip.indexOf('[IX]') < clip.indexOf('[IX-X]') && clip.indexOf('[XX]') < clip.indexOf('[XXXIII]'));
  const md = formatFichamentoMarkdown(bookMeta, '', introItems, introSections);
  assert.ok(md.indexOf('### p. VII') < md.indexOf('### p. VIII') && md.indexOf('### p. IX\n') < md.indexOf('### p. IX-X') && md.indexOf('### p. XX') < md.indexOf('### p. XXXIII'));
  const html = formatFichamentoHtml(bookMeta, '', introItems, introSections);
  assert.ok(html.indexOf('<h3>p. VII</h3>') < html.indexOf('<h3>p. VIII</h3>') && html.indexOf('<h3>p. IX</h3>') < html.indexOf('<h3>p. IX-X</h3>') && html.indexOf('<h3>p. XX</h3>') < html.indexOf('<h3>p. XXXIII</h3>'));

  // Pinned layout override keeps the actively edited quote at its pre-edit slot while others remain sorted
  const editedItems = [
    { id: 'p1', page: 'IV', text: 'Quatro' },
    { id: 'p2', page: 'I', text: 'Editado agora para I' },
    { id: 'p3', page: 'XX', text: 'Vinte' },
  ];
  const overrides = new Map([['p2', { page: 'XXXIII' }]]);
  assert.deepEqual(
    groupBySection(editedItems, undefined, overrides)[0].items.map((item) => item.id),
    ['p1', 'p3', 'p2'],
  );
});




