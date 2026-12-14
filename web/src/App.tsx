import { Navigate, Route, Routes } from 'react-router'
import NavBar from './components/NavBar.tsx'
import AccountDeletedPage from './pages/AccountDeletedPage.tsx'
import AuthPage from './pages/AuthPage.tsx'
import BriefingPage, { BriefingPreviewPage } from './pages/BriefingPage.tsx'
import NewsPage from './pages/NewsPage.tsx'
import { ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordResetPages.tsx'
import ProfilePage from './pages/ProfilePage.tsx'
import RecommendationsPage from './pages/RecommendationsPage.tsx'
import SavedStoriesPage from './pages/SavedStoriesPage.tsx'
import SharedStoryPage from './pages/SharedStoryPage.tsx'
import ReadStoryPage from './pages/ReadStoryPage.tsx'
import TrendingPage from './pages/TrendingPage.tsx'
import SettingsPage from './pages/SettingsPage.tsx'
import WelcomePage from './pages/WelcomePage.tsx'

export default function App() {
  return (
    <>
      <NavBar />
      <Routes>
        <Route index element={<NewsPage />} />
        <Route path="trending" element={<TrendingPage />} />
        <Route path="near-me" element={<Navigate to="/recommendations?view=near-me" replace />} />
        <Route path="recommendations" element={<RecommendationsPage />} />
        {/* Keys give each form fresh state when switching between log in and sign up. */}
        <Route path="login" element={<AuthPage key="login" mode="login" />} />
        <Route path="signup" element={<AuthPage key="signup" mode="signup" />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="account-deleted" element={<AccountDeletedPage />} />
        <Route path="briefing" element={<BriefingPage />} />
        <Route path="briefing/preview" element={<BriefingPreviewPage />} />
        <Route path="saved" element={<SavedStoriesPage />} />
        <Route path="story" element={<SharedStoryPage />} />
        <Route path="read" element={<ReadStoryPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="welcome" element={<WelcomePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}
