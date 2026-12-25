// node --test src/lib/markdown.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMarkdown } from './markdown.ts';

const p = (...children: unknown[]) => ({ type: 'p', children });

test('texto simple: un párrafo por bloque, sin tocar asteriscos ni guiones sueltos', () => {
  assert.deepEqual(parseMarkdown('Uno\r\nsigue.\r\n\r\n3 * 4 * 5 y 2*3*4\n\n-5 grados'), [
    p('Uno\nsigue.'), p('3 * 4 * 5 y 2*3*4'), p('-5 grados'),
  ]);
  assert.deepEqual(parseMarkdown('Fue en\n1995. Nevó.'), [p('Fue en\n1995. Nevó.')]);
});

test('encabezados: # y ## son h2, ### es h3', () => {
  assert.deepEqual(parseMarkdown('# A\n## B\n### C\n#hashtag').map((b) => (b.type === 'heading' ? b.level : b.type)), [2, 2, 3, 'p']);
});

test('negritas, cursivas y enlaces, también anidados', () => {
  assert.deepEqual(parseMarkdown('Ve **muy *bien*** y [la **nota**](/notas/a), [web](https://a.mx/x_(y)).'), [
    p(
      'Ve ', { type: 'strong', children: ['muy ', { type: 'em', children: ['bien'] }] },
      ' y ', { type: 'link', href: '/notas/a', children: ['la ', { type: 'strong', children: ['nota'] }] },
      ', ', { type: 'link', href: 'https://a.mx/x_(y)', children: ['web'] }, '.',
    ),
  ]);
});

test('esquemas peligrosos y rutas que salen del sitio se quedan como texto', () => {
  for (const url of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', '//otro.mx', '/\\otro.mx']) {
    for (const body of [`[x](${url})`, `![x](${url})`]) {
      assert.deepEqual(parseMarkdown(body), [p(body)], body);
    }
  }
});

test('el HTML crudo es texto, no un bloque aparte', () => {
  const html = '<script>alert(1)</script> <img src=x onerror=alert(1)>';
  assert.deepEqual(parseMarkdown(html), [p(html)]);
});

test('listas y citas', () => {
  assert.deepEqual(parseMarkdown('Incluye:\n- a\n- b\n  sigue\n\n3. c\n\n4. d\n> e\n>\n> f'), [
    p('Incluye:'),
    { type: 'list', ordered: false, start: 1, items: [['a'], ['b\nsigue']] },
    { type: 'list', ordered: true, start: 3, items: [['c'], ['d']] },
    { type: 'quote', paragraphs: [['e'], ['f']] },
  ]);
});

test('solo las imágenes del sitio son figura; una externa queda como enlace', () => {
  assert.deepEqual(parseMarkdown('![Pie](/api/public/images/abc?w=9)\n![](/api/public/images/def)'), [
    { type: 'image', src: '/api/public/images/abc', caption: 'Pie' },
    { type: 'image', src: '/api/public/images/def', caption: '' },
  ]);
  assert.deepEqual(parseMarkdown('![Pie](https://a.mx/f.jpg)'), [
    p({ type: 'link', href: 'https://a.mx/f.jpg', children: ['Pie'] }),
  ]);
  for (const src of ['https://a.mx/f.jpg', 'http://a.mx/f.jpg', '/api/admin/x', '/api/public/images/../../admin', '/api/public/images/%2e%2e/x']) {
    for (const caption of ['Pie', '']) {
      assert.notEqual(parseMarkdown(`![${caption}](${src})`)[0].type, 'image', src);
    }
  }
});

test('YouTube y Drive solos en su renglón son video', () => {
  const videos = parseMarkdown([
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3',
    'https://youtube.com/shorts/dQw4w9WgXcQ',
    'https://drive.google.com/file/d/1234567890abcdefghijk/view?resourcekey=0-abc',
  ].join('\n'));
  assert.deepEqual(videos.map((b) => b.type === 'video' && [b.src, b.vertical]), [
    ['https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0', false],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0', false],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0', true],
    ['https://drive.google.com/file/d/1234567890abcdefghijk/preview?resourcekey=0-abc', false],
  ]);
  for (const line of ['Mira https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com.otro.mx/watch?v=dQw4w9WgXcQ', 'https://drive.google.com/drive/folders/1234567890abcdefghijk']) {
    assert.equal(parseMarkdown(line)[0].type, 'p', line);
  }
});
