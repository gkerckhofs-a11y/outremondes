import { mkdir, readFile, writeFile } from 'node:fs/promises'
const { houses } = JSON.parse(await readFile('data/catalogue.json', 'utf8'))
const dir = 'public/art/livrees'
await mkdir(dir, { recursive: true })
const star = (x, y, n, large, small) =>
  Array.from({ length: 2 * n }, (_, i) =>
    [
      x + Math.sin((Math.PI * i) / n) * (i % 2 ? small : large),
      y - Math.cos((Math.PI * i) / n) * (i % 2 ? small : large),
    ]
      .map((v) => v.toFixed(2))
      .join(','),
  ).join(' ')
const key =
  '<path fill-rule="evenodd" d="M0 -28a8 8 0 1 1 0 16a8 8 0 0 1 0-16Zm0 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8Zm-2 11h4v37h-4Zm3 22h9v5h-3v-2H1Zm0 8h9v6H1Z"/>'
const artwork = {
  valdrenn: [
    '#254832',
    '#dfbd76',
    '#f3ede0',
    `<path d="M27 67l7-13 9-6-4-7-13 2-6-4 9-5 5-6 7 3 8-2 6 4-6 9 2 9 8 11 8 6-14 3-10-7-3 6Z"/><g fill="none" stroke="currentColor" stroke-width="3.1" stroke-linecap="round"><path d="M38 31Q25 23 25 12m6 13-10-3m7-3-7-5m12 13 1-10m11 14Q58 22 59 12m-5 11 9-3m-7-3 7-5m-13 15-1-10"/></g><path d="m31 8 5 4 4-7 4 7 6-4-3 8H34Z"/>`,
  ],
  varkhan: [
    '#743644',
    '#17232f',
    '#e3e1dc',
    `<path stroke="SECOND" stroke-width="1.8" d="m22 66 3-6h3l3-24h-5V25h7v5h5v-5h7v5h5v-5h7v11h-5l3 24h3l3 6Z"/><path fill="FIELD" d="M39 64V53a4 4 0 0 1 8 0v11Z"/><polygon fill="SECOND" points="${star(42, 14, 5, 8, 3.8)}"/>`,
  ],
  sereim: [
    '#264c6d',
    '#e3bd6e',
    '#f3ede0',
    `<g transform="translate(42 41) rotate(-40)">${key}</g><g transform="translate(42 41) rotate(40)">${key}</g>`,
  ],
  aelys: [
    '#f3ede0',
    '#623d70',
    '#46535a',
    `<path d="M55 35a17 17 0 1 0 3 18" fill="none" stroke="currentColor" stroke-width="6"/>${[
      [42, 15],
      [17, 53],
      [68, 47],
    ]
      .map(([x, y]) => '<polygon points="' + star(x, y, 5, 6.4, 2.9) + '"/>')
      .join('')}`,
  ],
  kryos: [
    '#273038',
    '#e1e4dc',
    '#bccebd',
    `<circle cx="42" cy="41" r="22.5" fill="none" stroke="currentColor" stroke-width="5"/><g stroke="currentColor" stroke-width="4.5">${Array.from({ length: 6 }, (_, i) => '<path transform="rotate(' + 60 * i + ' 42 41)" d="M42 41V19"/>').join('')}</g><circle cx="42" cy="41" r="6"/>`,
  ],
  ordan: [
    '#243a51',
    '#df9159',
    '#ece4ca',
    `<polygon points="${star(42, 35, 8, 22, 6.3)}"/><path fill="SECOND" d="M16 62q26-7 52 0v3q-26-4-52 0Z"/>`,
  ],
}
for (const h of houses) {
  const [field, mark, second, shape] = artwork[h.id]
  for (const mono of [false, true]) {
    const bg = mono ? '#fff' : field,
      fg = mono ? '#161616' : mark,
      accent = mono ? '#161616' : second
    const body = shape.replaceAll('FIELD', bg).replaceAll('SECOND', accent)
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 90" role="img"><title>Livrée de ' +
      h.name +
      (mono ? ' · monochrome' : '') +
      '</title><path d="M4 3H80v34c0 25-16 41-38 50C20 78 4 62 4 37Z" fill="' +
      bg +
      '" stroke="' +
      (mono ? fg : second) +
      '" stroke-width="2.5"/><g fill="' +
      fg +
      '" color="' +
      fg +
      '">' +
      body +
      '</g></svg>'
    await writeFile(dir + '/' + h.id + (mono ? '-monochrome' : '') + '.svg', svg + '\n')
  }
}
