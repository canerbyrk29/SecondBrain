export type UILang = "en" | "tr";

export interface UIStrings {
  appName: string;
  liveMode: string;
  demoMode: string;
  notesStat: string;
  tagsStat: string;
  linksStat: string;
  capturePlaceholder: string;
  captureAction: string;
  captureUrlHint: string;
  captureNoteHint: string;
  duplicateUrlBanner: string;
  searchPlaceholder: string;
  filterAll: string;
  filterNotes: string;
  filterLinks: string;
  allTags: string;
  clearFilters: string;
  emptyFeedTitle: string;
  emptyFeedSubtitle: string;
  noNotesTitle: string;
  noNotesSubtitle: string;
  kindNote: string;
  kindUrl: string;
  statusReady: string;
  statusScraping: string;
  statusIndexing: string;
  statusError: string;
  relatedNotesHeading: string;
  noRelatedYet: string;
  deleteNoteLabel: (title: string) => string;
  openSourceLabel: string;
  chatHeading: string;
  chatSubtitle: string;
  chatPlaceholder: string;
  chatSend: string;
  chatClear: string;
  chatEmptyHeading: string;
  chatEmptyBody: string;
  chatSourcesHeading: string;
  jumpToNote: string;
  openSource: string;
  thinkingLabel: string;
  mobileTabFeed: string;
  mobileTabChat: string;
  starterQuestions: string[];
}

export const COPY: Record<UILang, UIStrings> = {
  en: {
    appName: "Second Brain",
    liveMode: "Live",
    demoMode: "Demo Mode",
    notesStat: "Notes",
    tagsStat: "Tags",
    linksStat: "Links",
    capturePlaceholder: "Capture a thought, architecture note, or paste a single URL to scrape & link…",
    captureAction: "Capture",
    captureUrlHint: "URL detected — will scrape markdown, summarize, auto-tag & link older notes",
    captureNoteHint: "Text note — auto-tags up to 3 keywords and links related notes",
    duplicateUrlBanner: "This URL is already in your Second Brain — jumped to existing note.",
    searchPlaceholder: "Search titles, summaries, and note content…",
    filterAll: "All",
    filterNotes: "Notes",
    filterLinks: "Links",
    allTags: "All tags",
    clearFilters: "Clear filters",
    emptyFeedTitle: "No matching notes",
    emptyFeedSubtitle: "Adjust your search query, kind filter, or selected tag.",
    noNotesTitle: "Your Second Brain is empty",
    noNotesSubtitle: "Paste a link or jot down your first note above to start linking ideas.",
    kindNote: "note",
    kindUrl: "url",
    statusReady: "ready",
    statusScraping: "scraping",
    statusIndexing: "indexing",
    statusError: "error",
    relatedNotesHeading: "İlişkili Notlar",
    noRelatedYet: "No related links yet",
    deleteNoteLabel: (title) => `Delete '${title}'`,
    openSourceLabel: "Open original source",
    chatHeading: "Cited RAG Chat",
    chatSubtitle: "Answers grounded strictly in your captured notes",
    chatPlaceholder: "Ask a question about your notes…",
    chatSend: "Ask",
    chatClear: "Clear chat",
    chatEmptyHeading: "Ask your Second Brain",
    chatEmptyBody: "Every answer cites the retrieved notes below. Click any source card to jump straight to that note.",
    chatSourcesHeading: "Source Cards",
    jumpToNote: "Jump to note",
    openSource: "Open URL",
    thinkingLabel: "Retrieving notes…",
    mobileTabFeed: "Capture & Feed",
    mobileTabChat: "RAG Chat",
    starterQuestions: [
      "How does Supermemory avoid self-linking new notes?",
      "What happens if Firecrawl JSON extraction fails?",
      "How does Convex full-text search work as a fallback?",
    ],
  },
  tr: {
    appName: "Second Brain",
    liveMode: "Canlı",
    demoMode: "Demo Modu",
    notesStat: "Not",
    tagsStat: "Etiket",
    linksStat: "Bağlantı",
    capturePlaceholder: "Bir düşünce, mimari not yaz veya tarayıp bağlamak için tek bir URL yapıştır…",
    captureAction: "Kaydet",
    captureUrlHint: "URL algılandı — markdown taranacak, özetlenip 3 etiketle eski notlara bağlanacak",
    captureNoteHint: "Metin notu — en fazla 3 anahtar etiket üretilip ilgili notlara bağlanır",
    duplicateUrlBanner: "Bu URL zaten kayıtlı — mevcut nota gidildi.",
    searchPlaceholder: "Not başlıklarında, özetlerde ve içerikte ara…",
    filterAll: "Tümü",
    filterNotes: "Notlar",
    filterLinks: "Bağlantılar",
    allTags: "Tüm etiketler",
    clearFilters: "Filtreleri temizle",
    emptyFeedTitle: "Eşleşen not bulunamadı",
    emptyFeedSubtitle: "Arama kelimesini, tür filtresini veya seçili etiketi değiştirmeyi dene.",
    noNotesTitle: "Henüz kayıtlı not yok",
    noNotesSubtitle: "Yukarıya ilk notunu yaz veya bir bağlantı yapıştır.",
    kindNote: "not",
    kindUrl: "url",
    statusReady: "hazır",
    statusScraping: "taranıyor",
    statusIndexing: "indeksleniyor",
    statusError: "hata",
    relatedNotesHeading: "İlişkili Notlar",
    noRelatedYet: "Henüz ilişkili not yok",
    deleteNoteLabel: (title) => `'${title}' notunu sil`,
    openSourceLabel: "Kaynağı yeni sekmede aç",
    chatHeading: "Kaynaklı RAG Sohbet",
    chatSubtitle: "Yanıtlar yalnızca kayıtlı notlarından üretilir",
    chatPlaceholder: "Notların hakkında bir soru sor…",
    chatSend: "Sor",
    chatClear: "Sohbeti temizle",
    chatEmptyHeading: "Second Brain'e Sor",
    chatEmptyBody: "Her yanıt ilgili notlara kaynak kartı ekler. Kartlara tıklayarak ilgili nota zıplayabilirsin.",
    chatSourcesHeading: "Kaynak Kartları",
    jumpToNote: "Nota git",
    openSource: "URL'yi aç",
    thinkingLabel: "Notlar taranıyor…",
    mobileTabFeed: "Not Akışı",
    mobileTabChat: "RAG Sohbet",
    starterQuestions: [
      "Supermemory yeni notların kendine bağlanmasını nasıl önler?",
      "Firecrawl JSON çıkarımı başarısız olursa ne olur?",
      "Convex tam metin araması yedek olarak nasıl çalışır?",
    ],
  },
};
