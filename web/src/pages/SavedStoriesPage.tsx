import AccountPage from '../components/AccountPage.tsx'
import ProfileSavedStories from '../components/ProfileSavedStories.tsx'

export default function SavedStoriesPage() {
  return (
    <AccountPage title="Watch Later">
      {(user) => <ProfileSavedStories key={user.id} userId={user.id} />}
    </AccountPage>
  )
}
