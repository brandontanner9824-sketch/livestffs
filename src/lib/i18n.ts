export type SupportedLanguage =
  | 'en'
  | 'de'
  | 'es'
  | 'fr'
  | 'it'
  | 'nl'
  | 'pt'
  | 'pl'
  | 'sv'
  | 'no'
  | 'ro';

export const ALL_LANGUAGE_CODES: SupportedLanguage[] = [
  'en',
  'de',
  'es',
  'fr',
  'it',
  'nl',
  'pt',
  'pl',
  'sv',
  'no',
  'ro',
];

export interface LanguageOption {
  code: SupportedLanguage;
  nativeLabel: string;
  shortCode: string;
  locale: string;
  productPrefix: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeLabel: 'English', shortCode: 'EN', locale: 'en-IE', productPrefix: 'product' },
  { code: 'de', nativeLabel: 'Deutsch', shortCode: 'DE', locale: 'de-DE', productPrefix: 'produkt' },
  { code: 'es', nativeLabel: 'Español', shortCode: 'ES', locale: 'es-ES', productPrefix: 'producto' },
  { code: 'fr', nativeLabel: 'Français', shortCode: 'FR', locale: 'fr-FR', productPrefix: 'produit' },
  { code: 'it', nativeLabel: 'Italiano', shortCode: 'IT', locale: 'it-IT', productPrefix: 'prodotto' },
  { code: 'nl', nativeLabel: 'Nederlands', shortCode: 'NL', locale: 'nl-NL', productPrefix: 'product' },
  { code: 'pt', nativeLabel: 'Português', shortCode: 'PT', locale: 'pt-PT', productPrefix: 'produto' },
  { code: 'pl', nativeLabel: 'Polski', shortCode: 'PL', locale: 'pl-PL', productPrefix: 'produkt' },
  { code: 'sv', nativeLabel: 'Svenska', shortCode: 'SV', locale: 'sv-SE', productPrefix: 'produkt' },
  { code: 'no', nativeLabel: 'Norsk', shortCode: 'NO', locale: 'nb-NO', productPrefix: 'produkt' },
  { code: 'ro', nativeLabel: 'Română', shortCode: 'RO', locale: 'ro-RO', productPrefix: 'produs' },
];

export function isSupportedLanguage(val: string | null | undefined): val is SupportedLanguage {
  if (!val) return false;
  return (ALL_LANGUAGE_CODES as string[]).includes(val.toLowerCase());
}

export function getLocalizedProductPrefix(lang: SupportedLanguage): string {
  return SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.productPrefix || 'product';
}

export function parseLanguageFromPath(pathname: string): SupportedLanguage | null {
  const seg = pathname.replace(/^\/+/, '').split('/')[0]?.toLowerCase();
  return isSupportedLanguage(seg) ? seg : null;
}

export function stripLanguagePrefix(pathname: string): string {
  const clean = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const match = clean.match(/^\/(en|de|es|fr|it|nl|pt|pl|sv|no|ro)(?=\/|$)(.*)$/i);
  if (!match) return clean || '/';
  const rest = match[2] || '/';
  return rest.startsWith('/') ? rest : `/${rest}`;
}

export function buildLocalizedPath(lang: SupportedLanguage, rawPath: string): string {
  const [pathOnly, rawSearch] = (rawPath || '/').split('?');
  const stripped = stripLanguagePrefix(pathOnly || '/');
  // Keep operational admin route unprefixed unless explicitly scoped
  if (stripped === '/admin' || stripped.startsWith('/verify-document')) {
    return rawSearch ? `${stripped}?${rawSearch}` : stripped;
  }
  const base = stripped === '/' ? `/${lang}` : `/${lang}${stripped}`;
  return rawSearch ? `${base}?${rawSearch}` : base;
}

export function buildLocalizedProductPath(lang: SupportedLanguage, slug: string): string {
  const cleanSlug = (slug || '').replace(/^\/+/, '').replace(/^(product|produkt|producto|produit|prodotto|produto|produs)-/i, '');
  const prefix = getLocalizedProductPrefix(lang);
  return `/${lang}/${prefix}-${cleanSlug}`;
}

export function extractProductSlugFromLocalizedSegment(segment: string): string | null {
  const m = segment.match(/^(?:product|produkt|producto|produit|prodotto|produto|produs)-(.+)$/i);
  return m && m[1] ? m[1] : null;
}

/**
 * Accurately detects actual content language from Firestore product fields
 * so mislabeled records (e.g. German/Spanish text tagged "en") are strictly separated.
 */
export function detectContentLanguage(params: {
  declaredLanguage?: string;
  name?: string;
  category?: string;
  description?: string;
}): {
  declared: SupportedLanguage;
  detected: SupportedLanguage;
  effective: SupportedLanguage;
  mismatch: boolean;
} {
  const rawDecl = String(params.declaredLanguage || 'en').toLowerCase().trim().slice(0, 2);
  const declared: SupportedLanguage = isSupportedLanguage(rawDecl) ? rawDecl : 'en';

  const cat = String(params.category || '').trim();
  const nm = String(params.name || '').trim();
  const descPlain = String(params.description || '').replace(/<[^>]+>/g, ' ').trim();
  const combined = `${nm} ${cat} ${descPlain.slice(0, 1200)}`.toLowerCase();

  // Explicit category breadcrumb / strong language markers first
  let detected: SupportedLanguage | null = null;

  if (
    /^zu verkaufen\b/i.test(cat) ||
    /\b(zu verkaufen|rasenmäher|versandcontainer|elektromobil|lagercontainer|bürocontainer|gartentraktor|anhänger|beschreibung|lieferumfang|leistungsdaten|abmessungen|gewicht|preis)\b/i.test(combined) ||
    /[äöüß]/i.test(combined)
  ) {
    detected = 'de';
  } else if (
    /^en ventas?\b/i.test(cat) ||
    /\b(en ventas?|esparcidor|descripción|precio actual|cortacésped|contenedores|almacenamiento|vehículos|especificaciones|maquinaria)\b/i.test(combined) ||
    /[áéíóúñ¿¡]/i.test(combined)
  ) {
    detected = 'es';
  } else if (
    /^à vendre\b/i.test(cat) ||
    /\b(à vendre|tondeuse|conteneur|épandeur|véhicule|description détaillée|caractéristiques|livraison)\b/i.test(combined)
  ) {
    detected = 'fr';
  } else if (
    /^in vendita\b/i.test(cat) ||
    /\b(in vendita|tosaerba|spandiconcime|contenitore|descrizione|caratteristiche|spedizione)\b/i.test(combined)
  ) {
    detected = 'it';
  } else if (
    /^te koop\b/i.test(cat) ||
    /\b(te koop|grasmaaier|zeecontainer|kantoorcontainer|beschrijving|specificaties|bezorging)\b/i.test(combined)
  ) {
    detected = 'nl';
  } else if (
    /\b(à venda|corta-relva|contentor|descrição|especificações|preço)\b/i.test(combined)
  ) {
    detected = 'pt';
  } else if (
    /\b(na sprzedaż|kosiarka|kontener|opis produktu|specyfikacja|dostawa)\b/i.test(combined)
  ) {
    detected = 'pl';
  } else if (
    /\b(till salu|gräsklippare|beskrivning|specifikationer|leverans)\b/i.test(combined)
  ) {
    detected = 'sv';
  } else if (
    /\b(til salgs|gressklipper|beskrivelse|spesifikasjoner)\b/i.test(combined)
  ) {
    detected = 'no';
  } else if (
    /\b(de vânzare|descriere|specificații|livrare)\b/i.test(combined)
  ) {
    detected = 'ro';
  } else if (
    /^for sale\b/i.test(cat) ||
    /\b(for sale|lawn mower|garden tractor|shipping container|utility vehicle|spreader|warranty|specifications|features)\b/i.test(combined)
  ) {
    detected = 'en';
  }

  const finalDetected = detected || declared;
  return {
    declared,
    detected: finalDetected,
    effective: finalDetected,
    mismatch: finalDetected !== declared,
  };
}

