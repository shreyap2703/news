import { useLanguage } from '../language.ts'

/** A button that floats above the stories when newer ones have arrived; the page swaps them in only when clicked. */
export default function NewStoriesNotice({ onShow }: { onShow: () => void }) {
  const { t } = useLanguage()
  const show = () => {
    onShow()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return (
    <div className="new-stories" role="status">
      <button type="button" className="button button-small new-stories-button" onClick={show}>
        <span aria-hidden="true">↑ </span>
        {t('newStories')}
      </button>
    </div>
  )
}
