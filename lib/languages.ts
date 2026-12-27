/** `voice`: Bulbul can speak it. `mayura`: Mayura can translate it. */
export const LANGUAGES = [
  { code: "en-IN", label: "English", native: "English (India)", voice: true, mayura: true },
  { code: "hi-IN", label: "Hindi", native: "हिन्दी", voice: true, mayura: true },
  { code: "bn-IN", label: "Bengali", native: "বাংলা", voice: true, mayura: true },
  { code: "ta-IN", label: "Tamil", native: "தமிழ்", voice: true, mayura: true },
  { code: "te-IN", label: "Telugu", native: "తెలుగు", voice: true, mayura: true },
  { code: "kn-IN", label: "Kannada", native: "ಕನ್ನಡ", voice: true, mayura: true },
  { code: "ml-IN", label: "Malayalam", native: "മലയാളം", voice: true, mayura: true },
  { code: "mr-IN", label: "Marathi", native: "मराठी", voice: true, mayura: true },
  { code: "gu-IN", label: "Gujarati", native: "ગુજરાતી", voice: true, mayura: true },
  { code: "pa-IN", label: "Punjabi", native: "ਪੰਜਾਬੀ", voice: true, mayura: true },
  { code: "od-IN", label: "Odia", native: "ଓଡ଼ିଆ", voice: true, mayura: true },
  { code: "as-IN", label: "Assamese", native: "অসমীয়া", voice: false, mayura: false },
  { code: "brx-IN", label: "Bodo", native: "बड़ो", voice: false, mayura: false },
  { code: "doi-IN", label: "Dogri", native: "डोगरी", voice: false, mayura: false },
  { code: "kok-IN", label: "Konkani", native: "कोंकणी", voice: false, mayura: false },
  { code: "ks-IN", label: "Kashmiri", native: "کٲشُر", voice: false, mayura: false },
  { code: "mai-IN", label: "Maithili", native: "मैथिली", voice: false, mayura: false },
  { code: "mni-IN", label: "Manipuri", native: "ꯃꯩꯇꯩꯂꯣꯟ", voice: false, mayura: false },
  { code: "ne-IN", label: "Nepali", native: "नेपाली", voice: false, mayura: false },
  { code: "sa-IN", label: "Sanskrit", native: "संस्कृतम्", voice: false, mayura: false },
  { code: "sat-IN", label: "Santali", native: "ᱥᱟᱱᱛᱟᱲᱤ", voice: false, mayura: false },
  { code: "sd-IN", label: "Sindhi", native: "سنڌي", voice: false, mayura: false },
  { code: "ur-IN", label: "Urdu", native: "اردو", voice: false, mayura: false },
];

export const findLanguage = (code: string) => LANGUAGES.find((l) => l.code === code);
