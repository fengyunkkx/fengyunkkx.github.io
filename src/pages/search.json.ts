import { posts } from '../lib/posts';
export function GET() {
  return Response.json(
    posts.map(({ title, text, url, tags, date }) => ({ title, text, url, tags, date })),
  );
}