export interface UiDictionary {
  categories: string;
  brands: string;
  compare: string;
  wishlist: string;
  orders: string;
  admin: string;
  signIn: string;
  account: string;
  cart: string;
  searchPlaceholder: string;
  go: string;
  browseCatalog: string;
  exploreCategories: string;
  addToCart: string;
  add: string;
  outOfStock: string;
  lowStock: string;
  inStock: string;
  backorder: string;
  unavailable: string;
  quickView: string;
  quote: string;
  cards: string;
  table: string;
  list: string;
  featuredCategories: string;
  featuredCategoriesSub: string;
  liveCatalogTitle: string;
  commercialTableTitle: string;
  commercialTableSubtitle: string;
  viewAllCategories: string;
  viewAll: string;
  openFullCatalog: string;
  detailedSpecs: string;
  productOverview: string;
  productOverviewSub: string;
  productHighlights: string;
  procurementSummary: string;
  shippingDispatch: string;
  warrantyReturns: string;
  waitingTitle: string;
  waitingSubtitle: string;
  waitingStepFirestore: string;
  waitingStepStorage: string;
  waitingStepEnrich: string;
  waitingBrowseWhileWait: string;
  allDepartments: string;
  sortBy: string;
  previous: string;
  next: string;
  pageLabel: string;
  ofLabel: string;
  productsLabel: string;
  rowsPerPage: string;
  filterTablePlaceholder: string;
  selectLanguage: string;
  heroOverline: string;
  heroTitle: string;
  heroSubtitle: string;
  activeProductsStat: string;
  dynamicCategoriesStat: string;
  verifiedBrandsStat: string;
  stockSyncStat: string;
  pillarDispatch: string;
  pillarInvoicing: string;
  pillarTaxonomy: string;
  newArrivals: string;
  newArrivalsSub: string;
  bestSellers: string;
  bestSellersSub: string;
  trendingProducts: string;
  trendingProductsSub: string;
  dealsPromotions: string;
  dealsPromotionsSub: string;
  homepageFeatured: string;
  homepageFeaturedSub: string;
  clearance: string;
  clearanceSub: string;
  seasonal: string;
  seasonalSub: string;
  recentlyViewed: string;
  recentlyViewedSub: string;
  featuredBrands: string;
  featuredBrandsSub: string;
  brandDirectory: string;
  verifiedReviews: string;
  verifiedReviewsSub: string;
  showMore: string;
  remaining: string;
  loadAllProducts: string;
  browseWithFilters: string;
  unitPrice: string;
  catalogSku: string;
  taxClassLabel: string;
  availabilityLabel: string;
  unitsReady: string;
  physicalCompliance: string;
  warrantyLabel: string;
  originLabel: string;
  weightLabel: string;
  dimensionsLabel: string;
  attributesLabel: string;
  frequentlyBoughtTogether: string;
  similarProducts: string;
  customerReviews: string;
  qaSectionTitle: string;
  relatedCategories: string;
  quoteAvailable: string;
  saleLabel: string;
  productTableCol: string;
  stockTableCol: string;
  priceEurTableCol: string;
  actionsTableCol: string;
  categoryTableCol: string;
  departments: string;
  brandsDirectory: string;
  myOrders: string;
  policiesTitle: string;
  aboutUs: string;
  shippingPolicy: string;
  returnsPolicy: string;
  orderTracking: string;
  footerTagline: string;
  notifications: string;
  support: string;
  helpCentre: string;
  contactUs: string;
  privacyPolicy: string;
  termsConditions: string;
  homeLabel: string;
  searchLabel: string;
  shopByDepartment: string;
  shopByDepartmentSub: string;
  flashSales: string;
  flashSalesSub: string;
  limitedTimeDeals: string;
  limitedTimeDealsSub: string;
  recommendedForYou: string;
  recommendedForYouSub: string;
  popularThisWeek: string;
  customersAlsoBought: string;
  categoryShowcases: string;
  categoryShowcasesSub: string;
  topRated: string;
  specialOffers: string;
  shopNow: string;
  shopBrand: string;
  popularProducts: string;
  customerTrustTitle: string;
  newsBuyingGuides: string;
  newsBuyingGuidesSub: string;
  readGuide: string;
  newsletterTitle: string;
  newsletterSub: string;
  subscribeBtn: string;
  subscribedSuccess: string;
  recentPurchases: string;
}

