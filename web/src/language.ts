import { createContext, useContext } from 'react'

export type AppLanguage = 'en' | 'hi' | 'te'

const translations = {
  home: ['Home', 'होम', 'హోమ్'],
  forYou: ['For you', 'आपके लिए', 'మీ కోసం'],
  trending: ['Trending', 'चर्चित खबरें', 'ట్రెండింగ్'],
  trendingDescription: ['Recent stories reported across available publishers; not a measure of reader popularity.', 'उपलब्ध प्रकाशकों की हालिया खबरें; यह पाठकों की लोकप्रियता का माप नहीं है।', 'అందుబాటులో ఉన్న ప్రచురణకర్తల తాజా వార్తలు; ఇది పాఠకుల ఆదరణకు కొలమానం కాదు.'],
  trendingError: ['Could not load trending stories:', 'चर्चित खबरें लोड नहीं हो सकीं:', 'ట్రెండింగ్ వార్తలను లోడ్ చేయలేకపోయాము:'],
  trendingEmpty: ['No trending stories are available for this time window.', 'इस समय सीमा में कोई चर्चित खबर उपलब्ध नहीं है।', 'ఈ సమయ పరిధిలో ట్రెండింగ్ వార్తలు అందుబాటులో లేవు.'],
  login: ['Log in', 'लॉग इन', 'లాగిన్'],
  signup: ['Sign up', 'साइन अप', 'సైన్ అప్'],
  loginSignup: ['Login/SignUp', 'लॉग इन/साइन अप', 'లాగిన్/సైన్ అప్'],
  accountMenu: ['Account menu', 'अकाउंट मेनू', 'ఖాతా మెను'],
  // The log in and sign-up pages. The page fills in {email} and {count}.
  loginIntro: ['Welcome back. Log in to your Daily Pulse account.', 'आपका फिर से स्वागत है। अपने Daily Pulse अकाउंट में लॉग इन करें।', 'మళ్లీ స్వాగతం. మీ Daily Pulse ఖాతాలోకి లాగిన్ అవ్వండి.'],
  loggingIn: ['Logging in...', 'लॉग इन हो रहा है...', 'లాగిన్ అవుతోంది...'],
  noAccount: ["Don't have an account?", 'अकाउंट नहीं है?', 'ఖాతా లేదా?'],
  createAccount: ['Create your account', 'अपना अकाउंट बनाएँ', 'మీ ఖాతాను సృష్టించండి'],
  signupIntro: ['Sign up to save your Daily Pulse profile. Headlines stay free to read without an account.', 'अपनी Daily Pulse प्रोफ़ाइल सहेजने के लिए साइन अप करें। खबरें बिना अकाउंट के भी मुफ़्त में पढ़ी जा सकती हैं।', 'మీ Daily Pulse ప్రొఫైల్‌ను సేవ్ చేయడానికి సైన్ అప్ చేయండి. ఖాతా లేకుండా కూడా వార్తలను ఉచితంగా చదవవచ్చు.'],
  creatingAccount: ['Creating your account...', 'आपका अकाउंट बनाया जा रहा है...', 'మీ ఖాతాను సృష్టిస్తోంది...'],
  haveAccount: ['Already have an account?', 'पहले से अकाउंट है?', 'ఇప్పటికే ఖాతా ఉందా?'],
  fullName: ['Full name', 'पूरा नाम', 'పూర్తి పేరు'],
  email: ['Email', 'ईमेल', 'ఇమెయిల్'],
  password: ['Password', 'पासवर्ड', 'పాస్‌వర్డ్'],
  passwordHint: ['At least {count} characters.', 'कम से कम {count} अक्षर।', 'కనీసం {count} అక్షరాలు.'],
  checkingSession: ['Checking your session...', 'आपका सेशन जाँचा जा रहा है...', 'మీ సెషన్‌ను తనిఖీ చేస్తోంది...'],
  checkEmail: ['Check {email} for a confirmation link. Open it to activate your account.', 'हमने {email} पर पुष्टि लिंक भेजा है। अपना अकाउंट सक्रिय करने के लिए उसे खोलें।', 'మేము {email} కు నిర్ధారణ లింక్ పంపాము. మీ ఖాతాను యాక్టివేట్ చేయడానికి దాన్ని తెరవండి.'],
  noEmailYet: ['If the email hasn’t arrived, check your spam folder or request another link.', 'अगर ईमेल नहीं आया है, तो अपना स्पैम फ़ोल्डर देखें या नया लिंक मँगवाएँ।', 'ఇమెయిల్ రాకపోతే, మీ స్పామ్ ఫోల్డర్‌ను చూడండి లేదా మరో లింక్‌ను పంపమని అడగండి.'],
  linkResent: ['If confirmation is needed, another link has been requested.', 'अगर पुष्टि ज़रूरी है, तो नया लिंक भेजने का अनुरोध कर दिया गया है।', 'నిర్ధారణ అవసరమైతే, మరో లింక్‌ను పంపమని అభ్యర్థించాము.'],
  resendFailed: ['Could not resend the confirmation:', 'पुष्टि ईमेल दोबारा नहीं भेजा जा सका:', 'నిర్ధారణ ఇమెయిల్‌ను మళ్లీ పంపలేకపోయాము:'],
  sending: ['Sending...', 'भेजा जा रहा है...', 'పంపుతోంది...'],
  resendConfirmation: ['Resend confirmation email', 'पुष्टि ईमेल दोबारा भेजें', 'నిర్ధారణ ఇమెయిల్‌ను మళ్లీ పంపండి'],
  goToLogin: ['Go to log in', 'लॉग इन पर जाएँ', 'లాగిన్‌కు వెళ్లండి'],
  fieldRequired: ['Please fill out this field.', 'कृपया यह फ़ील्ड भरें।', 'దయచేసి ఈ ఫీల్డ్‌ను నింపండి.'],
  emailInvalid: ['Please enter a valid email address.', 'कृपया सही ईमेल पता लिखें।', 'దయచేసి సరైన ఇమెయిల్ చిరునామాను నమోదు చేయండి.'],
  passwordTooShort: ['Use at least {count} characters.', 'कम से कम {count} अक्षरों का इस्तेमाल करें।', 'కనీసం {count} అక్షరాలను ఉపయోగించండి.'],
  // Supabase's answers; the English repeats Supabase's own wording.
  invalidCredentials: ['Invalid login credentials', 'ईमेल या पासवर्ड गलत है।', 'ఇమెయిల్ లేదా పాస్‌వర్డ్ తప్పుగా ఉంది.'],
  emailNotConfirmed: ['Email not confirmed', 'ईमेल की पुष्टि अभी नहीं हुई है।', 'ఇమెయిల్ ఇంకా నిర్ధారించబడలేదు.'],
  userExists: ['User already registered', 'इस ईमेल से पहले ही अकाउंट बना हुआ है।', 'ఈ ఇమెయిల్‌తో ఇప్పటికే ఖాతా ఉంది.'],
  emailRateLimit: ['Email rate limit exceeded', 'ईमेल भेजने की सीमा पार हो गई है।', 'ఇమెయిల్ పంపే పరిమితి దాటిపోయింది.'],
  requestRateLimit: ['Request rate limit reached', 'अनुरोधों की सीमा पूरी हो गई है।', 'అభ్యర్థనల పరిమితిని చేరుకున్నారు.'],
  // The For you page. The page fills in {label}, {list} and {link}.
  recommendedTitle: ['Recommended for you', 'आपके लिए सुझाई गई खबरें', 'మీ కోసం సిఫార్సు చేసిన వార్తలు'],
  recommendationsLoginIntro: ['Log in to see stories picked for you: the sections, topics, and city you chose when you signed up, combined in one feed.', 'अपने लिए चुनी गई खबरें देखने के लिए लॉग इन करें: साइन अप के समय चुने गए अनुभाग, विषय और शहर, एक ही फ़ीड में।', 'మీ కోసం ఎంచుకున్న వార్తలను చూడటానికి లాగిన్ అవ్వండి: సైన్ అప్ చేసినప్పుడు మీరు ఎంచుకున్న విభాగాలు, అంశాలు, నగరం అన్నీ ఒకే ఫీడ్‌లో.'],
  newHere: ['New here?', 'नए हैं?', 'కొత్తగా వచ్చారా?'],
  createAnAccount: ['Create an account', 'अकाउंट बनाएँ', 'ఖాతాను సృష్టించండి'],
  loadingInterests: ['Loading your interests...', 'आपकी रुचियाँ लोड हो रही हैं...', 'మీ ఆసక్తులు లోడ్ అవుతున్నాయి...'],
  interestsError: ['Could not load your interests:', 'आपकी रुचियाँ लोड नहीं हो सकीं:', 'మీ ఆసక్తులను లోడ్ చేయలేకపోయాము:'],
  chooseInterestsIntro: ['Tell us what you like to read. This page combines the sections, topics, and city you pick into one feed.', 'बताइए कि आपको क्या पढ़ना पसंद है। यह पेज आपके चुने हुए अनुभाग, विषय और शहर को एक ही फ़ीड में जोड़ता है।', 'మీకు ఏం చదవడం ఇష్టమో చెప్పండి. ఈ పేజీ మీరు ఎంచుకున్న విభాగాలు, అంశాలు, నగరాన్ని ఒకే ఫీడ్‌లో కలుపుతుంది.'],
  chooseInterests: ['Choose your interests', 'अपनी रुचियाँ चुनें', 'మీ ఆసక్తులను ఎంచుకోండి'],
  interestsList: ['Interests these stories come from', 'ये खबरें इन रुचियों से हैं', 'ఈ వార్తలు ఈ ఆసక్తుల నుంచి వచ్చాయి'],
  leavingOut: ['Leaving out: {list}', 'इन्हें नहीं दिखाया जा रहा: {list}', 'వీటిని చూపడం లేదు: {list}'],
  editInterests: ['Edit your interests', 'अपनी रुचियाँ बदलें', 'మీ ఆసక్తులను మార్చండి'],
  pickingStories: ['Picking stories for you...', 'आपके लिए खबरें चुनी जा रही हैं...', 'మీ కోసం వార్తలను ఎంచుకుంటోంది...'],
  recommendationsError: ['Could not load your recommendations:', 'आपके लिए सुझाई गई खबरें लोड नहीं हो सकीं:', 'మీ సిఫార్సులను లోడ్ చేయలేకపోయాము:'],
  recommendationsBackup: ['Some of these are backup headlines while the public news feed recovers.', 'समाचार फ़ीड ठीक होने तक इनमें से कुछ बैकअप खबरें हैं।', 'వార్తల ఫీడ్ తిరిగి అందుబాటులోకి వచ్చే వరకు వీటిలో కొన్ని బ్యాకప్ వార్తలు.'],
  noRecommendations: ['No stories matched your interests in this time window. Try a longer look-back, or {link}.', 'इस समय सीमा में आपकी रुचियों से मेल खाती कोई खबर नहीं मिली। लंबी समय सीमा चुनें या {link}।', 'ఈ సమయ పరిధిలో మీ ఆసక్తులకు సరిపోయే వార్తలు లేవు. ఎక్కువ సమయ పరిధిని ఎంచుకోండి, లేదా {link}.'],
  addInterests: ['add more interests', 'और रुचियाँ जोड़ें', 'మరిన్ని ఆసక్తులను జోడించండి'],
  reasonTopic: ['Recommended because you follow {label}', 'आप {label} को फ़ॉलो करते हैं, इसलिए सुझाई गई', 'మీరు {label}ని ఫాలో అవుతున్నందున సిఫార్సు చేయబడింది'],
  reasonCity: ['Near you: local news from {label}', 'आपके आस-पास: {label} की स्थानीय खबर', 'మీ దగ్గర: {label} స్థానిక వార్త'],
  reasonSection: ['From {label}, one of your sections', 'आपके चुने हुए अनुभाग {label} से', 'మీరు ఎంచుకున్న విభాగం {label} నుంచి'],
  muteCelebrity: ['Celebrity gossip', 'सेलिब्रिटी गपशप', 'సెలబ్రిటీ గాసిప్'],
  muteCrime: ['Crime', 'अपराध', 'నేరాలు'],
  muteCrypto: ['Crypto', 'क्रिप्टो', 'క్రిప్టో'],
  muteElections: ['Elections', 'चुनाव', 'ఎన్నికలు'],
  muteLiveBlogs: ['Live blogs', 'लाइव ब्लॉग', 'లైవ్ బ్లాగులు'],
  muteOpinion: ['Opinion pieces', 'राय वाले लेख', 'అభిప్రాయ కథనాలు'],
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
  openOriginal: ['Open the original article', 'मूल लेख खोलें', 'అసలు కథనాన్ని తెరవండి'],
  // Ask AI.
  askAi: ['Ask AI', 'एआई से पूछें', 'ఏఐని అడగండి'],
  askAiTooltip: ['Ask any question related to this article', 'इस लेख से जुड़ा कोई भी सवाल पूछें', 'ఈ కథనానికి సంబంధించిన ఏ ప్రశ్నైనా అడగండి'],
  askAiTitle: ['Ask AI about this article', 'इस लेख के बारे में एआई से पूछें', 'ఈ కథనం గురించి ఏఐని అడగండి'],
  askAiClose: ['Close Ask AI', 'एआई चैट बंद करें', 'ఏఐ చాట్‌ను మూసివేయండి'],
  askAiConversation: ['Conversation with Ask AI', 'एआई के साथ बातचीत', 'ఏఐతో సంభాషణ'],
  askAiIntro: ["Ask anything about this story. Answers come from the article's own text.", 'इस खबर के बारे में कुछ भी पूछें। जवाब लेख में दी गई जानकारी से ही दिए जाते हैं।', 'ఈ వార్త గురించి ఏదైనా అడగండి. సమాధానాలు కథనంలోని సమాచారం నుంచే వస్తాయి.'],
  askAiSuggestSummary: ['Summarize this article in three points', 'इस लेख का सार तीन बिंदुओं में बताइए', 'ఈ కథనాన్ని మూడు అంశాల్లో సంగ్రహించండి'],
  askAiSuggestFacts: ['What are the key facts?', 'मुख्य तथ्य क्या हैं?', 'ముఖ్యమైన వాస్తవాలు ఏమిటి?'],
  askAiSuggestWhy: ['Why does this story matter?', 'यह खबर क्यों मायने रखती है?', 'ఈ వార్త ఎందుకు ముఖ్యమైనది?'],
  askAiReading: ['Reading the article…', 'लेख पढ़ा जा रहा है…', 'కథనాన్ని చదువుతోంది…'],
  askAiYouAsked: ['You asked:', 'आपने पूछा:', 'మీరు అడిగారు:'],
  askAiAnswered: ['Ask AI answered:', 'एआई का जवाब:', 'ఏఐ సమాధానం:'],
  askAiStopped: ['Stopped', 'रोक दिया गया', 'ఆపివేయబడింది'],
  askAiYouStopped: ['You stopped this answer.', 'आपने यह जवाब रोक दिया।', 'మీరు ఈ సమాధానాన్ని ఆపివేశారు.'],
  askAiPlaceholder: ['Ask a question about this article…', 'इस लेख के बारे में सवाल पूछें…', 'ఈ కథనం గురించి ప్రశ్న అడగండి…'],
  askAiInputLabel: ['Your question about this article', 'इस लेख के बारे में आपका सवाल', 'ఈ కథనం గురించి మీ ప్రశ్న'],
  askAiStop: ['Stop', 'रोकें', 'ఆపండి'],
  askAiSend: ['Ask', 'पूछें', 'అడగండి'],
  shareStory: ['Share story', 'खबर साझा करें', 'వార్తను పంచుకోండి'],
  preparingShare: ['Preparing story for sharing', 'खबर साझा करने की तैयारी हो रही है', 'వార్తను పంచుకోవడానికి సిద్ధం చేస్తోంది'],
  linkCopied: ['Link copied', 'लिंक कॉपी हो गया', 'లింక్ కాపీ చేయబడింది'],
  copyLinkFailed: ['Could not copy the link. Check clipboard permissions and try again.', 'लिंक कॉपी नहीं हो सका। क्लिपबोर्ड की अनुमति जाँचें और फिर कोशिश करें।', 'లింక్ కాపీ కాలేదు. క్లిప్‌బోర్డ్ అనుమతులను తనిఖీ చేసి మళ్లీ ప్రయత్నించండి.'],
  shareTooLong: ['This story is too long to share as a link.', 'यह खबर लिंक के रूप में साझा करने के लिए बहुत लंबी है।', 'ఈ వార్తను లింక్‌గా పంచుకోవడానికి చాలా పొడవుగా ఉంది.'],
  readingCoverage: ['Reading this story’s coverage from several outlets…', 'कई स्रोतों से इस खबर की जानकारी पढ़ रहे हैं…', 'అనేక మూలాల నుంచి ఈ వార్తను చదువుతోంది…'],
  translating: ['Translating story…', 'खबर का अनुवाद हो रहा है…', 'వార్తను అనువదిస్తోంది…'],
  translationFailed: ['Could not translate this story.', 'इस खबर का अनुवाद नहीं हो सका।', 'ఈ వార్తను అనువదించలేకపోయాము.'],
  retry: ['Try again', 'फिर से कोशिश करें', 'మళ్లీ ప్రయత్నించండి'],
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
