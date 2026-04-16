import { DynamoDBClient, GetItemCommand, PutItemCommand } from '@aws-sdk/client-dynamodb';
import Parser from 'rss-parser';

const parser = new Parser({ timeout: 10_000 });
const ddb = new DynamoDBClient({});
const TABLE_NAME = process.env.DEDUPE_TABLE!;

interface Interest {
  name: string;
  label: string;
  feeds: string[];
  maxItems: number;
}

interface Article {
  title: string;
  url: string;
  content: string;
  publishedAt: string;
}

export const handler = async (event: Interest): Promise<{
  name: string;
  label: string;
  maxItems: number;
  candidates: Article[];
}> => {
  const { name, label, feeds, maxItems } = event;
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const ttl48h = Math.floor(Date.now() / 1000) + 48 * 60 * 60;

  const allArticles: Article[] = [];
  const results = await Promise.allSettled(feeds.map((url) => parser.parseURL(url)));

  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const item of result.value.items) {
      if (!item.link || !item.title) continue;
      const pubDate = item.pubDate ? new Date(item.pubDate) : new Date();
      if (pubDate < oneDayAgo) continue;
      allArticles.push({
        title:       item.title.trim(),
        url:         item.link,
        content:     (item.contentSnippet ?? item.summary ?? '').slice(0, 500),
        publishedAt: pubDate.toISOString(),
      });
    }
  }

  const seenUrls = new Set<string>();
  const sorted = allArticles
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
    .filter((a) => {
      if (seenUrls.has(a.url)) return false;
      seenUrls.add(a.url);
      return true;
    });

  const candidates: Article[] = [];
  const limit = maxItems * 3;

  for (const article of sorted) {
    if (candidates.length >= limit) break;
    const { Item } = await ddb.send(new GetItemCommand({
      TableName: TABLE_NAME,
      Key: { url: { S: article.url } },
    }));
    if (!Item) {
      await ddb.send(new PutItemCommand({
        TableName: TABLE_NAME,
        Item: {
          url:      { S: article.url },
          interest: { S: name },
          ttl:      { N: ttl48h.toString() },
        },
      }));
      candidates.push(article);
    }
  }

  console.log(`[${name}] raw: ${allArticles.length} | candidates: ${candidates.length}`);
  return { name, label, maxItems, candidates };
};
