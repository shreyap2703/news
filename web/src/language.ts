import { createContext, useContext } from 'react'

export type AppLanguage = 'en' | 'hi' | 'te'

const translations = {
  home: ['Home', 'होम', 'హోమ్'],
  forYou: ['For you', 'आपके लिए', 'మీ కోసం'],
  listenAll: ['Listen to all stories', 'सभी खबरें सुनें', 'అన్ని వార్తలు వినండి'],
  listenBriefing: ['Listen to your briefing', 'अपना ब्रीफिंग सुनें', 'మీ బ్రీఫింగ్ వినండి'],
  listen: ['Listen', 'सुनें', 'వినండి'],
  pauseAudio: ['Pause', 'रोकें', 'పాజ్'],
  resumeAudio: ['Resume', 'जारी रखें', 'కొనసాగించండి'],
  stopAudio: ['Stop', 'बंद करें', 'ఆపండి'],
  preparingAudio: ['Preparing audio', 'ऑडियो तैयार हो रहा है', 'ఆడియో సిద్ధమవుతోంది'],
  audioPaused: ['Paused', 'रुका हुआ', 'పాజ్ చేయబడింది'],
  audioPlaying: ['Playing', 'चल रहा है', 'ప్లే అవుతోంది'],
  audioDescription: ['Your device reads these stories aloud. The length depends on the available summaries.', 'आपका डिवाइस ये खबरें पढ़ता है। अवधि उपलब्ध सारांशों पर निर्भर है।', 'మీ పరికరం ఈ వార్తలను చదువుతుంది. నిడివి అందుబాటులో ఉన్న సారాంశాలపై ఆధారపడి ఉంటుంది.'],
  audioFeedDescription: ['English device voice · Reads this feed in order', 'डिवाइस की अंग्रेज़ी आवाज़ · खबरें क्रम से पढ़ता है', 'పరికరంలోని ఆంగ్ల స్వరం · ఈ ఫీడ్‌ను వరుసగా చదువుతుంది'],
  audioUnsupported: ['Audio playback is not supported in this browser.', 'इस ब्राउज़र में ऑडियो प्लेबैक उपलब्ध नहीं है।', 'ఈ బ్రౌజర్‌లో ఆడియో ప్లేబ్యాక్ అందుబాటులో లేదు.'],
  audioNoVoice: ['No English device voice is available. Install a device voice and try again.', 'डिवाइस पर अंग्रेज़ी आवाज़ उपलब्ध नहीं है। आवाज़ इंस्टॉल करके फिर कोशिश करें।', 'పరికరంలో ఆంగ్ల స్వరం లేదు. స్వరాన్ని ఇన్‌స్టాల్ చేసి మళ్లీ ప్రయత్నించండి.'],
  audioFailed: ['Audio playback failed:', 'ऑडियो नहीं चल सका:', 'ఆడియో ప్లేబ్యాక్ విఫలమైంది:'],
  audioSummaryWarning: ['Some summaries are unavailable; available story text or headlines will be read instead.', 'कुछ सारांश उपलब्ध नहीं हैं; उनकी जगह उपलब्ध खबर का पाठ या सुर्खियाँ पढ़ी जाएँगी।', 'కొన్ని సారాంశాలు లేవు; బదులుగా అందుబాటులో ఉన్న వార్త లేదా శీర్షిక చదవబడుతుంది.'],
  audioShortWarning: ['There is not enough summary text for a 3–5 minute edition; this briefing was shorter.', '3–5 मिनट के लिए पर्याप्त सारांश नहीं हैं; यह ब्रीफिंग छोटी थी।', '3–5 నిమిషాలకు సరిపడా సారాంశం లేదు; ఈ బ్రీఫింగ్ తక్కువ నిడివితో ఉంది.'],
  moreLikeThis: ['More like this', 'ऐसी और खबरें', 'ఇలాంటి వార్తలు మరిన్ని'],
  lessLikeThis: ['Less like this', 'ऐसी कम खबरें', 'ఇలాంటి వార్తలు తక్కువగా'],
  storyTimeline: ['Story timeline', 'खबर की समयरेखा', 'వార్త కాలక్రమం'],
  loginToPersonalize: ['Log in to personalize For you', 'अपने लिए खबरें चुनने के लिए लॉग इन करें', 'మీ కోసం వార్తలను ఎంచుకోవడానికి లాగిన్ అవ్వండి'],
  trending: ['Trending', 'चर्चित खबरें', 'ట్రెండింగ్'],
  nearMe: ['Near me', 'मेरे पास', 'నా దగ్గర'],
  nearMeTitle: ['What’s happening near me?', 'मेरे पास क्या हो रहा है?', 'నా దగ్గర ఏమి జరుగుతోంది?'],
  nearMeDescription: ['Enter a city to find recent stories that mention it. Results depend on available coverage.', 'अपने शहर की हाल की खबरें खोजें। नतीजे उपलब्ध खबरों पर निर्भर हैं।', 'ఇటీవలి వార్తల కోసం నగరాన్ని నమోదు చేయండి. ఫలితాలు అందుబాటులో ఉన్న వార్తలపై ఆధారపడి ఉంటాయి.'],
  cityLabel: ['City', 'शहर', 'నగరం'],
  cityPlaceholder: ['Enter a city', 'शहर दर्ज करें', 'నగరాన్ని నమోదు చేయండి'],
  useSavedCity: ['Use saved city', 'सहेजा गया शहर चुनें', 'సేవ్ చేసిన నగరాన్ని ఎంచుకోండి'],
  nearMeLoading: ['Finding local stories...', 'स्थानीय खबरें खोज रहे हैं...', 'స్థానిక వార్తలను వెతుకుతోంది...'],
  nearMeError: ['Could not load local stories:', 'स्थानीय खबरें लोड नहीं हो सकीं:', 'స్థానిక వార్తలను లోడ్ చేయలేకపోయాము:'],
  nearMeResults: ['Recent stories', 'हाल की खबरें', 'ఇటీవలి వార్తలు'],
  nearMeEmpty: ['No recent stories found for this city. Try another city.', 'इस शहर की हाल की खबरें नहीं मिलीं। दूसरा शहर चुनें।', 'ఈ నగరానికి ఇటీవలి వార్తలు లేవు. మరో నగరాన్ని ప్రయత్నించండి.'],
  trendingDescription: ['Recent stories reported across available publishers; not a measure of reader popularity.', 'उपलब्ध प्रकाशकों की हालिया खबरें; यह पाठकों की लोकप्रियता का माप नहीं है।', 'అందుబాటులో ఉన్న ప్రచురణకర్తల తాజా వార్తలు; ఇది పాఠకుల ఆదరణకు కొలమానం కాదు.'],
  trendingError: ['Could not load trending stories:', 'चर्चित खबरें लोड नहीं हो सकीं:', 'ట్రెండింగ్ వార్తలను లోడ్ చేయలేకపోయాము:'],
  trendingEmpty: ['No trending stories are available for this time window.', 'इस समय सीमा में कोई चर्चित खबर उपलब्ध नहीं है।', 'ఈ సమయ పరిధిలో ట్రెండింగ్ వార్తలు అందుబాటులో లేవు.'],
  login: ['Log in', 'लॉग इन', 'లాగిన్'],
  signup: ['Sign up', 'साइन अप', 'సైన్ అప్'],
  loginSignup: ['Login/SignUp', 'लॉग इन/साइन अप', 'లాగిన్/సైన్ అప్'],
  accountMenu: ['Account menu', 'अकाउंट मेनू', 'ఖాతా మెను'],
  language: ['Language', 'भाषा', 'భాష'],
  theme: ['Theme', 'थीम', 'థీమ్'],
  themeDark: ['Dark', 'डार्क', 'డార్క్'],
  themeLight: ['Light', 'लाइट', 'లైట్'],
  themeDevice: ['Match my device', 'डिवाइस के अनुसार', 'పరికరం ప్రకారం'],
  themeDarkHint: ['Cozy nights', 'आरामदायक रातें', 'హాయైన రాత్రులు'],
  themeLightHint: ['Fresh and bright', 'ताज़ा और उजला', 'తాజాగా, ప్రకాశంగా'],
  themeDeviceHint: ['Follows your device', 'डिवाइस के साथ बदलता है', 'పరికరాన్ని అనుసరిస్తుంది'],
  themeSaveError: ['Could not save theme:', 'थीम सहेजी नहीं जा सकी:', 'థీమ్‌ను సేవ్ చేయలేకపోయాము:'],
  search: ['Search', 'खोजें', 'వెతకండి'],
  searchTopics: ['Search topics...', 'विषय खोजें...', 'అంశాలను వెతకండి...'],
  searchNews: ['Search news topics', 'समाचार के विषय खोजें', 'వార్తల అంశాలను వెతకండి'],
  settings: ['Briefing settings', 'ब्रीफिंग सेटिंग्स', 'బ్రీఫింగ్ సెట్టింగ్‌లు'],
  closeSettings: ['Close briefing settings', 'ब्रीफिंग सेटिंग्स बंद करें', 'బ్రీఫింగ్ సెట్టింగ్‌లను మూసివేయండి'],
  yourBriefing: ['Your briefing', 'आपकी ब्रीफिंग', 'మీ బ్రీఫింగ్'],
  yourInterests: ['Your interests', 'आपकी रुचियाँ', 'మీ ఆసక్తులు'],
  newsSection: ['News section', 'समाचार अनुभाग', 'వార్తల విభాగం'],
  lookBack: ['Look back', 'समय सीमा', 'సమయ పరిధి'],
  headlines: ['Number of headlines', 'सुर्खियों की संख्या', 'వార్తల సంఖ్య'],
  refresh: ['Refresh headlines', 'सुर्खियाँ रीफ्रेश करें', 'వార్తలను రిఫ్రెష్ చేయండి'],
  refreshRecommendations: ['Refresh recommendations', 'सुझाव रीफ्रेश करें', 'సిఫార్సులను రిఫ్రెష్ చేయండి'],
  loadingSections: ['Loading sections...', 'अनुभाग लोड हो रहे हैं...', 'విభాగాలు లోడ్ అవుతున్నాయి...'],
  choose: ['Choose', 'चुनें', 'ఎంచుకోండి'],
  hours6: ['Last 6 hours', 'पिछले 6 घंटे', 'గత 6 గంటలు'],
  hours24: ['Last 24 hours', 'पिछले 24 घंटे', 'గత 24 గంటలు'],
  hours72: ['Last 3 days', 'पिछले 3 दिन', 'గత 3 రోజులు'],
  hours168: ['Last 7 days', 'पिछले 7 दिन', 'గత 7 రోజులు'],
  hours720: ['Last 30 days', 'पिछले 30 दिन', 'గత 30 రోజులు'],
  world: ['Top World News', 'दुनिया की प्रमुख खबरें', 'ప్రపంచ ముఖ్య వార్తలు'],
  india: ['India', 'भारत', 'భారతదేశం'],
  ipl: ['IPL', 'आईपीएल', 'ఐపీఎల్'],
  technology: ['AI & Technology', 'एआई और तकनीक', 'ఏఐ మరియు సాంకేతికత'],
  business: ['Business & Economy', 'व्यापार और अर्थव्यवस्था', 'వ్యాపారం మరియు ఆర్థిక వ్యవస్థ'],
  science: ['Science & Space', 'विज्ञान और अंतरिक्ष', 'విజ్ఞానం మరియు అంతరిక్షం'],
  politics: ['Politics & Geopolitics', 'राजनीति और भू-राजनीति', 'రాజకీయాలు మరియు భౌగోళిక రాజకీయాలు'],
  sports: ['Sports', 'खेल', 'క్రీడలు'],
  entertainment: ['Entertainment', 'मनोरंजन', 'వినోదం'],
  previous: ['← Previous', '← पिछला', '← మునుపటి'],
  next: ['Next →', 'अगला →', 'తదుపరి →'],
  story: ['Story', 'खबर', 'వార్త'],
  of: ['of', 'में से', 'లో'],
  openOriginal: ['Original article', 'मूल लेख', 'అసలు కథనం'],
  shareStory: ['Share story', 'खबर साझा करें', 'వార్తను పంచుకోండి'],
  preparingShare: ['Preparing story for sharing', 'खबर साझा करने की तैयारी हो रही है', 'వార్తను పంచుకోవడానికి సిద్ధం చేస్తోంది'],
  linkCopied: ['Link copied', 'लिंक कॉपी हो गया', 'లింక్ కాపీ చేయబడింది'],
  copyLinkFailed: ['Could not copy the link. Check clipboard permissions and try again.', 'लिंक कॉपी नहीं हो सका। क्लिपबोर्ड की अनुमति जाँचें और फिर कोशिश करें।', 'లింక్ కాపీ కాలేదు. క్లిప్‌బోర్డ్ అనుమతులను తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.'],
  shareTooLong: ['This story is too long to share as a link.', 'यह खबर लिंक के रूप में साझा करने के लिए बहुत लंबी है।', 'ఈ వార్తను లింక్‌గా పంచుకోవడానికి చాలా పొడవుగా ఉంది.'],
  readingCoverage: ['Reading this story’s coverage from several outlets…', 'कई स्रोतों से इस खबर की जानकारी पढ़ रहे हैं…', 'అనేక మూలాల నుంచి ఈ వార్తను చదువుతోంది…'],
  translating: ['Translating story…', 'खबर का अनुवाद हो रहा है…', 'వార్తను అనువదిస్తోంది…'],
  translationFailed: ['Could not translate this story.', 'इस खबर का अनुवाद नहीं हो सका।', 'ఈ వార్తను అనువదించలేకపోయాము.'],
  retry: ['Try again', 'फिर से कोशिश करें', 'మళ్లీ ప్రయత్నించండి'],
  aiTranslated: ['AI translation; the original article may be in English.', 'एआई अनुवाद; मूल लेख अंग्रेज़ी में हो सकता है।', 'ఏఐ అనువాదం; అసలు కథనం ఆంగ్లంలో ఉండవచ్చు.'],
  gathering: ['Gathering recent headlines...', 'ताज़ा खबरें जुटाई जा रही हैं...', 'తాజా వార్తలను సేకరిస్తోంది...'],
  latest: ['latest headlines', 'ताज़ा खबरें', 'తాజా వార్తలు'],
  latestOn: ['Latest headlines on', 'ताज़ा खबरें:', 'తాజా వార్తలు:'],
  categoryError: ['Could not load news sections:', 'समाचार अनुभाग लोड नहीं हो सके:', 'వార్తల విభాగాలను లోడ్ చేయలేకపోయాము:'],
  newsError: ['Could not retrieve headlines right now:', 'अभी खबरें प्राप्त नहीं हो सकीं:', 'ప్రస్తుతం వార్తలను పొందలేకపోయాము:'],
  backup: ['Using backup headlines while the public news feed recovers.', 'समाचार फ़ीड ठीक होने तक बैकअप खबरें दिखाई जा रही हैं।', 'వార్తల ఫీడ్ తిరిగి అందుబాటులోకి వచ్చే వరకు బ్యాకప్ వార్తలను చూపిస్తున్నాము.'],
  noSearch: ['No live headlines were found for this search, or the news sources are unavailable. Try again or choose a longer time window.', 'इस खोज के लिए कोई ताज़ा खबर नहीं मिली या समाचार स्रोत उपलब्ध नहीं हैं। फिर कोशिश करें या लंबी समय सीमा चुनें।', 'ఈ శోధనకు తాజా వార్తలు కనబడలేదు లేదా వార్తల మూలాలు అందుబాటులో లేవు. మళ్లీ ప్రయత్నించండి లేదా ఎక్కువ సమయ పరిధిని ఎంచుకోండి.'],
  noSection: ['No live headlines are available for this section. Try again or choose a longer time window.', 'इस अनुभाग में अभी कोई ताज़ा खबर नहीं है। फिर कोशिश करें या लंबी समय सीमा चुनें।', 'ఈ విభాగంలో ప్రస్తుతం తాజా వార్తలు లేవు. మళ్లీ ప్రయత్నించండి లేదా ఎక్కువ సమయ పరిధిని ఎంచుకోండి.'],
  noHeadlines: ['No headlines were returned for this filter. Try a longer time window.', 'इस फ़िल्टर के लिए कोई खबर नहीं मिली। लंबी समय सीमा चुनें।', 'ఈ ఫిల్టర్‌కు వార్తలు కనబడలేదు. ఎక్కువ సమయ పరిధిని ఎంచుకోండి.'],
} as const

export type MessageKey = keyof typeof translations

export function translate(language: AppLanguage, key: MessageKey): string {
  return translations[key][language === 'en' ? 0 : language === 'hi' ? 1 : 2]
}

const categoryKeys: Record<string, MessageKey> = {
  world: 'world', india: 'india', ipl: 'ipl', 'ai-technology': 'technology', 'business-economy': 'business',
  'science-space': 'science', 'politics-geopolitics': 'politics', sports: 'sports', entertainment: 'entertainment',
}

export function categoryLabel(language: AppLanguage, id: string, fallback: string): string {
  const key = categoryKeys[id]
  return key ? translate(language, key) : fallback
}

export interface LanguageContextValue {
  language: AppLanguage
  setLanguage: (language: AppLanguage) => void
  t: (key: MessageKey) => string
}

export const LanguageContext = createContext<LanguageContextValue | null>(null)

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext)
  if (!context) throw new Error('LanguageProvider is missing.')
  return context
}
