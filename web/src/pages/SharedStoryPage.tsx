import { Link, useSearchParams } from 'react-router'
import StoryCarousel from '../components/StoryCarousel.tsx'
import { Alert } from '../components/Status.tsx'

export default function SharedStoryPage() {
  const [params] = useSearchParams()
  const title = params.get('title')?.trim() ?? ''
  const source = params.get('source')?.trim() ?? ''
  const context = params.get('context')?.trim() ?? ''
  const rawUrl = params.get('url') ?? ''
  const rawImage = params.get('image') ?? ''
  const published = params.get('published') ?? ''
  const language = params.get('language') ?? ''
  let url: URL | null = null
  let image: URL | null = null
  try {
    const parsed = new URL(rawUrl)
    if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) url = parsed
  } catch {
    url = null
  }
  try {
    const parsed = new URL(rawImage)
    if (rawImage.length <= 4096 && ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) image = parsed
  } catch {
    image = null
  }

  return (
    <main className="shared-story-page">
      <h1 className="page-title">Shared story</h1>
      {url && title && title.length <= 500 && source.length <= 200 && context.length <= 4000 &&
        rawUrl.length <= 4096 && published.length <= 64 && language.length <= 32 ? (
          <>
            <p className="caption">Story details were supplied by the person who shared this link.</p>
            {!context && <p className="caption">No summary was included with this story.</p>}
            <StoryCarousel snapshot articles={[{ title, source, published, language, context, url: url.href, imageUrl: image?.href }]} />
            <p className="caption">Ask AI is available when this story is still in the server’s recent news cache.</p>
          </>
        ) : <Alert kind="error">This story link is invalid or incomplete.</Alert>}
      <Link to="/" className="button button-ghost">Explore The Daily Pulse</Link>
    </main>
  )
}
