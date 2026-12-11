import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage, fetchStorySummary } from '../api.ts'
import { useLanguage } from '../language.ts'
import type { Article } from '../types.ts'

type Playback = 'idle' | 'preparing' | 'playing' | 'paused'

interface AudioBriefingProps {
  articles: Article[]
  feed?: boolean
}

export default function AudioBriefing(props: AudioBriefingProps) {
  return <AudioPlayer key={JSON.stringify(props.articles)} {...props} />
}

function AudioPlayer({ articles, feed = false }: AudioBriefingProps) {
  const { t } = useLanguage()
  const [playback, setPlayback] = useState<Playback>('idle')
  const [error, setError] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [short, setShort] = useState(false)
  const [index, setIndex] = useState(0)
  const generation = useRef(0)
  const controller = useRef<AbortController | null>(null)
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null)

  const cancel = useCallback(() => {
    generation.current++
    controller.current?.abort()
    utteranceRef.current = null
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [])

  useEffect(() => {
    if ('speechSynthesis' in window) window.speechSynthesis.getVoices()
    return cancel
  }, [cancel])

  function stop() {
    cancel()
    setPlayback('idle')
  }

  async function play() {
    if (articles.length === 0 || playback !== 'idle') return
    if (!('speechSynthesis' in window)) {
      setError(t('audioUnsupported'))
      return
    }
    const run = ++generation.current
    const abort = new AbortController()
    controller.current = abort
    setError(null)
    setUnavailable(false)
    setShort(false)
    setIndex(0)
    setPlayback('preparing')
    let words = 0

    try {
      const localVoice = () => window.speechSynthesis.getVoices()
        .find((item) => item.localService && item.lang.toLowerCase().startsWith('en'))
      let voice = localVoice()
      if (!voice) {
        voice = await new Promise<SpeechSynthesisVoice | undefined>((resolve) => {
          const finish = () => {
            window.clearTimeout(timer)
            window.speechSynthesis.removeEventListener('voiceschanged', changed)
            abort.signal.removeEventListener('abort', finish)
            resolve(localVoice())
          }
          const changed = () => { if (localVoice()) finish() }
          const timer = window.setTimeout(finish, 2000)
          window.speechSynthesis.addEventListener('voiceschanged', changed)
          abort.signal.addEventListener('abort', finish, { once: true })
        })
      }
      if (run !== generation.current) return
      if (!voice) {
        setPlayback('idle')
        setError(t('audioNoVoice'))
        return
      }
      const selectedVoice = voice
      window.speechSynthesis.cancel()
      window.speechSynthesis.resume()

      async function readNext(position: number): Promise<void> {
        if (run !== generation.current) return
        if (position === articles.length) {
          utteranceRef.current = null
          setPlayback('idle')
          if (!feed && words < 390) setShort(true)
          return
        }
        setIndex(position)
        setPlayback('preparing')
        let story = articles[position]
        try {
          story = await fetchStorySummary(story.url, abort.signal)
          if (!story.context) setUnavailable(true)
        } catch {
          if (run !== generation.current) return
          setUnavailable(true)
        }
        if (run !== generation.current) return
        const text = `${story.title}. ${story.context || ''}`
        words += text.trim().split(/\s+/).length
        const utterance = new SpeechSynthesisUtterance(`Story ${position + 1} of ${articles.length}. ${text}`)
        utterance.voice = selectedVoice
        utterance.lang = selectedVoice.lang
        utterance.rate = 1
        utterance.onend = () => { void readNext(position + 1).catch(fail) }
        utterance.onerror = (event) => {
          if (run !== generation.current) return
          cancel()
          setPlayback('idle')
          setError(`${t('audioFailed')} ${event.error}.`)
        }
        utteranceRef.current = utterance
        setPlayback('playing')
        window.speechSynthesis.speak(utterance)
      }

      function fail(reason: unknown) {
        if (run !== generation.current) return
        cancel()
        setPlayback('idle')
        setError(`${t('audioFailed')} ${errorMessage(reason)}`)
      }

      await readNext(0)
    } catch (reason) {
      if (run === generation.current) {
        cancel()
        setPlayback('idle')
        setError(`${t('audioFailed')} ${errorMessage(reason)}`)
      }
    }
  }

  return (
    <div className="audio-briefing">
      {!feed && <h2>{t('listenBriefing')}</h2>}
      {!feed && <p className="field-help">{t('audioDescription')}</p>}
      <div className="audio-controls">
        {playback === 'idle' && <button className="button button-small" type="button" disabled={!articles.length} onClick={() => void play()}>▶ {t(feed ? 'listenAll' : 'listen')}</button>}
        {playback === 'playing' && <button className="button button-small" type="button" onClick={() => { window.speechSynthesis.pause(); setPlayback('paused') }}>{t('pauseAudio')}</button>}
        {playback === 'paused' && <button className="button button-small" type="button" onClick={() => { window.speechSynthesis.resume(); setPlayback('playing') }}>{t('resumeAudio')}</button>}
        {playback !== 'idle' && <button className="button button-ghost button-small" type="button" onClick={stop}>{t('stopAudio')}</button>}
        <span className="field-help" role="status">
          {playback === 'idle' ? (feed ? t('audioFeedDescription') : '') : `${playback === 'preparing' ? t('preparingAudio') : playback === 'paused' ? t('audioPaused') : t('audioPlaying')} · ${t('story')} ${index + 1} ${t('of')} ${articles.length}`}
        </span>
      </div>
      {playback !== 'idle' && <p className="field-help">{articles[index]?.title}</p>}
      {unavailable && <p className="field-help" role="status">{t('audioSummaryWarning')}</p>}
      {short && <p className="field-help" role="status">{t('audioShortWarning')}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