export const UI_TRANSLATIONS: Partial<Record<SupportedLanguage, UiDictionary>> & { en: UiDictionary } = {
  en: {
    categories: 'Categories',
    brands: 'Brands',
    compare: 'Compare',
    wishlist: 'Wishlist',
    orders: 'Orders',
    admin: 'Admin',
    signIn: 'Sign In',
    account: 'Account',
    cart: 'Cart',
    searchPlaceholder: 'Search products, SKU, barcode, brand, or specs...',
    go: 'Go',
    browseCatalog: 'Browse Live Catalog',
    exploreCategories: 'Explore Categories',
    addToCart: 'Add to Cart',
    add: 'Add',
    outOfStock: 'Out of Stock',
    lowStock: 'Low Stock',
    inStock: 'In Stock',
    backorder: 'Backorder',
    unavailable: 'Unavailable',
    quickView: 'Quick View',
    quote: 'Quote',
    cards: 'Cards',
    table: 'Table',
    list: 'List',
    featuredCategories: 'Featured Categories',
    featuredCategoriesSub: 'Dynamically synced departments and subcategories from Cloud Firestore',
    liveCatalogTitle: 'Live Firestore Catalog',
    commercialTableTitle: 'Complete Commercial Price & Specification Table',
    commercialTableSubtitle:
      'Filterable and sortable procurement table with detailed technical descriptions in EUR (€).',
    viewAllCategories: 'View all categories',
    viewAll: 'View all',
    openFullCatalog: 'Open Full Catalog & Search',
    detailedSpecs: 'Detailed Specifications',
    productOverview: 'Complete Product Overview & Technical Dossier',
    productOverviewSub: 'Complete procurement specifications & technical product documentation',
    productHighlights: 'Product Highlights',
    procurementSummary: 'Procurement Summary',
    shippingDispatch: 'Shipping & Dispatch',
    warrantyReturns: 'Warranty & Returns',
    waitingTitle: 'Loading Live Products from Cloud Firestore',
    waitingSubtitle:
      'While products load from Firestore and Firebase Storage, you can browse categories or switch catalog language below.',
    waitingStepFirestore: 'Connecting to Cloud Firestore products',
    waitingStepStorage: 'Loading verified product imagery',
    waitingStepEnrich: 'Applying EUR pricing, technical specs & translations',
    waitingBrowseWhileWait: 'Browse Categories & Languages While Loading',
    allDepartments: 'All Departments',
    sortBy: 'Sort by',
    previous: 'Previous',
    next: 'Next',
    pageLabel: 'Page',
    ofLabel: 'of',
    productsLabel: 'products',
    rowsPerPage: 'rows / page',
    filterTablePlaceholder: 'Filter table by SKU, model, specification, or keyword...',
    selectLanguage: 'Language',
    heroOverline: 'Supplies For Sales · Enterprise & Consumer Marketplace · Live Firestore Inventory',
    heroTitle: 'Built for industrial procurement, fleet scale, and commercial supply.',
    heroSubtitle:
      'Explore all live Firestore products across electric utility vehicles, turf spreaders, groundcare machinery, and commercial hardware in EUR.',
    activeProductsStat: 'Active Products',
    dynamicCategoriesStat: 'Dynamic Category Nodes',
    verifiedBrandsStat: 'Verified Brands',
    stockSyncStat: 'Stock & Price Sync',
    pillarDispatch: 'Multi-warehouse dispatch with live stock reservation',
    pillarInvoicing: 'Verified B2B quotations, commercial invoicing & order tracking',
    pillarTaxonomy: '4-level category indexing & Google Merchant Center ready',
    newArrivals: 'New Arrivals',
    newArrivalsSub: 'Recently added inventory across all departments',
    bestSellers: 'Best Sellers',
    bestSellersSub: 'Most frequently ordered commercial and retail SKUs',
    trendingProducts: 'Trending Products',
    trendingProductsSub: 'High-velocity items gaining traction this week',
    dealsPromotions: 'Deals & Promotions',
    dealsPromotionsSub: 'Active promotional markdowns and volume savings',
    homepageFeatured: 'Featured Equipment & Supplies',
    homepageFeaturedSub: 'Curated high-demand commercial inventory',
    clearance: 'Clearance & Overstock',
    clearanceSub: 'Limited-run markdown inventory ready for immediate dispatch',
    seasonal: 'Seasonal Highlights',
    seasonalSub: 'Seasonal equipment, outdoor gear, and commercial essentials',
    recentlyViewed: 'Recently Viewed Products',
    recentlyViewedSub: 'Pick up where you left off',
    featuredBrands: 'Featured Brands',
    featuredBrandsSub: 'Authorized manufacturers and commercial partners',
    brandDirectory: 'Brand directory',
    verifiedReviews: 'Verified Customer Reviews',
    verifiedReviewsSub: 'Moderated product feedback from verified buyers',
    showMore: 'Show More',
    remaining: 'remaining',
    loadAllProducts: 'Load All Products',
    browseWithFilters: 'Browse with Filters',
    unitPrice: 'Unit Price',
    catalogSku: 'Catalog SKU',
    taxClassLabel: 'Tax Classification',
    availabilityLabel: 'Availability',
    unitsReady: 'Units Ready',
    physicalCompliance: 'Physical & Compliance Data',
    warrantyLabel: 'Warranty',
    originLabel: 'Country of Origin',
    weightLabel: 'Weight',
    dimensionsLabel: 'Dimensions (L×W×H)',
    attributesLabel: 'Attributes',
    frequentlyBoughtTogether: 'Frequently Bought Together',
    similarProducts: 'Similar Products & Accessories',
    customerReviews: 'Customer Reviews',
    qaSectionTitle: 'Questions & Answers',
    relatedCategories: 'Related Categories',
    quoteAvailable: 'Quote Available',
    saleLabel: 'Sale',
    productTableCol: 'Product & Detailed Specification Summary',
    stockTableCol: 'Stock',
    priceEurTableCol: 'Price (EUR)',
    actionsTableCol: 'Actions',
    categoryTableCol: 'Category & Class',
    departments: 'Departments',
    brandsDirectory: 'Brands Directory',
    myOrders: 'My Orders',
    policiesTitle: 'Policies & Procurement',
    aboutUs: 'About Us',
    shippingPolicy: 'Shipping Information',
    returnsPolicy: 'Returns Policy',
    orderTracking: 'Order Tracking & Quotes',
    footerTagline:
      'Enterprise-grade marketplace for electric utility fleets, commercial turf spreaders, groundcare machinery, and European industrial procurement.',
    notifications: 'Notifications',
    support: 'Support',
    helpCentre: 'Help Centre',
    contactUs: 'Contact Us',
    privacyPolicy: 'Privacy Policy',
    termsConditions: 'Terms & Conditions',
    homeLabel: 'Home',
    searchLabel: 'Search',
    shopByDepartment: 'Shop by Department',
    shopByDepartmentSub: 'Direct department shortcuts across retail, commercial, and industrial supplies',
    flashSales: 'Flash Sales',
    flashSalesSub: 'Scheduled promotional windows with automated start and end countdowns',
    limitedTimeDeals: 'Limited Time Deals',
    limitedTimeDealsSub: 'Verified live markdowns with real-time stock tracking',
    recommendedForYou: 'Personalised For You',
    recommendedForYouSub: 'Tailored suggestions ranked by your recent browsing, search intent, and catalog affinity',
    popularThisWeek: 'Popular This Week',
    customersAlsoBought: 'Customers Also Bought',
    categoryShowcases: 'Department & Category Showcases',
    categoryShowcasesSub: 'Curated best sellers, top-rated equipment, and active offers inside each major category',
    topRated: 'Top Rated',
    specialOffers: 'Special Offers',
    shopNow: 'Shop Now',
    shopBrand: 'Shop Brand',
    popularProducts: 'Popular',
    customerTrustTitle: 'Why Professionals & Shoppers Trust Supplies For Sales',
    newsBuyingGuides: 'News & Buying Guides',
    newsBuyingGuidesSub: 'Equipment comparisons, procurement insights, industry updates, and technical advice',
    readGuide: 'Read Guide',
    newsletterTitle: 'Stay Ahead on New Stock, Flash Drops & B2B Pricing',
    newsletterSub: 'Receive curated department updates, clearance notices, and commercial buying guides.',
    subscribeBtn: 'Subscribe Now',
    subscribedSuccess: 'Subscription confirmed. Your preferences are saved.',
    recentPurchases: 'Recent Verified Activity',
  },
  it: {
    categories: 'Categorie',
    brands: 'Marchi',
    compare: 'Confronta',
    wishlist: 'Preferiti',
    orders: 'Ordini',
    admin: 'Admin',
    signIn: 'Accedi',
    account: 'Account',
    cart: 'Carrello',
    searchPlaceholder: 'Cerca prodotti, SKU, codice a barre, marchio o specifiche...',
    go: 'Vai',
    browseCatalog: 'Sfoglia Catalogo Live',
    exploreCategories: 'Esplora Categorie',
    addToCart: 'Aggiungi al Carrello',
    add: 'Aggiungi',
    outOfStock: 'Esaurito',
    lowStock: 'Scorte Basse',
    inStock: 'Disponibile',
    backorder: 'Su Ordinazione',
    unavailable: 'Non Disponibile',
    quickView: 'Anteprima',
    quote: 'Preventivo',
    cards: 'Schede',
    table: 'Tabella',
    list: 'Lista',
    featuredCategories: 'Categorie in Evidenza',
    featuredCategoriesSub: 'Reparti e sottocategorie sincronizzati in tempo reale da Cloud Firestore',
    liveCatalogTitle: 'Catalogo Live Firestore',
    commercialTableTitle: 'Tabella Completa Prezzi e Specifiche Commerciali',
    commercialTableSubtitle:
      'Tabella ordini filtrabile e ordinabile con descrizioni tecniche dettagliate in EUR (€).',
    viewAllCategories: 'Vedi tutte le categorie',
    viewAll: 'Vedi tutti',
    openFullCatalog: 'Apri Catalogo Completo',
    detailedSpecs: 'Specifiche Tecniche Dettagliate',
    productOverview: 'Panoramica Completa e Dossier Tecnico',
    productOverviewSub: 'Specifiche complete di approvvigionamento e documentazione tecnica del prodotto',
    productHighlights: 'Punti di Forza del Prodotto',
    procurementSummary: 'Riepilogo Approvvigionamento',
    shippingDispatch: 'Spedizione e Consegna',
    warrantyReturns: 'Garanzia e Resi',
    waitingTitle: 'Caricamento Prodotti Live da Cloud Firestore',
    waitingSubtitle:
      'Mentre i prodotti vengono caricati da Firestore e Firebase Storage, puoi esplorare le categorie o cambiare la lingua del catalogo qui sotto.',
    waitingStepFirestore: 'Connessione ai prodotti Cloud Firestore',
    waitingStepStorage: 'Caricamento immagini prodotto verificate',
    waitingStepEnrich: 'Applicazione prezzi EUR, specifiche tecniche e traduzioni',
    waitingBrowseWhileWait: 'Esplora Categorie e Lingue in Attesa',
    allDepartments: 'Tutti i Reparti',
    sortBy: 'Ordina per',
    previous: 'Precedente',
    next: 'Successiva',
    pageLabel: 'Pagina',
    ofLabel: 'di',
    productsLabel: 'prodotti',
    rowsPerPage: 'righe / pagina',
    filterTablePlaceholder: 'Filtra tabella per SKU, modello, specifica o parola chiave...',
    selectLanguage: 'Lingua',
    heroOverline: 'Supplies For Sales · Marketplace B2B e Commerciale · Inventario Live Firestore',
    heroTitle: 'Progettato per forniture industriali, flotte aziendali e commercio professionale.',
    heroSubtitle:
      'Esplora tutti i prodotti live da Firestore tra veicoli elettrici commerciali, spandiconcime, macchine agricole e ferramenta industriale in EUR.',
    activeProductsStat: 'Prodotti Attivi',
    dynamicCategoriesStat: 'Nodi Categoria Dinamici',
    verifiedBrandsStat: 'Marchi Verificati',
    stockSyncStat: 'Sincronizzazione Stock e Prezzi',
    pillarDispatch: 'Spedizione multi-magazzino con prenotazione immediata dello stock',
    pillarInvoicing: 'Preventivi B2B verificati, fatturazione commerciale e tracciamento ordini',
    pillarTaxonomy: 'Indicizzazione categorie a 4 livelli e feed Google Merchant Center',
    newArrivals: 'Nuovi Arrivi',
    newArrivalsSub: 'Articoli aggiunti di recente in tutti i reparti',
    bestSellers: 'Più Venduti',
    bestSellersSub: 'Articoli commerciali più richiesti del catalogo',
    trendingProducts: 'Prodotti in Tendenza',
    trendingProductsSub: 'Articoli ad alta rotazione più cercati questa settimana',
    dealsPromotions: 'Offerte e Promozioni',
    dealsPromotionsSub: 'Sconti attivi e risparmio per forniture professionali',
    homepageFeatured: 'Attrezzature e Forniture in Evidenza',
    homepageFeaturedSub: 'Selezione curata di attrezzature ad alta richiesta',
    clearance: 'Liquidazione e Fine Serie',
    clearanceSub: 'Inventario promozionale pronto per spedizione immediata',
    seasonal: 'Selezione Stagionale',
    seasonalSub: 'Attrezzature stagionali per esterni e manutenzione terreni',
    recentlyViewed: 'Visti di Recente',
    recentlyViewedSub: 'Riprendi da dove avevi lasciato',
    featuredBrands: 'Marchi in Evidenza',
    featuredBrandsSub: 'Produttori autorizzati e partner commerciali',
    brandDirectory: 'Elenco marchi',
    verifiedReviews: 'Recensioni Clienti Verificate',
    verifiedReviewsSub: 'Feedback moderato da acquirenti verificati',
    showMore: 'Mostra altri',
    remaining: 'rimanenti',
    loadAllProducts: 'Carica Tutti i Prodotti',
    browseWithFilters: 'Sfoglia con Filtri',
    unitPrice: 'Prezzo Unitario',
    catalogSku: 'SKU Catalogo',
    taxClassLabel: 'Regime IVA / Fiscale',
    availabilityLabel: 'Disponibilità',
    unitsReady: 'Unità Pronte',
    physicalCompliance: 'Dati Fisici e Conformità',
    warrantyLabel: 'Garanzia',
    originLabel: 'Paese di Origine',
    weightLabel: 'Peso',
    dimensionsLabel: 'Dimensioni (L×P×H)',
    attributesLabel: 'Attributi',
    frequentlyBoughtTogether: 'Acquistati Spesso Insieme',
    similarProducts: 'Prodotti Simili e Accessori',
    customerReviews: 'Recensioni Clienti',
    qaSectionTitle: 'Domande e Risposte',
    relatedCategories: 'Categorie Correlate',
    quoteAvailable: 'Preventivo Disponibile',
    saleLabel: 'Offerta',
    productTableCol: 'Prodotto e Riepilogo Specifiche Dettagliate',
    stockTableCol: 'Disponibilità',
    priceEurTableCol: 'Prezzo (EUR)',
    actionsTableCol: 'Azioni',
    categoryTableCol: 'Categoria e Classe',
    departments: 'Reparti',
    brandsDirectory: 'Elenco Marchi',
    myOrders: 'I Miei Ordini',
    policiesTitle: 'Politiche e Acquisti',
    aboutUs: 'Chi Siamo',
    shippingPolicy: 'Informazioni Spedizione',
    returnsPolicy: 'Politica Resi',
    orderTracking: 'Ordini e Preventivi',
    footerTagline:
      'Marketplace professionale per flotte di veicoli elettrici, spandiconcime commerciali, macchine per la cura del verde e forniture industriali europee.',
    notifications: 'Notifiche',
    support: 'Supporto',
    helpCentre: 'Centro Assistenza',
    contactUs: 'Contattaci',
    privacyPolicy: 'Privacy Policy',
    termsConditions: 'Termini e Condizioni',
    homeLabel: 'Home',
    searchLabel: 'Cerca',
    shopByDepartment: 'Acquista per Reparto',
    shopByDepartmentSub: 'Accesso rapido a forniture commerciali, domestiche e industriali',
    flashSales: 'Offerte Lampo',
    flashSalesSub: 'Finestre promozionali programmate con conto alla rovescia in tempo reale',
    limitedTimeDeals: 'Offerte a Tempo Limitato',
    limitedTimeDealsSub: 'Sconti verificati con disponibilità residua in tempo reale',
    recommendedForYou: 'Consigliati per Te',
    recommendedForYouSub: 'Suggerimenti personalizzati in base alle tue ricerche e preferenze',
    popularThisWeek: 'Popolari Questa Settimana',
    customersAlsoBought: 'I Clienti Hanno Acquistato Anche',
    categoryShowcases: 'Vetrine di Categoria',
    categoryShowcasesSub: 'I più venduti, i più votati e le offerte speciali per ogni categoria principale',
    topRated: 'Più Votati',
    specialOffers: 'Offerte Speciali',
    shopNow: 'Acquista Ora',
    shopBrand: 'Esplora Marchio',
    popularProducts: 'Popolari',
    customerTrustTitle: 'Perché Scegliere Supplies For Sales',
    newsBuyingGuides: 'Guide all’Acquisto e Novità',
    newsBuyingGuidesSub: 'Confronti tecnici, consigli sugli acquisti e aggiornamenti di settore',
    readGuide: 'Leggi Guida',
    newsletterTitle: 'Aggiornamenti su Nuovi Arrivi e Offerte Flash',
    newsletterSub: 'Ricevi avvisi mirati per reparto, liquidazioni e guide tecniche.',
    subscribeBtn: 'Iscriviti Ora',
    subscribedSuccess: 'Iscrizione confermata. Preferenze salvate.',
    recentPurchases: 'Attività Verificata Recente',
  },
  es: {
    categories: 'Categorías',
    brands: 'Marcas',
    compare: 'Comparar',
    wishlist: 'Favoritos',
    orders: 'Pedidos',
    admin: 'Admin',
    signIn: 'Iniciar Sesión',
    account: 'Cuenta',
    cart: 'Carrito',
    searchPlaceholder: 'Buscar productos, SKU, código, marca o especificaciones...',
    go: 'Ir',
    browseCatalog: 'Explorar Catálogo Live',
    exploreCategories: 'Explorar Categorías',
    addToCart: 'Añadir al Carrito',
    add: 'Añadir',
    outOfStock: 'Agotado',
    lowStock: 'Stock Bajo',
    inStock: 'En Stock',
    backorder: 'Bajo Pedido',
    unavailable: 'No Disponible',
    quickView: 'Vista Rápida',
    quote: 'Cotización',
    cards: 'Tarjetas',
    table: 'Tabla',
    list: 'Lista',
    featuredCategories: 'Categorías Destacadas',
    featuredCategoriesSub: 'Departamentos y subcategorías sincronizados en tiempo real desde Firestore',
    liveCatalogTitle: 'Catálogo Live Firestore',
    commercialTableTitle: 'Tabla Completa de Precios y Especificaciones',
    commercialTableSubtitle:
      'Tabla comercial ordenable y filtrable con descripciones técnicas detalladas en EUR (€).',
    viewAllCategories: 'Ver todas las categorías',
    viewAll: 'Ver todo',
    openFullCatalog: 'Abrir Catálogo Completo',
    detailedSpecs: 'Especificaciones Técnicas Detalladas',
    productOverview: 'Descripción Completa y Dossier Técnico',
    productOverviewSub: 'Especificaciones completas de compra y documentación técnica del producto',
    productHighlights: 'Puntos Clave del Producto',
    procurementSummary: 'Resumen de Compra',
    shippingDispatch: 'Envío y Logística',
    warrantyReturns: 'Garantía y Devoluciones',
    waitingTitle: 'Cargando Productos Live desde Cloud Firestore',
    waitingSubtitle:
      'Mientras se cargan los productos desde Firestore y Firebase Storage, explore las categorías o cambie el idioma del catálogo abajo.',
    waitingStepFirestore: 'Conectando con productos en Cloud Firestore',
    waitingStepStorage: 'Cargando imágenes verificadas de producto',
    waitingStepEnrich: 'Aplicando precios en EUR, especificaciones técnicas y traducciones',
    waitingBrowseWhileWait: 'Explorar Categorías e Idiomas Mientras Carga',
    allDepartments: 'Todos los Departamentos',
    sortBy: 'Ordenar por',
    previous: 'Anterior',
    next: 'Siguiente',
    pageLabel: 'Página',
    ofLabel: 'de',
    productsLabel: 'productos',
    rowsPerPage: 'filas / página',
    filterTablePlaceholder: 'Filtrar tabla por SKU, modelo, especificación o palabra clave...',
    selectLanguage: 'Idioma',
    heroOverline: 'Supplies For Sales · Marketplace B2B y Comercial · Inventario Live Firestore',
    heroTitle: 'Diseñado para compras industriales, flotas comerciales y suministro profesional.',
    heroSubtitle:
      'Explore todos los productos en vivo desde Firestore en vehículos eléctricos utilitarios, esparcidores, maquinaria agrícola y ferretería industrial en EUR.',
    activeProductsStat: 'Productos Activos',
    dynamicCategoriesStat: 'Categorías Dinámicas',
    verifiedBrandsStat: 'Marcas Verificadas',
    stockSyncStat: 'Sincronización Stock y Precio',
    pillarDispatch: 'Envío multialmacén con reserva de stock en tiempo real',
    pillarInvoicing: 'Cotizaciones B2B verificadas, facturación comercial y seguimiento',
    pillarTaxonomy: 'Indexación de categorías en 4 niveles lista para Google Merchant Center',
    newArrivals: 'Novedades',
    newArrivalsSub: 'Inventario incorporado recientemente en todos los departamentos',
    bestSellers: 'Más Vendidos',
    bestSellersSub: 'Referencias comerciales más solicitadas del catálogo',
    trendingProducts: 'Productos en Tendencia',
    trendingProductsSub: 'Equipos con mayor demanda esta semana',
    dealsPromotions: 'Ofertas y Promociones',
    dealsPromotionsSub: 'Descuentos activos y ahorro por volumen',
    homepageFeatured: 'Equipos y Suministros Destacados',
    homepageFeaturedSub: 'Selección curada de equipamiento comercial',
    clearance: 'Liquidación y Excedentes',
    clearanceSub: 'Inventario con descuento listo para envío inmediato',
    seasonal: 'Destacados de Temporada',
    seasonalSub: 'Maquinaria estacional, exteriores y suministros clave',
    recentlyViewed: 'Vistos Recientemente',
    recentlyViewedSub: 'Retome su selección anterior',
    featuredBrands: 'Marcas Destacadas',
    featuredBrandsSub: 'Fabricantes autorizados y socios comerciales',
    brandDirectory: 'Directorio de marcas',
    verifiedReviews: 'Reseñas de Clientes Verificadas',
    verifiedReviewsSub: 'Opiniones moderadas de compradores verificados',
    showMore: 'Mostrar más',
    remaining: 'restantes',
    loadAllProducts: 'Cargar Todos los Productos',
    browseWithFilters: 'Explorar con Filtros',
    unitPrice: 'Precio Unitario',
    catalogSku: 'SKU Catálogo',
    taxClassLabel: 'Clasificación Fiscal / IVA',
    availabilityLabel: 'Disponibilidad',
    unitsReady: 'Unidades Listas',
    physicalCompliance: 'Datos Físicos y Conformidad',
    warrantyLabel: 'Garantía',
    originLabel: 'País de Origen',
    weightLabel: 'Peso',
    dimensionsLabel: 'Dimensiones (L×An×Al)',
    attributesLabel: 'Atributos',
    frequentlyBoughtTogether: 'Comprados Frecuentemente Juntos',
    similarProducts: 'Productos Similares y Accesorios',
    customerReviews: 'Reseñas de Clientes',
    qaSectionTitle: 'Preguntas y Respuestas',
    relatedCategories: 'Categorías Relacionadas',
    quoteAvailable: 'Cotización Disponible',
    saleLabel: 'Oferta',
    productTableCol: 'Producto y Resumen Técnico Detallado',
    stockTableCol: 'Stock',
    priceEurTableCol: 'Precio (EUR)',
    actionsTableCol: 'Acciones',
    categoryTableCol: 'Categoría y Clase',
    departments: 'Departamentos',
    brandsDirectory: 'Directorio de Marcas',
    myOrders: 'Mis Pedidos',
    policiesTitle: 'Políticas y Compras',
    aboutUs: 'Sobre Nosotros',
    shippingPolicy: 'Información de Envío',
    returnsPolicy: 'Política de Devoluciones',
    orderTracking: 'Pedidos y Cotizaciones',
    footerTagline:
      'Marketplace empresarial para flotas eléctricas utilitarias, esparcidores comerciales, maquinaria agrícola y suministro industrial europeo.',
    notifications: 'Notificaciones',
    support: 'Soporte',
    helpCentre: 'Centro de Ayuda',
    contactUs: 'Contáctanos',
    privacyPolicy: 'Política de Privacidad',
    termsConditions: 'Términos y Condiciones',
    homeLabel: 'Inicio',
    searchLabel: 'Buscar',
    shopByDepartment: 'Comprar por Departamento',
    shopByDepartmentSub: 'Acceso directo a departamentos de hogar, oficina, comercio e industria',
    flashSales: 'Ventas Flash',
    flashSalesSub: 'Campañas programadas con inicio y cierre automático',
    limitedTimeDeals: 'Ofertas por Tiempo Limitado',
    limitedTimeDealsSub: 'Descuentos verificados con control de inventario en tiempo real',
    recommendedForYou: 'Personalizado para Ti',
    recommendedForYouSub: 'Recomendaciones adaptadas a tu historial reciente y preferencias',
    popularThisWeek: 'Popular Esta Semana',
    customersAlsoBought: 'Clientes También Compraron',
    categoryShowcases: 'Escaparates por Categoría',
    categoryShowcasesSub: 'Lo más vendido, mejor valorado y ofertas especiales en cada categoría',
    topRated: 'Mejor Valorados',
    specialOffers: 'Ofertas Especiales',
    shopNow: 'Comprar Ahora',
    shopBrand: 'Ver Marca',
    popularProducts: 'Populares',
    customerTrustTitle: 'Por Qué Comprar en Supplies For Sales',
    newsBuyingGuides: 'Noticias y Guías de Compra',
    newsBuyingGuidesSub: 'Comparativas de equipos, asesoramiento técnico y novedades del sector',
    readGuide: 'Leer Guía',
    newsletterTitle: 'Recibe Novedades, Ventas Flash y Precios B2B',
    newsletterSub: 'Suscríbete para recibir alertas de departamentos, liquidaciones y guías.',
    subscribeBtn: 'Suscribirse',
    subscribedSuccess: 'Suscripción confirmada. Tus preferencias han sido guardadas.',
    recentPurchases: 'Actividad Reciente Verificada',
  },
  de: {
    categories: 'Kategorien',
    brands: 'Marken',
    compare: 'Vergleichen',
    wishlist: 'Merkliste',
    orders: 'Bestellungen',
    admin: 'Admin',
    signIn: 'Anmelden',
    account: 'Konto',
    cart: 'Warenkorb',
    searchPlaceholder: 'Produkte, SKU, Barcode, Marke oder Daten suchen...',
    go: 'Suchen',
    browseCatalog: 'Live-Katalog ansehen',
    exploreCategories: 'Kategorien entdecken',
    addToCart: 'In den Warenkorb',
    add: 'Hinzufügen',
    outOfStock: 'Nicht vorrätig',
    lowStock: 'Geringer Bestand',
    inStock: 'Auf Lager',
    backorder: 'Nachbestellung',
    unavailable: 'Nicht verfügbar',
    quickView: 'Schnellansicht',
    quote: 'Angebot',
    cards: 'Karten',
    table: 'Tabelle',
    list: 'Liste',
    featuredCategories: 'Top-Kategorien',
    featuredCategoriesSub: 'Dynamisch aus Cloud Firestore synchronisierte Abteilungen und Unterkategorien',
    liveCatalogTitle: 'Live-Firestore-Katalog',
    commercialTableTitle: 'Vollständige Preis- & Spezifikationstabelle',
    commercialTableSubtitle:
      'Filter- und sortierbare Beschaffungstabelle mit ausführlichen technischen Daten in EUR (€).',
    viewAllCategories: 'Alle Kategorien ansehen',
    viewAll: 'Alle ansehen',
    openFullCatalog: 'Vollständigen Katalog öffnen',
    detailedSpecs: 'Detaillierte Spezifikationen',
    productOverview: 'Vollständige Produktübersicht & Technisches Dossier',
    productOverviewSub: 'Vollständige Beschaffungsspezifikationen und technische Produktdokumentation',
    productHighlights: 'Produkthighlights',
    procurementSummary: 'Beschaffungsübersicht',
    shippingDispatch: 'Versand & Logistik',
    warrantyReturns: 'Garantie & Rückgabe',
    waitingTitle: 'Live-Produkte werden aus Cloud Firestore geladen',
    waitingSubtitle:
      'Während die Produkte aus Firestore und Firebase Storage geladen werden, können Sie unten Kategorien durchsuchen oder die Sprache wechseln.',
    waitingStepFirestore: 'Verbindung zu Cloud-Firestore-Produkten',
    waitingStepStorage: 'Verifizierte Produktbilder werden geladen',
    waitingStepEnrich: 'EUR-Preise, technische Daten & Übersetzungen laden',
    waitingBrowseWhileWait: 'Kategorien & Sprachen während des Ladens durchsuchen',
    allDepartments: 'Alle Abteilungen',
    sortBy: 'Sortieren nach',
    previous: 'Zurück',
    next: 'Weiter',
    pageLabel: 'Seite',
    ofLabel: 'von',
    productsLabel: 'Produkte',
    rowsPerPage: 'Zeilen / Seite',
    filterTablePlaceholder: 'Nach SKU, Modell, Spezifikation oder Stichwort filtern...',
    selectLanguage: 'Sprache',
    heroOverline: 'Supplies For Sales · B2B- & Handelsmarktplatz · Live-Firestore-Bestand',
    heroTitle: 'Entwickelt für Industriebeschaffung, Flottenbetrieb und Gewerbe.',
    heroSubtitle:
      'Entdecken Sie alle Live-Produkte aus Firestore in den Bereichen Elektro-Nutzfahrzeuge, Streuer, Bodenpflegemaschinen und Industrietechnik in EUR.',
    activeProductsStat: 'Aktive Produkte',
    dynamicCategoriesStat: 'Dynamische Kategorien',
    verifiedBrandsStat: 'Verifizierte Marken',
    stockSyncStat: 'Bestands- & Preissync',
    pillarDispatch: 'Multi-Lager-Versand mit Live-Bestandsreservierung',
    pillarInvoicing: 'Verifizierte B2B-Angebote, Handelsrechnungen & Sendungsverfolgung',
    pillarTaxonomy: '4-stufige Kategorie-Indexierung & Google Merchant Center bereit',
    newArrivals: 'Neuheiten',
    newArrivalsSub: 'Kürzlich hinzugefügter Bestand aus allen Abteilungen',
    bestSellers: 'Bestseller',
    bestSellersSub: 'Meistbestellte Gewerbe- und Handelsartikel',
    trendingProducts: 'Gefragte Produkte',
    trendingProductsSub: 'Stark nachgefragte Artikel dieser Woche',
    dealsPromotions: 'Angebote & Rabatte',
    dealsPromotionsSub: 'Aktuelle Preisnachlässe und Mengenvorteile',
    homepageFeatured: 'Ausgewählte Geräte & Ausstattung',
    homepageFeaturedSub: 'Kuratierte Ausrüstung für höchste Ansprüche',
    clearance: 'Restposten & Abverkauf',
    clearanceSub: 'Sofort versandfertiger Aktionsbestand',
    seasonal: 'Saisonale Highlights',
    seasonalSub: 'Saisonale Maschinen und Außenausstattung',
    recentlyViewed: 'Zuletzt angesehen',
    recentlyViewedSub: 'Nahtlos weiterstöbern',
    featuredBrands: 'Top-Marken',
    featuredBrandsSub: 'Autorisierte Hersteller und Handelspartner',
    brandDirectory: 'Markenverzeichnis',
    verifiedReviews: 'Verifizierte Kundenbewertungen',
    verifiedReviewsSub: 'Geprüftes Feedback von verifizierten Käufern',
    showMore: 'Mehr anzeigen',
    remaining: 'verbleibend',
    loadAllProducts: 'Alle Produkte laden',
    browseWithFilters: 'Mit Filtern stöbern',
    unitPrice: 'Stückpreis',
    catalogSku: 'Katalog-SKU',
    taxClassLabel: 'Steuerklasse',
    availabilityLabel: 'Verfügbarkeit',
    unitsReady: 'Einheiten verfügbar',
    physicalCompliance: 'Maße & Konformitätsdaten',
    warrantyLabel: 'Garantie',
    originLabel: 'Herkunftsland',
    weightLabel: 'Gewicht',
    dimensionsLabel: 'Abmessungen (L×B×H)',
    attributesLabel: 'Attribute',
    frequentlyBoughtTogether: 'Oft zusammen gekauft',
    similarProducts: 'Ähnliche Produkte & Zubehör',
    customerReviews: 'Kundenbewertungen',
    qaSectionTitle: 'Fragen & Antworten',
    relatedCategories: 'Verwandte Kategorien',
    quoteAvailable: 'Auf Anfrage',
    saleLabel: 'Angebot',
    productTableCol: 'Produkt & Detaillierte Spezifikation',
    stockTableCol: 'Bestand',
    priceEurTableCol: 'Preis (EUR)',
    actionsTableCol: 'Aktionen',
    categoryTableCol: 'Kategorie & Klasse',
    departments: 'Abteilungen',
    brandsDirectory: 'Markenverzeichnis',
    myOrders: 'Meine Bestellungen',
    policiesTitle: 'Richtlinien & Beschaffung',
    aboutUs: 'Über uns',
    shippingPolicy: 'Versandinformationen',
    returnsPolicy: 'Rückgaberecht',
    orderTracking: 'Bestellungen & Angebote',
    footerTagline:
      'Professioneller Marktplatz für Elektro-Nutzfahrzeuge, gewerbliche Streuer, Bodenpflegemaschinen und europäischen Industriebedarf.',
    notifications: 'Mitteilungen',
    support: 'Support',
    helpCentre: 'Hilfecenter',
    contactUs: 'Kontakt',
    privacyPolicy: 'Datenschutz',
    termsConditions: 'AGB',
    homeLabel: 'Start',
    searchLabel: 'Suche',
    shopByDepartment: 'Nach Abteilungen einkaufen',
    shopByDepartmentSub: 'Direkteinstieg in alle Handels-, Büro- und Industrieabteilungen',
    flashSales: 'Flash-Sales',
    flashSalesSub: 'Zeitgesteuerte Aktionsfenster mit Echtzeit-Countdown',
    limitedTimeDeals: 'Zeitlich begrenzte Angebote',
    limitedTimeDealsSub: 'Aktive Rabatte mit Live-Restbestand',
    recommendedForYou: 'Für Sie empfohlen',
    recommendedForYouSub: 'Intelligente Empfehlungen basierend auf Ihrem Such- und Ansichtsverlauf',
    popularThisWeek: 'Diese Woche beliebt',
    customersAlsoBought: 'Kunden kauften auch',
    categoryShowcases: 'Kategorie-Showcases',
    categoryShowcasesSub: 'Top-Seller, beste Bewertungen und Sonderangebote je Hauptkategorie',
    topRated: 'Bestbewertet',
    specialOffers: 'Sonderangebote',
    shopNow: 'Jetzt entdecken',
    shopBrand: 'Marke entdecken',
    popularProducts: 'Beliebt',
    customerTrustTitle: 'Warum Geschäftskunden Supplies For Sales vertrauen',
    newsBuyingGuides: 'Ratgeber & Branchennews',
    newsBuyingGuidesSub: 'Produktvergleiche, Einkaufsberatung und technische Updates',
    readGuide: 'Ratgeber lesen',
    newsletterTitle: 'Keine Flash-Sales und Neuzugänge mehr verpassen',
    newsletterSub: 'Erhalten Sie Abteilungs-Updates, Abverkaufshinweise und Einkaufsratgeber.',
    subscribeBtn: 'Abonnieren',
    subscribedSuccess: 'Anmeldung bestätigt. Ihre Präferenzen wurden gespeichert.',
    recentPurchases: 'Aktuelle Käufe & Aktivität',
  },
  fr: {
    categories: 'Catégories',
    brands: 'Marques',
    compare: 'Comparer',
    wishlist: 'Favoris',
    orders: 'Commandes',
    admin: 'Admin',
    signIn: 'Connexion',
    account: 'Compte',
    cart: 'Panier',
    searchPlaceholder: 'Rechercher produits, SKU, marque ou fiche technique...',
    go: 'Aller',
    browseCatalog: 'Parcourir le Catalogue Live',
    exploreCategories: 'Explorer les Catégories',
    addToCart: 'Ajouter au Panier',
    add: 'Ajouter',
    outOfStock: 'Rupture de Stock',
    lowStock: 'Stock Limité',
    inStock: 'En Stock',
    backorder: 'Sur Commande',
    unavailable: 'Indisponible',
    quickView: 'Aperçu Rapide',
    quote: 'Devis',
    cards: 'Cartes',
    table: 'Tableau',
    list: 'Liste',
    featuredCategories: 'Catégories Vedettes',
    featuredCategoriesSub: 'Départements et sous-catégories synchronisés en temps réel depuis Firestore',
    liveCatalogTitle: 'Catalogue Live Firestore',
    commercialTableTitle: 'Tableau Complet des Prix et Spécifications',
    commercialTableSubtitle:
      'Tableau achats triable et filtrable avec fiches techniques détaillées en EUR (€).',
    viewAllCategories: 'Voir toutes les catégories',
    viewAll: 'Tout voir',
    openFullCatalog: 'Ouvrir le Catalogue Complet',
    detailedSpecs: 'Spécifications Techniques Détaillées',
    productOverview: 'Présentation Complète & Dossier Technique',
    productOverviewSub: 'Spécifications d’approvisionnement complètes et documentation technique',
    productHighlights: 'Points Forts du Produit',
    procurementSummary: 'Synthèse Achats',
    shippingDispatch: 'Expédition & Logistique',
    warrantyReturns: 'Garantie & Retours',
    waitingTitle: 'Chargement des Produits Live depuis Cloud Firestore',
    waitingSubtitle:
      'Pendant le chargement des produits depuis Firestore et Firebase Storage, parcourez nos catégories ou changez de langue ci-dessous.',
    waitingStepFirestore: 'Connexion aux produits Cloud Firestore',
    waitingStepStorage: 'Chargement des images produits vérifiées',
    waitingStepEnrich: 'Application des prix EUR, fiches techniques et traductions',
    waitingBrowseWhileWait: 'Explorer Catégories et Langues en Attendant',
    allDepartments: 'Tous les Départements',
    sortBy: 'Trier par',
    previous: 'Précédent',
    next: 'Suivant',
    pageLabel: 'Page',
    ofLabel: 'sur',
    productsLabel: 'produits',
    rowsPerPage: 'lignes / page',
    filterTablePlaceholder: 'Filtrer par SKU, modèle, caractéristique ou mot-clé...',
    selectLanguage: 'Langue',
    heroOverline: 'Supplies For Sales · Marketplace B2B & Professionnelle · Inventaire Live Firestore',
    heroTitle: 'Conçu pour les achats industriels, flottes professionnelles et équipements.',
    heroSubtitle:
      'Explorez tous les produits en direct depuis Firestore : véhicules utilitaires électriques, épandeurs, machines agricoles et quincaillerie industrielle en EUR.',
    activeProductsStat: 'Produits Actifs',
    dynamicCategoriesStat: 'Nœuds de Catégories',
    verifiedBrandsStat: 'Marques Vérifiées',
    stockSyncStat: 'Synchro Stock & Prix',
    pillarDispatch: 'Expédition multi-entrepôts avec réservation de stock en temps réel',
    pillarInvoicing: 'Devis B2B vérifiés, facturation commerciale et suivi des commandes',
    pillarTaxonomy: 'Indexation à 4 niveaux et compatibilité Google Merchant Center',
    newArrivals: 'Nouveautés',
    newArrivalsSub: 'Nouveaux équipements ajoutés dans tous les départements',
    bestSellers: 'Meilleures Ventes',
    bestSellersSub: 'Références professionnelles les plus commandées',
    trendingProducts: 'Produits Tendances',
    trendingProductsSub: 'Équipements à forte demande cette semaine',
    dealsPromotions: 'Offres & Promotions',
    dealsPromotionsSub: 'Remises actives et économies sur volume',
    homepageFeatured: 'Équipements & Fournitures Vedettes',
    homepageFeaturedSub: 'Sélection d’équipements professionnels haute performance',
    clearance: 'Déstockage & Fin de Série',
    clearanceSub: 'Inventaire remisé prêt pour expédition immédiate',
    seasonal: 'Sélection Saisonnière',
    seasonalSub: 'Équipements saisonniers, extérieurs et essentiels pro',
    recentlyViewed: 'Consultés Récemment',
    recentlyViewedSub: 'Reprenez votre sélection',
    featuredBrands: 'Marques Vedettes',
    featuredBrandsSub: 'Fabricants agréés et partenaires commerciaux',
    brandDirectory: 'Annuaire des marques',
    verifiedReviews: 'Avis Clients Vérifiés',
    verifiedReviewsSub: 'Retours modérés d’acheteurs vérifiés',
    showMore: 'Afficher plus',
    remaining: 'restants',
    loadAllProducts: 'Charger Tous les Produits',
    browseWithFilters: 'Parcourir avec Filtres',
    unitPrice: 'Prix Unitaire',
    catalogSku: 'SKU Catalogue',
    taxClassLabel: 'Régime Fiscal / TVA',
    availabilityLabel: 'Disponibilité',
    unitsReady: 'Unités Prêtes',
    physicalCompliance: 'Données Physiques & Conformité',
    warrantyLabel: 'Garantie',
    originLabel: 'Pays d’Origine',
    weightLabel: 'Poids',
    dimensionsLabel: 'Dimensions (L×l×H)',
    attributesLabel: 'Attributs',
    frequentlyBoughtTogether: 'Fréquemment Achetés Ensemble',
    similarProducts: 'Produits Similaires & Accessoires',
    customerReviews: 'Avis Clients',
    qaSectionTitle: 'Questions & Réponses',
    relatedCategories: 'Catégories Associées',
    quoteAvailable: 'Sur Devis',
    saleLabel: 'Promo',
    productTableCol: 'Produit & Résumé Technique Détaillé',
    stockTableCol: 'Stock',
    priceEurTableCol: 'Prix (EUR)',
    actionsTableCol: 'Actions',
    categoryTableCol: 'Catégorie & Classe',
    departments: 'Départements',
    brandsDirectory: 'Annuaire des Marques',
    myOrders: 'Mes Commandes',
    policiesTitle: 'Politiques & Achats',
    aboutUs: 'À Propos',
    shippingPolicy: 'Informations d’Expédition',
    returnsPolicy: 'Politique de Retour',
    orderTracking: 'Suivi Commandes & Devis',
    footerTagline:
      'Marketplace professionnelle pour flottes électriques utilitaires, épandeurs commerciaux, machines agricoles et fournitures industrielles européennes.',
    notifications: 'Notifications',
    support: 'Support',
    helpCentre: 'Centre d’Aide',
    contactUs: 'Contact',
    privacyPolicy: 'Confidentialité',
    termsConditions: 'Conditions Générales',
    homeLabel: 'Accueil',
    searchLabel: 'Recherche',
    shopByDepartment: 'Acheter par Rayon',
    shopByDepartmentSub: 'Accès direct aux équipements grand public, bureau et industrie',
    flashSales: 'Ventes Flash',
    flashSalesSub: 'Campagnes planifiées avec compte à rebours automatique en direct',
    limitedTimeDeals: 'Offres à Durée Limitée',
    limitedTimeDealsSub: 'Remises vérifiées avec suivi des stocks restants',
    recommendedForYou: 'Recommandé pour Vous',
    recommendedForYouSub: 'Suggestions personnalisées selon vos consultations et recherches récentes',
    popularThisWeek: 'Populaire Cette Semaine',
    customersAlsoBought: 'Les Clients Ont Aussi Acheté',
    categoryShowcases: 'Vitrines par Catégorie',
    categoryShowcasesSub: 'Meilleures ventes, articles les mieux notés et offres spéciales par rayon',
    topRated: 'Mieux Notés',
    specialOffers: 'Offres Spéciales',
    shopNow: 'Découvrir',
    shopBrand: 'Voir la Marque',
    popularProducts: 'Populaires',
    customerTrustTitle: 'La Confiance Supplies For Sales',
    newsBuyingGuides: 'Actualités & Guides d’Achat',
    newsBuyingGuidesSub: 'Comparatifs techniques, conseils d’achat et actualités du secteur',
    readGuide: 'Lire le Guide',
    newsletterTitle: 'Restez Informé des Ventes Flash et Nouveautés',
    newsletterSub: 'Recevez nos alertes par rayon, déstockages et guides techniques.',
    subscribeBtn: 'S’abonner',
    subscribedSuccess: 'Inscription confirmée. Vos préférences sont enregistrées.',
    recentPurchases: 'Activité Récente Vérifiée',
  },
};

