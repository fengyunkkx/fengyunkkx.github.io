import { posts } from '../lib/posts';
export function GET() {
  return Response.json(
    posts.map(({ title, text, url, tags, date, access }) => ({ title, text, url, tags, date, access })),
  );
}
