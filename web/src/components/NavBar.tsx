import { useEffect, useId, useRef, useState, type MouseEvent } from 'react'
import { Link, NavLink, matchPath, useLocation, useNavigate } from 'react-router'
import { displayName, useAuth } from '../auth.ts'
import { BRIEFING_SETTINGS_ID, useBriefingMenu } from '../briefingMenu.ts'
import { searchFrom } from '../filters.ts'
import { useLanguage } from '../language.ts'
import { addRecentSearch, isSearchHistoryKey, loadSearchHistory, saveSearchHistory } from '../searchHistory.ts'
import NavLanguage from './NavLanguage.tsx'
import NavTheme from './NavTheme.tsx'
import ProfileMenu from './ProfileMenu.tsx'

/** The log in and sign up forms have nothing to search, so the search bar is hidden there. */
const PAGES_WITHOUT_SEARCH = ['/login', '/signup']

export default function NavBar() {
  const { loading, user, profile } = useAuth()
  const { t } = useLanguage()
  const location = useLocation()
  const { pathname } = location
  const navigate = useNavigate()
  const name = user ? displayName(user, profile) : ''
  const showSearch = !PAGES_WITHOUT_SEARCH.some((path) => matchPath(path, pathname))
  // The menu button (which phones show) opens the briefing settings of the page, on pages that have them.
  const {
    open: menuOpen,
    setOpen: setMenuOpen,
    buttonRef: menuButtonRef,
    available: showMenuButton,
  } = useBriefingMenu()
  const [searchValue, setSearchValue] = useState(() => searchFrom(location.state))
  const [searchPage, setSearchPage] = useState(pathname)
  const [scrolled, setScrolled] = useState(false)
  const [history, setHistory] = useState(() => loadSearchHistory())
  const [historyOpen, setHistoryOpen] = useState(false)
  const historyId = useId()
  const searchRef = useRef<HTMLInputElement>(null)
  const matchingSearches = history.entries.filter((entry) => entry.toLocaleLowerCase().includes(searchValue.trim().toLocaleLowerCase()))
  const showHistory = historyOpen && (matchingSearches.length > 0 || history.error)

  // The box shows the search on screen: it empties when another page opens, and shows the search that brought the
  // reader to the headlines page from another page.
  if (pathname !== searchPage) {
    setSearchPage(pathname)
    setSearchValue(searchFrom(location.state))
  }

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 12)
    handleScroll()
    window.addEventListener('scroll', handleScroll)
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    const clearSearch = () => setSearchValue('')
    window.addEventListener('news-search-cleared', clearSearch)
    return () => window.removeEventListener('news-search-cleared', clearSearch)
  }, [])

  useEffect(() => {
    const syncHistory = (event: StorageEvent) => {
      if (isSearchHistoryKey(event.key)) {
        setHistory(loadSearchHistory())
      }
    }
    window.addEventListener('storage', syncHistory)
    return () => window.removeEventListener('storage', syncHistory)
  }, [])

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || menuOpen) return
      const target = event.target
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="dialog"], dialog')) return
      if (!searchRef.current || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return
      event.preventDefault()
      searchRef.current.focus()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [menuOpen])

  const updateHistory = (entries: string[]) => {
    if (saveSearchHistory(entries)) {
      setHistory({ entries, error: false })
      return true
    }
    setHistory((previous) => ({ ...previous, error: true }))
    return false
  }

  const handleSearch = (query: string) => {
    const trimmed = query.trim()
    setSearchValue(trimmed)
    const saved = !trimmed || updateHistory(addRecentSearch(history.entries, trimmed))
    setHistoryOpen(!saved)
    if (pathname === '/') {
      window.dispatchEvent(new CustomEvent('news-search', { detail: trimmed }))
    } else if (trimmed) {
      // Searches cover every section, so other pages show the results on the headlines page.
      navigate('/', { state: { search: trimmed } })
    }
  }

  const handleHome = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    setSearchValue('')
    if (pathname === '/') {
      window.dispatchEvent(new CustomEvent('news-search', { detail: '' }))
    }
  }

  return (
    // While the briefing menu is open, the bar sits behind its backdrop and is out of reach of the keyboard.
    <header className={`navbar ${scrolled ? 'is-scrolled' : ''}`} inert={menuOpen}>
      <nav className="navbar-links" aria-label="Main">
        <NavLink to="/" end className="navbar-link" onClick={handleHome}>
          {t('home')}
        </NavLink>
        <NavLink to="/trending" className="navbar-link">
          {t('trending')}
        </NavLink>
        <NavLink to="/recommendations" className="navbar-link">
          {t('forYou')}
        </NavLink>
      </nav>

      <div className="navbar-brand-wrap">
        <Link to="/" className="navbar-brand" onClick={handleHome}>
          <span className="navbar-logo" aria-hidden="true">
            🌍
          </span>
          <span className="navbar-brand-name">The Daily Pulse</span>
        </Link>
      </div>

      <div className="navbar-actions">
        {showSearch && (
          <form className="navbar-search" role="search" onSubmit={(event) => { event.preventDefault(); handleSearch(searchValue) }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setHistoryOpen(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && showHistory) {
                event.stopPropagation()
                setHistoryOpen(false)
                searchRef.current?.focus()
              }
            }}>
            {showMenuButton && (
              <button
                ref={menuButtonRef}
                type="button"
                className="navbar-menu"
                aria-label={t('settings')}
                aria-controls={BRIEFING_SETTINGS_ID}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(!menuOpen)}
              >
                <span aria-hidden="true" />
                <span aria-hidden="true" />
                <span aria-hidden="true" />
              </button>
            )}
            <div className="navbar-search-field">
              <svg className="navbar-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m15.5 15.5 4.5 4.5" />
              </svg>
              <input
                ref={searchRef}
                type="search"
                enterKeyHint="search"
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                onFocus={() => setHistoryOpen(true)}
                onClick={() => setHistoryOpen(true)}
                placeholder={t('search')}
                aria-label={t('searchNews')}
                aria-controls={showHistory ? historyId : undefined}
                autoComplete="off"
              />
              {showHistory && (
                <div id={historyId} className="search-history" aria-label={t('recentSearches')}>
                  {matchingSearches.length > 0 && (
                    <>
                      <div className="search-history-header">
                        <span>{t('recentSearches')}</span>
                        <button type="button" onClick={() => {
                          if (updateHistory([])) setHistoryOpen(false)
                          searchRef.current?.focus()
                        }}>{t('clearSearchHistory')}</button>
                      </div>
                      <ul className="search-history-list">
                        {matchingSearches.map((entry) => (
                          <li key={entry}>
                            <button type="button" className="search-history-query" onClick={() => handleSearch(entry)}>
                              <span aria-hidden="true">◷</span><span>{entry}</span>
                            </button>
                            <button type="button" className="search-history-remove"
                              aria-label={t('removeRecentSearch').replace('{query}', entry)}
                              onClick={() => {
                                updateHistory(history.entries.filter((item) => item !== entry))
                                searchRef.current?.focus()
                              }}>×</button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {history.error && <p className="search-history-error" role="alert">{t('searchHistoryError')}</p>}
                </div>
              )}
            </div>
          </form>
        )}

        {/* Nothing is shown while the saved session is restored, so the buttons do not flicker. */}
        <div className="navbar-account">
          <NavLanguage />
          <NavTheme />
          {!loading && (
            user ? (
              <ProfileMenu name={name} email={user.email ?? ''} />
            ) : (
              <>
                <ProfileMenu guest />
                <NavLink to="/signup" className="button button-small navbar-auth-link">
                  {t('loginSignup')}
                </NavLink>
              </>
            )
          )}
        </div>
      </div>
    </header>
  )
}