export function getUiText(lang: SupportedLanguage): UiDictionary {
  return UI_TRANSLATIONS[lang] || EXTRA_UI_TRANSLATIONS[lang] || UI_TRANSLATIONS.en;
}

const EXTRA_UI_TRANSLATIONS: Partial<Record<SupportedLanguage, UiDictionary>> = {
  nl: {
    ...UI_TRANSLATIONS.en,
    categories: 'Categorieën',
    brands: 'Merken',
    compare: 'Vergelijken',
    wishlist: 'Verlanglijst',
    orders: 'Bestellingen',
    signIn: 'Inloggen',
    account: 'Account',
    cart: 'Winkelwagen',
    searchPlaceholder: 'Zoek producten, SKU, merk of specificaties...',
    go: 'Zoek',
    browseCatalog: 'Catalogus Bekijken',
    exploreCategories: 'Categorieën Verkennen',
    addToCart: 'In Winkelwagen',
    add: 'Toevoegen',
    outOfStock: 'Uitverkocht',
    lowStock: 'Beperkte Voorraad',
    inStock: 'Op Voorraad',
    backorder: 'Nabestelling',
    unavailable: 'Niet Beschikbaar',
    quickView: 'Snelbekijken',
    quote: 'Offerte',
    selectLanguage: 'Taal',
    detailedSpecs: 'Technische Specificaties',
    productOverview: 'Productoverzicht & Technische Gegevens',
    shippingDispatch: 'Verzending & Levering',
    warrantyReturns: 'Garantie & Retourneren',
    featuredCategories: 'Uitgelichte Categorieën',
    liveCatalogTitle: 'Live Productcatalogus',
    productsLabel: 'producten',
  },
  pt: {
    ...UI_TRANSLATIONS.en,
    categories: 'Categorias',
    brands: 'Marcas',
    compare: 'Comparar',
    wishlist: 'Favoritos',
    orders: 'Pedidos',
    signIn: 'Entrar',
    account: 'Conta',
    cart: 'Carrinho',
    searchPlaceholder: 'Pesquisar produtos, SKU, marca ou especificações...',
    go: 'Ir',
    browseCatalog: 'Explorar Catálogo',
    exploreCategories: 'Explorar Categorias',
    addToCart: 'Adicionar ao Carrinho',
    add: 'Adicionar',
    outOfStock: 'Esgotado',
    lowStock: 'Stock Baixo',
    inStock: 'Em Stock',
    backorder: 'Por Encomenda',
    unavailable: 'Indisponível',
    quickView: 'Vista Rápida',
    quote: 'Orçamento',
    selectLanguage: 'Idioma',
    detailedSpecs: 'Especificações Técnicas',
    productOverview: 'Visão Geral do Produto',
    shippingDispatch: 'Envio e Entrega',
    warrantyReturns: 'Garantia e Devoluções',
    productsLabel: 'produtos',
  },
  pl: {
    ...UI_TRANSLATIONS.en,
    categories: 'Kategorie',
    brands: 'Marki',
    compare: 'Porównaj',
    wishlist: 'Ulubione',
    orders: 'Zamówienia',
    signIn: 'Zaloguj się',
    account: 'Konto',
    cart: 'Koszyk',
    searchPlaceholder: 'Szukaj produktów, SKU, marki lub specyfikacji...',
    go: 'Szukaj',
    browseCatalog: 'Przeglądaj Katalog',
    exploreCategories: 'Odkryj Kategorie',
    addToCart: 'Do Koszyka',
    add: 'Dodaj',
    outOfStock: 'Brak w magazynie',
    lowStock: 'Niski stan',
    inStock: 'W magazynie',
    backorder: 'Na zamówienie',
    unavailable: 'Niedostępny',
    quickView: 'Szybki podgląd',
    quote: 'Wycena',
    selectLanguage: 'Język',
    detailedSpecs: 'Specyfikacja Techniczna',
    productOverview: 'Przegląd Produktu',
    shippingDispatch: 'Wysyłka i Dostawa',
    warrantyReturns: 'Gwarancja i Zwroty',
    productsLabel: 'produktów',
  },
  sv: {
    ...UI_TRANSLATIONS.en,
    categories: 'Kategorier',
    brands: 'Varumärken',
    compare: 'Jämför',
    wishlist: 'Önskelista',
    orders: 'Beställningar',
    signIn: 'Logga in',
    account: 'Konto',
    cart: 'Varukorg',
    searchPlaceholder: 'Sök produkter, SKU, varumärke eller specifikationer...',
    go: 'Sök',
    addToCart: 'Lägg i varukorg',
    add: 'Lägg till',
    outOfStock: 'Slut i lager',
    inStock: 'I lager',
    selectLanguage: 'Språk',
    detailedSpecs: 'Tekniska Specifikationer',
    productsLabel: 'produkter',
  },
  no: {
    ...UI_TRANSLATIONS.en,
    categories: 'Kategorier',
    brands: 'Merker',
    compare: 'Sammenlign',
    wishlist: 'Ønskeliste',
    orders: 'Bestillinger',
    signIn: 'Logg inn',
    account: 'Konto',
    cart: 'Handlekurv',
    searchPlaceholder: 'Søk etter produkter, SKU, merke eller spesifikasjoner...',
    go: 'Søk',
    addToCart: 'Legg i handlekurv',
    add: 'Legg til',
    outOfStock: 'Ikke på lager',
    inStock: 'På lager',
    selectLanguage: 'Språk',
    detailedSpecs: 'Tekniske Spesifikasjoner',
    productsLabel: 'produkter',
  },
  ro: {
    ...UI_TRANSLATIONS.en,
    categories: 'Categorii',
    brands: 'Mărci',
    compare: 'Compară',
    wishlist: 'Favorite',
    orders: 'Comenzi',
    signIn: 'Autentificare',
    account: 'Cont',
    cart: 'Coș',
    searchPlaceholder: 'Caută produse, SKU, marcă sau specificații...',
    go: 'Caută',
    addToCart: 'Adaugă în Coș',
    add: 'Adaugă',
    outOfStock: 'Stoc Epuizat',
    inStock: 'În Stoc',
    selectLanguage: 'Limbă',
    detailedSpecs: 'Specificații Tehnice',
    productsLabel: 'produse',
  },
};

