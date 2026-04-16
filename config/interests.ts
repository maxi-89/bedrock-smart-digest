export interface Interest {
  name: string;
  label: string;
  feeds: string[];
  maxItems: number;
}

export const INTERESTS: Interest[] = [
  {
    name:     'tecnologia',
    label:    'Tecnología',
    feeds: [
      'https://news.google.com/rss/search?q=tecnologia&hl=es-419&gl=AR&ceid=AR:es-419',
      'https://feeds.feedburner.com/TechCrunch',
      'https://www.lanacion.com.ar/arc/outboundfeeds/rss/categoria/tecnologia/',
    ],
    maxItems: 5,
  },
  {
    name:     'inteligencia_artificial',
    label:    'Inteligencia Artificial',
    feeds: [
      'https://news.google.com/rss/search?q=inteligencia+artificial&hl=es-419&gl=AR&ceid=AR:es-419',
      'https://venturebeat.com/category/ai/feed/',
    ],
    maxItems: 5,
  },
  {
    name:     'pymes',
    label:    'PyMEs',
    feeds: [
      'https://news.google.com/rss/search?q=pymes+argentina&hl=es-419&gl=AR&ceid=AR:es-419',
      'https://www.cronista.com/rss/pymes.xml',
    ],
    maxItems: 5,
  },
  {
    name:     'negocios_digitales',
    label:    'Negocios Digitales',
    feeds: [
      'https://news.google.com/rss/search?q=negocios+digitales+ecommerce+argentina&hl=es-419&gl=AR&ceid=AR:es-419',
    ],
    maxItems: 5,
  },
];
