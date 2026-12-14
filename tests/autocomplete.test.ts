import test from 'node:test';
import assert from 'node:assert/strict';
import type { Book } from '../src/types';
import {
  collectKnownAuthors,
  filterAuthorSuggestions,
  filterCountrySuggestions,
  suggestClosestCountry,
} from '../src/utils/autocomplete';

const makeBook = (id: number, author: string, nationality: string): Book => ({
  id,
  title: `Livro ${id}`,
  author,
  year: 2000,
  pages: 200,
  nationality,
  continent: 'Europa',
  format: 'Físico',
  language: 'Português',
  rating: 5,
  month: 'Janeiro',
  monthId: 1,
  readingYear: 2026,
  status: 'read',
});

test('collectKnownAuthors deduplicates spellings, prefers accented spelling on ties, and aggregates counts and canonical nationality', () => {
  const books = [
    makeBook(1, 'Jose Saramago', 'Portugal'),
    makeBook(2, 'José Saramago', 'Portugal'),
    makeBook(3, 'Fiódor Dostoiévski', 'Russia'),
    makeBook(4, 'Fiodor Dostoievski', 'Rússia'),
    makeBook(5, 'Fiódor Dostoiévski', 'Rússia'),
    makeBook(6, 'Philip Roth', 'EUA'),
  ];

  const authors = collectKnownAuthors(books);
  assert.equal(authors.length, 3);

  assert.deepEqual(authors[0], {
    name: 'Fiódor Dostoiévski',
    bookCount: 3,
    primaryNationality: 'Rússia',
  });
  assert.deepEqual(authors[1], {
    name: 'José Saramago',
    bookCount: 2,
    primaryNationality: 'Portugal',
  });
  assert.deepEqual(authors[2], {
    name: 'Philip Roth',
    bookCount: 1,
    primaryNationality: 'Estados Unidos',
  });
});

test('filterAuthorSuggestions matches accent-insensitively, ranks exact/prefix/word-start/substring, and handles empty query', () => {
  const authors = [
    { name: 'Ana Maria Machado', bookCount: 2, primaryNationality: 'Brasil' },
    { name: 'Machado de Assis', bookCount: 5, primaryNationality: 'Brasil' },
    { name: 'António Lobo Antunes', bookCount: 3, primaryNationality: 'Portugal' },
    { name: 'Clarice Lispector', bookCount: 4, primaryNationality: 'Brasil' },
    { name: 'Mariana Enriquez', bookCount: 1, primaryNationality: 'Argentina' },
  ];

  // Empty query returns top authors by bookCount desc respecting limit
  assert.deepEqual(
    filterAuthorSuggestions(authors, '', 3).map((a) => a.name),
    ['Machado de Assis', 'Clarice Lispector', 'António Lobo Antunes'],
  );

  // Accent-insensitive matching
  assert.deepEqual(
    filterAuthorSuggestions(authors, 'antonio').map((a) => a.name),
    ['António Lobo Antunes'],
  );

  // Ranking: prefix ("Machado de Assis") outranks word-start ("Ana Maria Machado")
  assert.deepEqual(
    filterAuthorSuggestions(authors, 'machado').map((a) => a.name),
    ['Machado de Assis', 'Ana Maria Machado'],
  );

  // Ranking: exact ("Ana Maria Machado" for full query) > prefix > word-start > substring ("Mariana" contains "ana")
  assert.deepEqual(
    filterAuthorSuggestions(authors, 'ana').map((a) => a.name),
    ['Ana Maria Machado', 'Mariana Enriquez'],
  );
});

test('filterCountrySuggestions resolves aliases like EUA, Russia and Inglaterra with flags and continents', () => {
  const eua = filterCountrySuggestions('EUA');
  assert.equal(eua[0]?.name, 'Estados Unidos');
  assert.equal(eua[0]?.aliasMatched, 'EUA');
  assert.equal(eua[0]?.flag, '🇺🇸');
  assert.equal(eua[0]?.continent, 'América do Norte');

  const russia = filterCountrySuggestions('Russia');
  assert.equal(russia[0]?.name, 'Rússia');
  assert.equal(russia[0]?.flag, '🇷🇺');
  assert.equal(russia[0]?.continent, 'Europa');

  const england = filterCountrySuggestions('Inglaterra');
  assert.equal(england[0]?.name, 'Inglaterra');
  assert.equal(england[0]?.flag, '🇬🇧');
  assert.equal(england[0]?.continent, 'Europa');

  const nl = filterCountrySuggestions('Paises Baixos');
  assert.equal(nl[0]?.name, 'Holanda');
  assert.equal(nl[0]?.aliasMatched, 'Países Baixos');
  assert.equal(nl[0]?.flag, '🇳🇱');

  const cz = filterCountrySuggestions('Tchequia');
  assert.equal(cz[0]?.name, 'República Tcheca');
  assert.equal(cz[0]?.aliasMatched, 'Tchequia');
  assert.equal(cz[0]?.flag, '🇨🇿');

  const initial = filterCountrySuggestions('', [], 5);
  assert.equal(initial.length, 5);
  assert.ok(initial.every((item) => item.flag && item.continent));
});

test('suggestClosestCountry suggests near typos and returns null for known countries or unrelated strings', () => {
  assert.equal(suggestClosestCountry('Rusia'), 'Rússia');
  assert.equal(suggestClosestCountry('Brasl'), 'Brasil');
  assert.equal(suggestClosestCountry('Brasil'), null);
  assert.equal(suggestClosestCountry('Rússia'), null);
  assert.equal(suggestClosestCountry('Russia'), null);
  assert.equal(suggestClosestCountry('EUA'), null);
  assert.equal(suggestClosestCountry('Inglaterra'), null);
  assert.equal(suggestClosestCountry(''), null);
  assert.equal(suggestClosestCountry('Xyzqwerty'), null);
});
