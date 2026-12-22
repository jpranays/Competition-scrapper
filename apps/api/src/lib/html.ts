import * as cheerio from 'cheerio';

export interface ParsedPage {
  title: string | null;
  description: string | null;
  text: string;
  /** Candidate poster images, most likely first (og:image, then large inline images). */
  images: string[];
  links: { href: string; text: string }[];
  publishedAt: string | null;
}

/** Extract readable text, links and poster candidates from HTML. Scripts/styles are dropped. */
export function parseHtml(html: string, baseUrl: string): ParsedPage {
  const $ = cheerio.load(html);
  $('script, style, noscript, iframe, svg, template, form, nav, footer').remove();
  const abs = (href: string | undefined) => {
    if (!href) return null;
    try {
      const u = new URL(href, baseUrl);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
    } catch {
      return null;
    }
  };
  const meta = (name: string) => $(`meta[property="${name}"], meta[name="${name}"]`).attr('content')?.trim() || null;

  const images: string[] = [];
  for (const src of [meta('og:image'), meta('twitter:image')]) {
    const u = abs(src ?? undefined);
    if (u) images.push(u);
  }
  $('img').each((_, el) => {
    const $el = $(el);
    const w = Number($el.attr('width') ?? 0);
    const src = abs($el.attr('src') ?? $el.attr('data-src'));
    if (!src || /\.(svg|ico)(\?|$)/i.test(src) || /logo|icon|avatar|sprite/i.test(src)) return;
    if (w && w < 200) return;
    images.push(src);
  });

  const links: { href: string; text: string }[] = [];
  $('a[href]').each((_, el) => {
    const href = abs($(el).attr('href'));
    if (href) links.push({ href, text: $(el).text().replace(/\s+/g, ' ').trim().slice(0, 200) });
  });

  const main = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : $('body');
  main.find('br').replaceWith('\n');
  main.find('p, div, li, h1, h2, h3, h4, h5, h6, tr, a, td, th, section').each((_, el) => {
    $(el).append('\n');
  });
  const text = main
    .text()
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 50_000);

  return {
    title: meta('og:title') ?? ($('title').first().text().trim() || null),
    description: meta('og:description') ?? meta('description'),
    text,
    images: [...new Set(images)].slice(0, 8),
    links: links.slice(0, 500),
    publishedAt: meta('article:published_time') ?? $('time[datetime]').first().attr('datetime') ?? null,
  };
}