export function getLocaleForLanguage(lang: SupportedLanguage): string {
  return SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.locale || 'en-IE';
}

const CATEGORY_NAME_MAP: Record<string, Partial<Record<SupportedLanguage, string>>> = {
  cat_electric_vehicles: {
    en: 'Electric Utility Vehicles',
    it: 'Veicoli Elettrici Commerciali',
    es: 'Vehículos Eléctricos Utilitarios',
    de: 'Elektrische Nutzfahrzeuge',
    fr: 'Véhicules Utilitaires Électriques',
  },
  cat_turf_spreaders: {
    en: 'Commercial Spreaders & Turf Care',
    it: 'Spandiconcime e Cura del Prato',
    es: 'Esparcidores y Cuidado del Césped',
    de: 'Gewerbliche Streuer & Rasenpflege',
    fr: 'Épandeurs et Entretien des Gazons',
  },
  cat_commercial_equipment: {
    en: 'Groundcare & Agricultural Machinery',
    it: 'Macchine Agricole e Manutenzione Terreni',
    es: 'Maquinaria Agrícola y de Terrenos',
    de: 'Bodenpflege- & Landmaschinen',
    fr: 'Machines Agricoles et Entretien Sols',
  },
  cat_industrial_supplies: {
    en: 'Commercial Hardware & Fleet Parts',
    it: 'Ferramenta Industriale e Ricambi Flotta',
    es: 'Ferretería Industrial y Repuestos',
    de: 'Industrie-Hardware & Flottenteile',
    fr: 'Quincaillerie Industrielle & Pièces',
  },
  cat_ev_campus_carts: {
    en: 'Resort, Golf & Campus Utility Carts',
    it: 'Golf Cart e Navette Struttura',
    es: 'Carros Utilitarios de Campus y Resort',
    de: 'Campus- & Resort-Elektrofahrzeuge',
    fr: 'Voiturettes de Campus et Hôtellerie',
  },
  cat_ev_cargo_fleets: {
    en: 'Cargo Bed & Facility Haulers',
    it: 'Veicoli Cassonati per Logistica',
    es: 'Vehículos de Carga e Instalaciones',
    de: 'Transport- & Pritschenfahrzeuge',
    fr: 'Utilitaires Benne & Logistique',
  },
  cat_spreaders_pto: {
    en: 'Tractor PTO & 3-Point Spreaders',
    it: 'Spandiconcime Portati PTO 3 Punti',
    es: 'Abonadoras Pendulares y Toma de Fuerza',
    de: 'Zapfwellen- & Dreipunktstreuer',
    fr: 'Épandeurs Prise de Force 3 Points',
  },
  cat_spreaders_walk_ride: {
    en: 'Ride-On & Stainless Rotary Spreaders',
    it: 'Spandiconcime Inox e Semoventi',
    es: 'Esparcidores Inoxidables y Autopropulsados',
    de: 'Aufsitz- & Edelstahl-Schleuderstreuer',
    fr: 'Épandeurs Inox et Autoportés',
  },
  cat_mower_decks: {
    en: 'Wide-Swath Mower Decks & Attachments',
    it: 'Piatti di Taglio Larghi e Attacchi',
    es: 'Plataformas de Corte Ancho y Accesorios',
    de: 'Großflächen-Mähdecks & Anbaugeräte',
    fr: 'Plateaux de Coupe Large & Accessoires',
  },
  cat_field_implements: {
    en: 'Field Implements & Row Equipment',
    it: 'Attrezzature da Campo Serie ROW',
    es: 'Implementos Agrícolas Serie ROW',
    de: 'Feldgeräte & Reihenausrüstung',
    fr: 'Équipements de Terrain Série ROW',
  },
  cat_fleet_drivetrain: {
    en: 'OEM Drivetrain, Electrical & Chassis Parts',
    it: 'Ricambi Trasmissione, Elettrica e Telaio',
    es: 'Repuestos OEM de Transmisión y Chasis',
    de: 'Antriebs-, Elektro- & Fahrwerksteile',
    fr: 'Pièces Transmission, Électrique & Châssis',
  },
  cat_commercial_fasteners: {
    en: 'Workshop Consumables & Direct Assemblies',
    it: 'Componenti Officina e Ricambi Diretti',
    es: 'Consumibles de Taller y Ensamblajes',
    de: 'Werkstattbedarf & Direktbaugruppen',
    fr: 'Consommables Atelier & Sous-ensembles',
  },
};

export function translateCategoryName(
  categoryId: string,
  fallbackName: string,
  lang: SupportedLanguage
): string {
  const row = CATEGORY_NAME_MAP[categoryId];
  if (row && row[lang]) return row[lang];
  return fallbackName;
}
