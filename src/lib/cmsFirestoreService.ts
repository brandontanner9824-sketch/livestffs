import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import {
  ALL_LANGUAGE_CODES,
  buildLocalizedPath,
  buildLocalizedProductPath,
  type SupportedLanguage,
} from './i18n';
import { buildCanonicalUrl, CANONICAL_SITE_ORIGIN } from './siteIdentity';
import type { Brand, Category, Product } from '../types/ecommerce';
import type {
  CmsApprovalStatus,
  CmsPageEntity,
  CmsPlatformState,
  ContentAnalyticEntity,
  EditorialContentEntity,
  EmailTemplateEntity,
  FaqEntryEntity,
  HomepageSectionEntity,
  HomepageSectionKey,
  MarketingCampaignEntity,
  MarketingSegmentEntity,
  MediaAssetEntity,
  NewsletterSubscriberEntity,
  NotificationBroadcastEntity,
  PromotionEntity,
  TargetedBannerEntity,
} from '../types/cms';

const CMS_STORAGE_KEY = 'sfs_cms_platform_v1';

const SECTION_LABELS: Record<
  SupportedLanguage,
  Record<HomepageSectionKey, { title: string; subtitle: string; ctaLabel: string }>
> = {
  en: {
    hero_banners: { title: 'Hero Banners & Campaigns', subtitle: 'Primary commercial promotions and featured equipment showcases', ctaLabel: 'Shop Catalog' },
    value_pillars: { title: 'Operational Value Pillars', subtitle: 'Fast EU dispatch, formal VAT invoicing, and direct technical warranty', ctaLabel: 'Learn More' },
    featured_categories: { title: 'Featured Categories', subtitle: 'Browse active departments synced directly from warehouse inventory', ctaLabel: 'All Categories' },
    flash_deals: { title: 'Flash Deals & Trade Offers', subtitle: 'Time-limited promotional markdowns across live stock', ctaLabel: 'View Deals' },
    trending_products: { title: 'Trending Equipment', subtitle: 'High-demand items across commercial buyers right now', ctaLabel: 'Browse All' },
    new_arrivals: { title: 'New Arrivals', subtitle: 'Latest products added to live warehouse stock', ctaLabel: 'See New Stock' },
    best_sellers: { title: 'Best Sellers', subtitle: 'Top-performing units ordered by fleet and trade accounts', ctaLabel: 'Top Rated' },
    personalized_discovery: { title: 'Recommended For You', subtitle: 'Tailored product discovery from your recent browsing activity', ctaLabel: 'Continue Browsing' },
    category_showcases: { title: 'Category Showcases', subtitle: 'Curated commercial assortments across core departments', ctaLabel: 'Explore Department' },
    featured_brands: { title: 'Verified Partner Brands', subtitle: 'Direct manufacturer lines with genuine parts and coverage', ctaLabel: 'All Brands' },
    catalog_matrix: { title: 'Live Commercial Catalog Matrix', subtitle: 'Complete searchable inventory table with instant spec and quote actions', ctaLabel: 'Open Full Catalog' },
    trust_and_reviews: { title: 'Customer Trust & Reviews', subtitle: 'Verified procurement feedback across EU commercial shipments', ctaLabel: 'Read Reviews' },
    buying_guides: { title: 'Buying Guides & Learning Centre', subtitle: 'Technical selection advice, comparisons, and maintenance guidance', ctaLabel: 'Explore Guides' },
    newsletter: { title: 'Trade Alerts & Newsletter', subtitle: 'Receive back-in-stock alerts, price drops, and wholesale bulletins', ctaLabel: 'Subscribe' },
  },
  de: {
    hero_banners: { title: 'Hero-Banner & Aktionen', subtitle: 'Aktuelle gewerbliche Angebote und hervorgehobene Ausrüstung', ctaLabel: 'Katalog ansehen' },
    value_pillars: { title: 'Leistungsversprechen', subtitle: 'Schneller EU-Versand, ordentliche MwSt.-Rechnungen und Herstellergarantie', ctaLabel: 'Mehr erfahren' },
    featured_categories: { title: 'Ausgewählte Kategorien', subtitle: 'Entdecken Sie aktive Fachabteilungen aus dem Live-Lagerbestand', ctaLabel: 'Alle Kategorien' },
    flash_deals: { title: 'Blitzangebote & Gewerberabatte', subtitle: 'Zeitlich begrenzte Aktionspreise auf lagernde Artikel', ctaLabel: 'Angebote ansehen' },
    trending_products: { title: 'Aktuell gefragt', subtitle: 'Stark nachgefragte Produkte bei gewerblichen Einkäufern', ctaLabel: 'Alle ansehen' },
    new_arrivals: { title: 'Neuheiten', subtitle: 'Frisch eingetroffene Artikel im Live-Bestand', ctaLabel: 'Neuheiten öffnen' },
    best_sellers: { title: 'Bestseller', subtitle: 'Meistbestellte Geräte für Betrieb und Flotte', ctaLabel: 'Top-Artikel' },
    personalized_discovery: { title: 'Empfohlen für Sie', subtitle: 'Passende Produktempfehlungen basierend auf Ihrem Verlauf', ctaLabel: 'Weiter entdecken' },
    category_showcases: { title: 'Kategorie-Highlights', subtitle: 'Ausgewählte Sortimente aus unseren Kernbereichen', ctaLabel: 'Abteilung öffnen' },
    featured_brands: { title: 'Verifizierte Marken', subtitle: 'Direkte Herstellerlinien mit Originalteilen und Service', ctaLabel: 'Alle Marken' },
    catalog_matrix: { title: 'Live-Katalogübersicht', subtitle: 'Vollständige Bestandsliste mit Direktanfrage und Schnellbestellung', ctaLabel: 'Zum Katalog' },
    trust_and_reviews: { title: 'Kundenbewertungen & Vertrauen', subtitle: 'Geprüfte Rückmeldungen gewerblicher EU-Kunden', ctaLabel: 'Bewertungen' },
    buying_guides: { title: 'Ratgeber & Kaufberatung', subtitle: 'Technische Auswahlhilfen, Vergleiche und Wartungstipps', ctaLabel: 'Alle Ratgeber' },
    newsletter: { title: 'Newsletter & Preisalarme', subtitle: 'Erhalten Sie Lagerbestandsmeldungen und exklusive Konditionen', ctaLabel: 'Abonnieren' },
  },
  es: {
    hero_banners: { title: 'Banners y Campañas', subtitle: 'Promociones comerciales destacadas y equipamiento principal', ctaLabel: 'Ver Catálogo' },
    value_pillars: { title: 'Garantías de Servicio', subtitle: 'Envío rápido en la UE, facturación con IVA y garantía oficial', ctaLabel: 'Más info' },
    featured_categories: { title: 'Categorías Destacadas', subtitle: 'Explore departamentos activos sincronizados en tiempo real', ctaLabel: 'Todas las Categorías' },
    flash_deals: { title: 'Ofertas Flash Comerciales', subtitle: 'Descuentos por tiempo limitado sobre stock disponible', ctaLabel: 'Ver Ofertas' },
    trending_products: { title: 'Productos en Tendencia', subtitle: 'Equipos con mayor demanda entre compradores profesionales', ctaLabel: 'Ver Todo' },
    new_arrivals: { title: 'Novedades', subtitle: 'Últimas incorporaciones al inventario en almacén', ctaLabel: 'Ver Novedades' },
    best_sellers: { title: 'Más Vendidos', subtitle: 'Unidades líderes elegidas por empresas y flotas', ctaLabel: 'Ver Top Ventas' },
    personalized_discovery: { title: 'Recomendado para Usted', subtitle: 'Selección adaptada a su actividad reciente en el catálogo', ctaLabel: 'Seguir Explorando' },
    category_showcases: { title: 'Selección por Categorías', subtitle: 'Surtidos profesionales de nuestras líneas principales', ctaLabel: 'Explorar' },
    featured_brands: { title: 'Marcas Verificadas', subtitle: 'Fabricantes oficiales con repuestos y soporte directo', ctaLabel: 'Ver Marcas' },
    catalog_matrix: { title: 'Matriz de Catálogo en Vivo', subtitle: 'Tabla técnica completa con cotización instantánea', ctaLabel: 'Abrir Catálogo' },
    trust_and_reviews: { title: 'Confianza y Reseñas', subtitle: 'Opiniones verificadas de envíos comerciales en Europa', ctaLabel: 'Ver Reseñas' },
    buying_guides: { title: 'Guías de Compra y Ayuda', subtitle: 'Comparativas técnicas, consejos de elección y mantenimiento', ctaLabel: 'Explorar Guías' },
    newsletter: { title: 'Boletín y Alertas B2B', subtitle: 'Reciba avisos de reposición, bajadas de precio y ofertas', ctaLabel: 'Suscribirse' },
  },
  fr: {
    hero_banners: { title: 'Bannières & Campagnes', subtitle: 'Promotions commerciales et équipements mis en avant', ctaLabel: 'Voir le Catalogue' },
    value_pillars: { title: 'Engagements Opérationnels', subtitle: 'Expédition UE rapide, facturation TVA et garantie constructeur', ctaLabel: 'En savoir plus' },
    featured_categories: { title: 'Catégories Vedettes', subtitle: 'Parcourez nos rayons actifs synchronisés avec le stock', ctaLabel: 'Toutes les Catégories' },
    flash_deals: { title: 'Ventes Flash Pro', subtitle: 'Remises limitées dans le temps sur les articles en stock', ctaLabel: 'Voir les Offres' },
    trending_products: { title: 'Tendances du Moment', subtitle: 'Articles les plus demandés par les acheteurs professionnels', ctaLabel: 'Tout Voir' },
    new_arrivals: { title: 'Nouveautés', subtitle: 'Derniers produits ajoutés au stock en ligne', ctaLabel: 'Voir les Nouveautés' },
    best_sellers: { title: 'Meilleures Ventes', subtitle: 'Références plébiscitées par nos comptes professionnels', ctaLabel: 'Top Ventes' },
    personalized_discovery: { title: 'Recommandé pour Vous', subtitle: 'Sélection personnalisée selon vos recherches récentes', ctaLabel: 'Continuer' },
    category_showcases: { title: 'Vitrines par Catégorie', subtitle: 'Sélections commerciales de nos départements clés', ctaLabel: 'Explorer' },
    featured_brands: { title: 'Marques Partenaires', subtitle: 'Fabricants vérifiés avec pièces d’origine et support', ctaLabel: 'Toutes les Marques' },
    catalog_matrix: { title: 'Matrice Catalogue en Direct', subtitle: 'Tableau complet avec devis et commande rapide', ctaLabel: 'Ouvrir le Catalogue' },
    trust_and_reviews: { title: 'Avis & Fiabilité Clients', subtitle: 'Retours vérifiés sur nos expéditions professionnelles', ctaLabel: 'Lire les Avis' },
    buying_guides: { title: 'Guides d’Achat & Conseils', subtitle: 'Guides techniques, comparatifs et conseils d’entretien', ctaLabel: 'Voir les Guides' },
    newsletter: { title: 'Newsletter & Alertes Stock', subtitle: 'Recevez nos alertes réassort et tarifs préférentiels', ctaLabel: 'S’abonner' },
  },
  it: {
    hero_banners: { title: 'Banner e Campagne', subtitle: 'Promozioni commerciali principali e attrezzature in evidenza', ctaLabel: 'Sfoglia Catalogo' },
    value_pillars: { title: 'Garanzie Operative', subtitle: 'Spedizione rapida UE, fatturazione IVA e garanzia diretta', ctaLabel: 'Scopri di più' },
    featured_categories: { title: 'Categorie in Evidenza', subtitle: 'Esplora i reparti attivi dal magazzino in tempo reale', ctaLabel: 'Tutte le Categorie' },
    flash_deals: { title: 'Offerte Lampo B2B', subtitle: 'Sconti a tempo limitato sullo stock disponibile', ctaLabel: 'Vedi Offerte' },
    trending_products: { title: 'Prodotti di Tendenza', subtitle: 'Articoli più richiesti dagli acquirenti professionali', ctaLabel: 'Vedi Tutto' },
    new_arrivals: { title: 'Nuovi Arrivi', subtitle: 'Ultimi prodotti inseriti nel magazzino online', ctaLabel: 'Vedi Novità' },
    best_sellers: { title: 'Più Venduti', subtitle: 'Modelli più ordinati da aziende e flotte', ctaLabel: 'Più Richiesti' },
    personalized_discovery: { title: 'Consigliati per Te', subtitle: 'Suggerimenti mirati dalla tua attività recente', ctaLabel: 'Continua' },
    category_showcases: { title: 'Vetrine Categorie', subtitle: 'Assortimenti selezionati dai reparti principali', ctaLabel: 'Esplora' },
    featured_brands: { title: 'Marchi Verificati', subtitle: 'Linee ufficiali con ricambi originali e assistenza', ctaLabel: 'Tutti i Marchi' },
    catalog_matrix: { title: 'Catalogo Tecnico Live', subtitle: 'Tabella completa con preventivo immediato', ctaLabel: 'Apri Catalogo' },
    trust_and_reviews: { title: 'Recensioni e Affidabilità', subtitle: 'Feedback verificato sulle spedizioni commerciali UE', ctaLabel: 'Leggi Recensioni' },
    buying_guides: { title: 'Guide all’Acquisto', subtitle: 'Consigli tecnici, confronti e manutenzione', ctaLabel: 'Esplora Guide' },
    newsletter: { title: 'Newsletter e Avvisi', subtitle: 'Ricevi avvisi di riassortimento e offerte riservate', ctaLabel: 'Iscriviti' },
  },
  nl: {
    hero_banners: { title: 'Hero-banners & Campagnes', subtitle: 'Actuele zakelijke aanbiedingen en uitgelichte apparatuur', ctaLabel: 'Bekijk Catalogus' },
    value_pillars: { title: 'Servicebeloften', subtitle: 'Snelle EU-levering, btw-facturatie en fabrieksgarantie', ctaLabel: 'Meer informatie' },
    featured_categories: { title: 'Uitgelichte Categorieën', subtitle: 'Ontdek actieve afdelingen uit de live voorraad', ctaLabel: 'Alle Categorieën' },
    flash_deals: { title: 'Flash Deals & Zakelijk', subtitle: 'Tijdelijke aanbiedingen op direct leverbare voorraad', ctaLabel: 'Bekijk Deals' },
    trending_products: { title: 'Nu Populair', subtitle: 'Veelgevraagde producten bij zakelijke afnemers', ctaLabel: 'Alles Bekijken' },
    new_arrivals: { title: 'Nieuw Binnen', subtitle: 'Nieuwste toevoegingen aan de live voorraad', ctaLabel: 'Bekijk Nieuw' },
    best_sellers: { title: 'Bestverkocht', subtitle: 'Meest bestelde machines voor bedrijven en wagenparken', ctaLabel: 'Topverkoop' },
    personalized_discovery: { title: 'Aanbevolen voor U', subtitle: 'Persoonlijke suggesties op basis van uw bezoek', ctaLabel: 'Verder Kijken' },
    category_showcases: { title: 'Categorie Showcases', subtitle: 'Geselecteerde assortimenten per vakgebied', ctaLabel: 'Open Afdeling' },
    featured_brands: { title: 'Geverifieerde Merken', subtitle: 'Officiële merken met originele onderdelen en service', ctaLabel: 'Alle Merken' },
    catalog_matrix: { title: 'Live Catalogusoverzicht', subtitle: 'Volledige voorraadtabel met directe offerte-aanvraag', ctaLabel: 'Open Catalogus' },
    trust_and_reviews: { title: 'Klantbeoordelingen', subtitle: 'Geverifieerde reviews over EU-leveringen', ctaLabel: 'Lees Reviews' },
    buying_guides: { title: 'Koopgidsen & Advies', subtitle: 'Technische keuzehulp, vergelijkingen en onderhoud', ctaLabel: 'Bekijk Gidsen' },
    newsletter: { title: 'Nieuwsbrief & Alerts', subtitle: 'Ontvang voorraadmeldingen en zakelijke aanbiedingen', ctaLabel: 'Inschrijven' },
  },
  pt: {
    hero_banners: { title: 'Banners e Campanhas', subtitle: 'Promoções comerciais principais e equipamentos em destaque', ctaLabel: 'Ver Catálogo' },
    value_pillars: { title: 'Pilares de Serviço', subtitle: 'Envio rápido na UE, faturação com IVA e garantia oficial', ctaLabel: 'Saber Mais' },
    featured_categories: { title: 'Categorias em Destaque', subtitle: 'Explore departamentos ativos sincronizados em tempo real', ctaLabel: 'Todas as Categorias' },
    flash_deals: { title: 'Ofertas Relâmpago', subtitle: 'Descontos por tempo limitado sobre stock disponível', ctaLabel: 'Ver Ofertas' },
    trending_products: { title: 'Produtos em Alta', subtitle: 'Equipamentos mais procurados por compradores profissionais', ctaLabel: 'Ver Tudo' },
    new_arrivals: { title: 'Novidades', subtitle: 'Últimas entradas no inventário em armazém', ctaLabel: 'Ver Novidades' },
    best_sellers: { title: 'Mais Vendidos', subtitle: 'Equipamentos líderes escolhidos por contas empresariais', ctaLabel: 'Mais Populares' },
    personalized_discovery: { title: 'Recomendado para Si', subtitle: 'Descoberta personalizada com base no seu histórico', ctaLabel: 'Continuar' },
    category_showcases: { title: 'Destaques por Categoria', subtitle: 'Gamas comerciais selecionadas dos nossos setores', ctaLabel: 'Explorar' },
    featured_brands: { title: 'Marcas Verificadas', subtitle: 'Fabricantes diretos com peças e suporte oficial', ctaLabel: 'Todas as Marcas' },
    catalog_matrix: { title: 'Matriz de Catálogo ao Vivo', subtitle: 'Tabela completa com pedido rápido de orçamento', ctaLabel: 'Abrir Catálogo' },
    trust_and_reviews: { title: 'Confiança e Avaliações', subtitle: 'Comentários verificados sobre entregas na UE', ctaLabel: 'Ver Avaliações' },
    buying_guides: { title: 'Guias de Compra', subtitle: 'Orientação técnica, comparações e manutenção', ctaLabel: 'Explorar Guias' },
    newsletter: { title: 'Newsletter e Alertas', subtitle: 'Receba avisos de reposição e promoções exclusivas', ctaLabel: 'Subscrever' },
  },
  pl: {
    hero_banners: { title: 'Banery i Kampanie', subtitle: 'Główne promocje handlowe oraz polecany sprzęt', ctaLabel: 'Przeglądaj Katalog' },
    value_pillars: { title: 'Standardy Obsługi', subtitle: 'Szybka wysyłka w UE, faktury VAT i gwarancja producenta', ctaLabel: 'Dowiedz się więcej' },
    featured_categories: { title: 'Wyróżnione Kategorie', subtitle: 'Przeglądaj aktywne działy zsynchronizowane z magazynem', ctaLabel: 'Wszystkie Kategorie' },
    flash_deals: { title: 'Okazje Błyskawiczne', subtitle: 'Ograniczone czasowo rabaty na produkty z magazynu', ctaLabel: 'Zobacz Oferty' },
    trending_products: { title: 'Popularne Teraz', subtitle: 'Najczęściej wyszukiwane produkty przez firmy', ctaLabel: 'Zobacz Wszystko' },
    new_arrivals: { title: 'Nowości', subtitle: 'Najnowsze dostawy w bieżącej ofercie magazynowej', ctaLabel: 'Zobacz Nowości' },
    best_sellers: { title: 'Bestsellery', subtitle: 'Najchętniej zamawiane urządzenia przez klientów B2B', ctaLabel: 'Najlepsze' },
    personalized_discovery: { title: 'Polecane dla Ciebie', subtitle: 'Rekomendacje dopasowane do Twoich ostatnich wizyt', ctaLabel: 'Kontynuuj' },
    category_showcases: { title: 'Prezentacje Kategorii', subtitle: 'Wyselekcjonowany asortyment z głównych działów', ctaLabel: 'Otwórz Dział' },
    featured_brands: { title: 'Zweryfikowane Marki', subtitle: 'Oficjalni producenci z oryginalnymi częściami', ctaLabel: 'Wszystkie Marki' },
    catalog_matrix: { title: 'Tabela Katalogu na Żywo', subtitle: 'Pełny wykaz produktów z szybką wyceną', ctaLabel: 'Otwórz Katalog' },
    trust_and_reviews: { title: 'Opinie i Zaufanie', subtitle: 'Zweryfikowane oceny dostaw komercyjnych w UE', ctaLabel: 'Czytaj Opinie' },
    buying_guides: { title: 'Poradniki Zakupowe', subtitle: 'Wskazówki techniczne, porównania i serwis', ctaLabel: 'Zobacz Poradniki' },
    newsletter: { title: 'Newsletter i Alerty', subtitle: 'Otrzymuj powiadomienia o dostawach i rabatach', ctaLabel: 'Zapisz się' },
  },
  sv: {
    hero_banners: { title: 'Kampanjer & Huvudbanners', subtitle: 'Aktuella företagsserbjudanden och utvald utrustning', ctaLabel: 'Bläddra i Katalog' },
    value_pillars: { title: 'Kundlöften', subtitle: 'Snabb EU-leverans, momsfakturering och tillverkargaranti', ctaLabel: 'Läs mer' },
    featured_categories: { title: 'Utvalda Kategorier', subtitle: 'Utforska aktiva avdelningar synkade med lagret', ctaLabel: 'Alla Kategorier' },
    flash_deals: { title: 'Blixterbjudanden', subtitle: 'Tidsbegränsade priser på lagerförda produkter', ctaLabel: 'Visa Erbjudanden' },
    trending_products: { title: 'Trendande Utrustning', subtitle: 'Hög efterfrågan bland kommersiella inköpare', ctaLabel: 'Visa Alla' },
    new_arrivals: { title: 'Nyheter', subtitle: 'Senast inkomna artiklar i vårt lagersaldo', ctaLabel: 'Se Nyheter' },
    best_sellers: { title: 'Bästsäljare', subtitle: 'Mest beställda produkter för företag och flottor', ctaLabel: 'Topplista' },
    personalized_discovery: { title: 'Rekommenderat för Dig', subtitle: 'Anpassade förslag utifrån din senaste aktivitet', ctaLabel: 'Fortsätt' },
    category_showcases: { title: 'Kategoriöversikter', subtitle: 'Utvalda sortiment från våra kärnområden', ctaLabel: 'Utforska' },
    featured_brands: { title: 'Verifierade Varumärken', subtitle: 'Direkta tillverkare med reservdelar och garanti', ctaLabel: 'Alla Varumärken' },
    catalog_matrix: { title: 'Live Katalogtabell', subtitle: 'Komplett lagertabell med direkt offert', ctaLabel: 'Öppna Katalog' },
    trust_and_reviews: { title: 'Omdömen & Trygghet', subtitle: 'Verifierade recensioner från EU-leveranser', ctaLabel: 'Läs Omdömen' },
    buying_guides: { title: 'Köpguider & Råd', subtitle: 'Teknisk rådgivning, jämförelser och underhåll', ctaLabel: 'Utforska Guider' },
    newsletter: { title: 'Nyhetsbrev & Prisbevakning', subtitle: 'Få besked vid åter i lager och specialpriser', ctaLabel: 'Prenumerera' },
  },
  no: {
    hero_banners: { title: 'Kampanjer & Bannere', subtitle: 'Aktuelle næringstilbud og utvalgt utstyr', ctaLabel: 'Se Katalog' },
    value_pillars: { title: 'Servicegarantier', subtitle: 'Rask EU-levering, MVA-fakturering og fabrikkgaranti', ctaLabel: 'Les mer' },
    featured_categories: { title: 'Utvalgte Kategorier', subtitle: 'Utforsk aktive avdelinger synkronisert med lager', ctaLabel: 'Alle Kategorier' },
    flash_deals: { title: 'Lynkampanjer', subtitle: 'Tidsbegrensede tilbud på lagervarer', ctaLabel: 'Se Tilbud' },
    trending_products: { title: 'Populært Nå', subtitle: 'Etterspurt utstyr blant bedriftskunder', ctaLabel: 'Se Alle' },
    new_arrivals: { title: 'Nyheter', subtitle: 'Siste tilskudd til lagerbeholdningen', ctaLabel: 'Se Nyheter' },
    best_sellers: { title: 'Bestselgere', subtitle: 'Mest bestilte produkter for drift og flåte', ctaLabel: 'Toppselgere' },
    personalized_discovery: { title: 'Anbefalt for Deg', subtitle: 'Tilpassede anbefalinger basert på din aktivitet', ctaLabel: 'Fortsett' },
    category_showcases: { title: 'Kategoriutvalg', subtitle: 'Utvalgte sortimenter fra våre hovedavdelinger', ctaLabel: 'Utforsk' },
    featured_brands: { title: 'Verifiserte Merker', subtitle: 'Direkte produsenter med originale deler', ctaLabel: 'Alle Merker' },
    catalog_matrix: { title: 'Live Katalogmatrise', subtitle: 'Fullstendig varetabell med raskt pristilbud', ctaLabel: 'Åpne Katalog' },
    trust_and_reviews: { title: 'Kundeomtaler', subtitle: 'Verifiserte tilbakemeldinger på EU-leveranser', ctaLabel: 'Les Omtaler' },
    buying_guides: { title: 'Kjøpsguider & Tips', subtitle: 'Teknisk veiledning, sammenligninger og vedlikehold', ctaLabel: 'Utforsk Guider' },
    newsletter: { title: 'Nyhetsbrev & Varsler', subtitle: 'Motta lagervarsler og kommersielle tilbud', ctaLabel: 'Abonner' },
  },
  ro: {
    hero_banners: { title: 'Bannere și Campanii', subtitle: 'Promoții comerciale principale și echipamente recomandate', ctaLabel: 'Vezi Catalogul' },
    value_pillars: { title: 'Garanții Operaționale', subtitle: 'Livrare rapidă în UE, facturare TVA și garanție oficială', ctaLabel: 'Află mai multe' },
    featured_categories: { title: 'Categorii Recomandate', subtitle: 'Explorează departamentele active din stocul live', ctaLabel: 'Toate Categoriile' },
    flash_deals: { title: 'Oferte Fulger B2B', subtitle: 'Reduceri limitate în timp pentru stocul disponibil', ctaLabel: 'Vezi Ofertele' },
    trending_products: { title: 'Produse Populare', subtitle: 'Echipamente foarte căutate de cumpărătorii comerciali', ctaLabel: 'Vezi Tot' },
    new_arrivals: { title: 'Noutăți', subtitle: 'Cele mai noi produse adăugate în stoc', ctaLabel: 'Vezi Noutăți' },
    best_sellers: { title: 'Cele Mai Vândute', subtitle: 'Unități de top comandate de companii și flote', ctaLabel: 'Top Vânzări' },
    personalized_discovery: { title: 'Recomandate pentru Tine', subtitle: 'Sugestii adaptate activității tale recente', ctaLabel: 'Continuă' },
    category_showcases: { title: 'Selecții pe Categorii', subtitle: 'Game comerciale selectate din categoriile de bază', ctaLabel: 'Explorează' },
    featured_brands: { title: 'Mărci Verificate', subtitle: 'Producători oficiali cu piese originale și suport', ctaLabel: 'Toate Mărcile' },
    catalog_matrix: { title: 'Tabel Catalog Live', subtitle: 'Listă completă de inventar cu ofertă rapidă', ctaLabel: 'Deschide Catalogul' },
    trust_and_reviews: { title: 'Recenzii și Încredere', subtitle: 'Evaluări verificate pentru livrările din UE', ctaLabel: 'Citește Recenzii' },
    buying_guides: { title: 'Ghiduri de Cumpărare', subtitle: 'Sfaturi tehnice de selecție, comparații și întreținere', ctaLabel: 'Explorează Ghiduri' },
    newsletter: { title: 'Newsletter și Alerte', subtitle: 'Primește alerte de stoc și reduceri comerciale', ctaLabel: 'Abonează-te' },
  },
};

export const HOMEPAGE_SECTION_ORDER: HomepageSectionKey[] = [
  'hero_banners',
  'value_pillars',
  'featured_categories',
  'flash_deals',
  'trending_products',
  'new_arrivals',
  'best_sellers',
  'personalized_discovery',
  'category_showcases',
  'featured_brands',
  'catalog_matrix',
  'trust_and_reviews',
  'buying_guides',
  'newsletter',
];

export function createDefaultHomepageSectionsForLanguage(
  lang: SupportedLanguage
): HomepageSectionEntity[] {
  const now = new Date().toISOString();
  const labels = SECTION_LABELS[lang] || SECTION_LABELS.en;
  return HOMEPAGE_SECTION_ORDER.map((sectionKey, index) => ({
    sectionId: `hp_${lang}_${sectionKey}`,
    language: lang,
    sectionKey,
    title: labels[sectionKey].title,
    subtitle: labels[sectionKey].subtitle,
    sortOrder: index + 1,
    enabled: true,
    ctaLabel: labels[sectionKey].ctaLabel,
    ctaLink:
      sectionKey === 'featured_categories'
        ? '/categories'
        : sectionKey === 'featured_brands'
        ? '/brands'
        : sectionKey === 'buying_guides'
        ? '/guides'
        : sectionKey === 'flash_deals'
        ? '/deals'
        : '/search',
    status: 'published',
    updatedAt: now,
  }));
}

const GUIDE_SEEDS: Record<
  SupportedLanguage,
  {
    title: string;
    slug: string;
    excerpt: string;
    content: string;
    howToChoose: string;
    comparison: string;
    features: string;
    maintenance: string;
    accessories: string;
    faqDispatchQ: string;
    faqDispatchA: string;
    faqWarrantyQ: string;
    faqWarrantyA: string;
    faqReturnsQ: string;
    faqReturnsA: string;
  }
> = {
  en: {
    title: 'Commercial Equipment & Container Procurement Guide',
    slug: 'commercial-equipment-procurement-guide',
    excerpt: 'Evaluate load capacities, weatherproof ratings, warranty terms, and fleet delivery options before ordering.',
    content: 'Choosing industrial, agricultural, or modular container assets requires aligning verified manufacturer specifications with site access, payload requirements, and long-term maintenance intervals.',
    howToChoose: 'Match engine output, container ISO grading, and axle capacity to your peak daily workload with a 15–20% operational safety margin.',
    comparison: 'Compare electric utility drivetrains for low-noise indoor depots against diesel/heavy chassis options for off-road or remote sites.',
    features: 'Prioritize galvanized steel frames, IP-rated electrical enclosures, documented CE compliance, and accessible service points.',
    maintenance: 'Inspect hydraulic seals, battery terminals, tire pressure, and structural door gaskets every 250 operating hours or quarterly.',
    accessories: 'Pair main units with lockboxes, pallet forks, loading ramps, and spare filter kits on the same VAT invoice to save on freight.',
    faqDispatchQ: 'How quickly are stocked commercial orders dispatched across Europe?',
    faqDispatchA: 'Verified in-stock warehouse items confirmed before 14:00 CET are prepared for same-day carrier handover, with freight scheduling confirmed for heavy containers and machinery.',
    faqWarrantyQ: 'What warranty documentation is included with commercial equipment?',
    faqWarrantyA: 'Every eligible order includes downloadable warranty terms, serial tracking in your Customer Document Vault, and direct access to manufacturer support.',
    faqReturnsQ: 'What is the return and inspection policy for business and retail orders?',
    faqReturnsA: 'Standard unused items qualify for 30-day return authorization. Inspect freight deliveries upon arrival and log any transit notes immediately in your Orders Portal.',
  },
  de: {
    title: 'Einkaufsratgeber für Gewerbeausrüstung & Container',
    slug: 'gewerbeausruestung-container-kaufberatung',
    excerpt: 'Prüfen Sie Traglasten, Schutzarten, Garantiebedingungen und Speditionsanlieferung vor der Bestellung.',
    content: 'Die Auswahl gewerblicher Maschinen, Kommunalfahrzeuge oder ISO-Container erfordert einen genauen Abgleich der technischen Daten mit Zufahrt, Nutzlast und Wartungsintervallen.',
    howToChoose: 'Wählen Sie Leistung, Container-Zertifizierung und Nutzlast mit einer Reserve von 15–20 % über Ihrer täglichen Spitzenlast.',
    comparison: 'Vergleichen Sie geräuscharme Elektroantriebe für Innenbereiche mit robusten Diesel- oder Schwerlast-Varianten für Baustellen.',
    features: 'Achten Sie auf verzinkte Rahmen, CE-Konformität, geschützte Elektronik und gut zugängliche Wartungspunkte.',
    maintenance: 'Kontrollieren Sie Dichtungen, Batteriepole, Reifendruck und Schließmechanismen alle 250 Betriebsstunden oder vierteljährlich.',
    accessories: 'Bestellen Sie Container-Lockboxen, Auffahrrampen oder Ersatzfilter direkt mit der Hauptbestellung auf einer gemeinsamen MwSt.-Rechnung.',
    faqDispatchQ: 'Wie schnell werden lagernde Gewerbebestellungen versendet?',
    faqDispatchA: 'Bis 14:00 Uhr MEZ bestätigte Lagerartikel werden am selben Werktag für den Versand vorbereitet; bei Containern und Großgeräten erfolgt eine feste Speditionsterminierung.',
    faqWarrantyQ: 'Welche Garantieunterlagen erhalte ich zu meiner Bestellung?',
    faqWarrantyA: 'Jede Bestellung umfasst digitale Garantienachweise und Rechnungen direkt in Ihrem Dokumentenbereich sowie seriennummerngenaue Nachverfolgung.',
    faqReturnsQ: 'Wie funktioniert die Rückgabe bei gewerblichen und privaten Bestellungen?',
    faqReturnsA: 'Unbenutzte Standardartikel können innerhalb von 30 Tagen zur Rückgabe angemeldet werden. Bitte prüfen Sie Speditionsware direkt bei Anlieferung.',
  },
  es: {
    title: 'Guía de Compra de Equipamiento Comercial y Contenedores',
    slug: 'guia-compra-equipamiento-comercial',
    excerpt: 'Compare capacidades de carga, protección exterior, garantías y logística antes de realizar su pedido.',
    content: 'Seleccionar maquinaria comercial, vehículos utilitarios o contenedores modulares exige verificar especificaciones técnicas, accesos de descarga y plan de mantenimiento.',
    howToChoose: 'Dimensione la potencia, el grado ISO del contenedor y la capacidad útil con un margen de seguridad del 15–20%.',
    comparison: 'Compare equipos eléctricos de bajas emisiones para almacenes cubiertos frente a chasis reforzados para obra exterior.',
    features: 'Priorice estructuras galvanizadas, marcado CE documentado y acceso directo a puntos de engrase y servicio.',
    maintenance: 'Revise juntas, bornes de batería, presión de neumáticos y cierres cada 250 horas de uso o de forma trimestral.',
    accessories: 'Añada rampas de carga, candados blindados y kits de mantenimiento en la misma factura para optimizar el coste de transporte.',
    faqDispatchQ: '¿Cuál es el plazo de preparación para pedidos con stock en almacén?',
    faqDispatchA: 'Los pedidos confirmados antes de las 14:00 CET salen en el día para paquetería comercial, y con cita concertada para maquinaria pesada o contenedores.',
    faqWarrantyQ: '¿Qué documentación de garantía acompaña al pedido?',
    faqWarrantyA: 'Cada compra incluye certificado de garantía descargable, factura oficial con IVA y seguimiento de número de serie.',
    faqReturnsQ: '¿Cuál es la política de devoluciones e inspecciones?',
    faqReturnsA: 'Disponemos de autorización de devolución de 30 días en artículos estándar sin uso. Revise siempre los bultos a la entrega del transportista.',
  },
  fr: {
    title: 'Guide d’Achat Équipements Professionnels & Conteneurs',
    slug: 'guide-achat-equipements-professionnels',
    excerpt: 'Évaluez les capacités de charge, certifications, garanties et modalités de livraison avant commande.',
    content: 'Le choix d’un matériel professionnel ou d’un conteneur maritime requiert l’analyse précise des contraintes d’accès, de charge utile et d’entretien.',
    howToChoose: 'Calibrez la puissance et la charge admissible avec une marge opérationnelle de 15 à 20 % au-dessus de votre besoin courant.',
    comparison: 'Comparez les motorisations électriques silencieuses pour entrepôts intérieurs aux châssis tout-terrain pour chantiers extérieurs.',
    features: 'Privilégiez les châssis galvanisés, la conformité CE documentée et les points de maintenance accessibles.',
    maintenance: 'Vérifiez les joints, batteries, pneumatiques et ferrures toutes les 250 heures ou chaque trimestre.',
    accessories: 'Regroupez rampes, boîtiers antivol et kits d’entretien sur la même facture TVA pour mutualiser le fret.',
    faqDispatchQ: 'Sous quel délai les produits en stock sont-ils expédiés ?',
    faqDispatchA: 'Toute commande validée avant 14h00 CET est préparée le jour même pour les colis, et planifiée par transporteur dédié pour les engins et conteneurs.',
    faqWarrantyQ: 'Quels documents de garantie sont fournis ?',
    faqWarrantyA: 'Chaque commande dispose d’une attestation de garantie téléchargeable, d’une facture TVA conforme et d’un suivi dans l’espace client.',
    faqReturnsQ: 'Quelle est la procédure de retour ou de réserve transport ?',
    faqReturnsA: 'Les articles standards non utilisés bénéficient d’un délai de retour de 30 jours. Contrôlez toujours l’état à la réception.',
  },
  it: {
    title: 'Guida all’Acquisto di Attrezzature Commerciali e Container',
    slug: 'guida-acquisto-attrezzature-commerciali',
    excerpt: 'Valuta capacità di carico, certificazioni, garanzia e logistica prima di confermare l’ordine.',
    content: 'Scegliere macchinari professionali o container modulari richiede la verifica delle specifiche tecniche, degli spazi di manovra e dei piani di manutenzione.',
    howToChoose: 'Scegli potenza e portata utile mantenendo un margine operativo del 15–20% rispetto al carico giornaliero previsto.',
    comparison: 'Confronta le versioni elettriche silenziose per magazzini interni con le varianti ad alta resistenza per cantieri esterni.',
    features: 'Preferisci telai zincati, conformità CE documentata e facile accesso ai componenti soggetti a usura.',
    maintenance: 'Controlla guarnizioni, batterie, pressione pneumatici e chiusure ogni 250 ore lavorative o trimestralmente.',
    accessories: 'Includi rampe di carico, lucchetti corazzati e kit filtri nello stesso ordine per ridurre l’incidenza del trasporto.',
    faqDispatchQ: 'In quanto tempo vengono spediti gli articoli disponibili?',
    faqDispatchA: 'Gli ordini confermati entro le 14:00 CET partono in giornata per i colli standard e con appuntamento dedicato per container e macchinari.',
    faqWarrantyQ: 'Quali documenti di garanzia sono inclusi?',
    faqWarrantyA: 'Ogni ordine include documentazione di garanzia scaricabile e fattura IVA ufficiale nell’area documenti cliente.',
    faqReturnsQ: 'Come funzionano i resi e il controllo alla consegna?',
    faqReturnsA: 'Gli articoli standard non utilizzati possono essere resi entro 30 giorni previa autorizzazione nel portale ordini.',
  },
  nl: {
    title: 'Koopgids Bedrijfsuitrusting & Zeecontainers',
    slug: 'koopgids-bedrijfsuitrusting-containers',
    excerpt: 'Vergelijk draagvermogen, beschermingsklasse, garantie en transportvoorwaarden vóór uw bestelling.',
    content: 'Voor zakelijke machines, bedrijfswagens en opslagcontainers is een goede afstemming tussen technische specificaties, bereikbaarheid en onderhoud essentieel.',
    howToChoose: 'Kies vermogen en laadvermogen met 15–20% veiligheidsmarge boven uw dagelijkse piekbelasting.',
    comparison: 'Vergelijk stille elektrische aandrijvingen voor magazijnen met robuuste uitvoeringen voor buitenterreinen.',
    features: 'Let op gegalvaniseerde frames, volledige CE-documentatie en toegankelijke onderhoudspunten.',
    maintenance: 'Controleer afdichtingen, accupolen, bandenspanning en sluitingen elke 250 draaiuren of per kwartaal.',
    accessories: 'Combineer oprijplaten, lockboxen en servicekits op één btw-factuur om vrachtkosten te besparen.',
    faqDispatchQ: 'Hoe snel worden voorraadartikelen verzonden?',
    faqDispatchA: 'Bestellingen vóór 14:00 CET worden dezelfde werkdag verwerkt; zwaar materieel en containers worden op afspraak geleverd.',
    faqWarrantyQ: 'Welke garantiedocumenten worden meegeleverd?',
    faqWarrantyA: 'Iedere bestelling bevat digitale garantievoorwaarden en een officiële btw-factuur in uw klantportaal.',
    faqReturnsQ: 'Wat is het retourbeleid voor zakelijke en particuliere bestellingen?',
    faqReturnsA: 'Ongebruikte standaardartikelen komen in aanmerking voor 30 dagen retourrecht. Controleer vrachtleveringen direct bij aankomst.',
  },
  pt: {
    title: 'Guia de Compra de Equipamento Comercial e Contentores',
    slug: 'guia-compra-equipamento-comercial',
    excerpt: 'Avalie capacidades de carga, proteção exterior, garantia e entrega especializada antes de encomendar.',
    content: 'A seleção de máquinas industriais, veículos utilitários ou contentores exige alinhar especificações técnicas, acessos de descarga e manutenção.',
    howToChoose: 'Dimensione potência e capacidade de carga com uma margem operacional de 15–20% acima do uso diário.',
    comparison: 'Compare versões elétricas silenciosas para interiores com chassis reforçados para utilização externa.',
    features: 'Valorize estruturas galvanizadas, certificação CE documentada e acesso fácil aos pontos de revisão.',
    maintenance: 'Verifique vedantes, terminais de bateria, pressão dos pneus e fechos a cada 250 horas ou trimestralmente.',
    accessories: 'Adicione rampas, caixas de segurança e kits de filtros na mesma fatura para otimizar o frete.',
    faqDispatchQ: 'Qual é o prazo de expedição para artigos em stock?',
    faqDispatchA: 'Encomendas confirmadas até às 14:00 CET são preparadas no próprio dia; máquinas pesadas e contentores seguem com agendamento.',
    faqWarrantyQ: 'Que documentação de garantia acompanha a compra?',
    faqWarrantyA: 'Cada encomenda inclui certificado de garantia descarregável e fatura com IVA no portal do cliente.',
    faqReturnsQ: 'Como funciona a política de devoluções?',
    faqReturnsA: 'Artigos padrão não utilizados têm prazo de devolução de 30 dias após autorização no portal de encomendas.',
  },
  pl: {
    title: 'Poradnik Zakupu Sprzętu Komercyjnego i Kontenerów',
    slug: 'poradnik-zakupu-sprzetu-komercyjnego',
    excerpt: 'Sprawdź nośność, klasę ochrony, warunki gwarancji i dostawę przed złożeniem zamówienia.',
    content: 'Dobór maszyn przemysłowych, pojazdów użytkowych i kontenerów wymaga dopasowania parametrów technicznych do warunków rozładunku i planu serwisowego.',
    howToChoose: 'Dobierz moc oraz ładowność z 15–20% zapasem względem szczytowego obciążenia roboczego.',
    comparison: 'Porównaj ciche napędy elektryczne do hal z konstrukcjami terenowymi o wysokiej wytrzymałości.',
    features: 'Wybieraj ramy ocynkowane, pełną dokumentację CE oraz łatwy dostęp do punktów serwisowych.',
    maintenance: 'Kontroluj uszczelki, zaciski akumulatora, ciśnienie w oponach i rygle co 250 godzin pracy lub raz na kwartał.',
    accessories: 'Zamów najazdy, zabezpieczenia lockbox oraz zestawy filtrów na jednej fakturze VAT, aby obniżyć koszt transportu.',
    faqDispatchQ: 'Jak szybko realizowana jest wysyłka produktów magazynowych?',
    faqDispatchA: 'Zamówienia potwierdzone przed 14:00 CET są przygotowywane tego samego dnia; dostawy kontenerów i maszyn są awizowane telefonicznie.',
    faqWarrantyQ: 'Jakie dokumenty gwarancyjne są dołączane?',
    faqWarrantyA: 'Każde zamówienie zawiera cyfrową kartę gwarancyjną i fakturę VAT dostępną w panelu klienta.',
    faqReturnsQ: 'Jakie są zasady zwrotów i odbioru dostawy?',
    faqReturnsA: 'Nieużywane produkty standardowe można zgłosić do zwrotu w ciągu 30 dni. Zawsze sprawdzaj przesyłkę przy kurierze.',
  },
  sv: {
    title: 'Köpguide för Kommersiell Utrustning & Containrar',
    slug: 'kopguide-kommersiell-utrustning',
    excerpt: 'Bedöm lastkapacitet, väderskydd, garantivillkor och fraktleverans innan du beställer.',
    content: 'Val av kommersiella maskiner, arbetsfordon och ISO-containrar kräver noggrann kontroll av specifikationer, åtkomst på plats och serviceintervall.',
    howToChoose: 'Dimensionera effekt och lastkapacitet med 15–20 % säkerhetsmarginal över daglig toppbelastning.',
    comparison: 'Jämför tysta eldrivna alternativ för lagerlokaler med robusta chassin för utomhusbruk.',
    features: 'Prioritera galvaniserade ramar, dokumenterad CE-märkning och lättåtkomliga servicepunkter.',
    maintenance: 'Inspektera tätningar, batteripoler, däcktryck och låsmekanismer var 250:e drifttimme eller kvartalsvis.',
    accessories: 'Beställ lastramper, låsboxar och servicekit på samma momsfaktura för att spara fraktkostnader.',
    faqDispatchQ: 'Hur snabbt skickas lagervaror?',
    faqDispatchA: 'Lagervaror bekräftade före kl. 14:00 CET förbereds samma dag; tunga maskiner och containrar levereras enligt tidsbokning.',
    faqWarrantyQ: 'Vilken garantidokumentation ingår?',
    faqWarrantyA: 'Varje beställning innehåller nedladdningsbara garantivillkor och officiell momsfaktura i kundportalen.',
    faqReturnsQ: 'Vad gäller för returer och leveranskontroll?',
    faqReturnsA: 'Oanvända standardartiklar omfattas av 30 dagars returrätt. Kontrollera alltid godset vid mottagande.',
  },
  no: {
    title: 'Kjøpsguide for Næringsutstyr & Containere',
    slug: 'kjopsguide-naeringsutstyr-containere',
    excerpt: 'Vurder lastekapasitet, værbeskyttelse, garanti og fraktlevering før bestilling.',
    content: 'Valg av næringsutstyr, nyttekjøretøy eller ISO-containere krever samsvar mellom tekniske data, adkomstforhold og vedlikeholdsplan.',
    howToChoose: 'Dimensjoner motorytelse og nyttelast med 15–20 % sikkerhetsmargin over daglig toppbelastning.',
    comparison: 'Sammenlign stillegående elektriske løsninger for lager med kraftige modeller for utendørs anlegg.',
    features: 'Prioriter galvaniserte rammer, dokumentert CE-samsvar og enkle servicepunkter.',
    maintenance: 'Kontroller pakninger, batteripoler, dekktrykk og dørbeslag hver 250. driftstime eller kvartalsvis.',
    accessories: 'Legg til lasteramper, låseboks og filtersett på samme faktura for å redusere fraktkostnaden.',
    faqDispatchQ: 'Hvor raskt sendes lagerførte varer?',
    faqDispatchA: 'Bestillinger bekreftet før kl. 14:00 CET klargjøres samme arbeidsdag; containere og maskiner leveres etter avtale.',
    faqWarrantyQ: 'Hvilken garantidokumentasjon følger med?',
    faqWarrantyA: 'Alle bestillinger inkluderer nedlastbare garantidokumenter og MVA-faktura i kundeportalen.',
    faqReturnsQ: 'Hvordan fungerer retur og mottakskontroll?',
    faqReturnsA: 'Ubrukte standardvarer kvalifiserer for 30 dagers returrett. Kontroller alltid godset ved levering.',
  },
  ro: {
    title: 'Ghid de Achiziție Echipamente Comerciale și Containere',
    slug: 'ghid-achizitie-echipamente-comerciale',
    excerpt: 'Evaluează capacitatea de încărcare, protecția la intemperii, garanția și livrarea înainte de comandă.',
    content: 'Alegerea utilajelor industriale, vehiculelor utilitare sau containerelor modulare presupune corelarea specificațiilor tehnice cu accesul pe șantier și mentenanța.',
    howToChoose: 'Dimensionează puterea și sarcina utilă cu o marjă de siguranță de 15–20% peste necesarul zilnic maxim.',
    comparison: 'Compară echipamentele electrice silențioase pentru depozite cu variantele robuste pentru teren exterior.',
    features: 'Alege cadre zincate, conformitate CE documentată și puncte de service ușor accesibile.',
    maintenance: 'Verifică garniturile, bornele bateriei, presiunea în anvelope și încuietorile la fiecare 250 de ore sau trimestrial.',
    accessories: 'Include rampele de încărcare, lăzile antifurt și kiturile de filtre pe aceeași factură fiscală pentru optimizarea transportului.',
    faqDispatchQ: 'Cât de repede se expediază produsele aflate în stoc?',
    faqDispatchA: 'Comenzile confirmate înainte de 14:00 CET se pregătesc în aceeași zi pentru coletărie și cu programare dedicată pentru containere sau utilaje.',
    faqWarrantyQ: 'Ce documente de garanție sunt incluse?',
    faqWarrantyA: 'Fiecare comandă eligibilă include certificat de garanție descărcabil și factură fiscală cu TVA în contul de client.',
    faqReturnsQ: 'Care este politica de retur și recepție?',
    faqReturnsA: 'Produsele standard neutilizate beneficiază de 30 de zile pentru autorizare retur. Verificați întotdeauna marfa la livrare.',
  },
};

export function createInitialCmsPlatformState(): CmsPlatformState {
  const now = new Date().toISOString();

  // Initialize homepage sections for all 11 languages so every language operates independently out of the box
  const homepageSections: HomepageSectionEntity[] = ALL_LANGUAGE_CODES.flatMap((lang) =>
    createDefaultHomepageSectionsForLanguage(lang)
  );

  // Language-isolated baseline Buying Guides (strictly matching active language)
  const guides: EditorialContentEntity[] = ALL_LANGUAGE_CODES.map((lang) => {
    const s = GUIDE_SEEDS[lang];
    return {
      contentId: `guide_procurement_${lang}`,
      kind: 'guide',
      format: 'buying_guide',
      language: lang,
      title: s.title,
      slug: s.slug,
      excerpt: s.excerpt,
      content: s.content,
      linkedProductIds: [],
      guideSections: [
        { subType: 'how_to_choose', heading: '1. Selection Criteria', body: s.howToChoose },
        { subType: 'comparison', heading: '2. Technical Comparison', body: s.comparison },
        { subType: 'features_explained', heading: '3. Key Features Explained', body: s.features },
        { subType: 'maintenance_advice', heading: '4. Maintenance Schedule', body: s.maintenance },
        { subType: 'accessories_selection', heading: '5. Accessories & Spare Parts', body: s.accessories },
      ],
      readTimeMinutes: 5,
      seoTitle: `${s.title}`,
      seoDescription: s.excerpt,
      canonicalUrl: `https://supplies-for-sales.com/${lang}/guide/${s.slug}`,
      schemaType: 'Article',
      status: 'published',
      author: 'SuppliesForSales Editorial',
      publishedDate: now,
      updatedAt: now,
    };
  });

  // Language-isolated baseline Articles
  const articles: EditorialContentEntity[] = ALL_LANGUAGE_CODES.map((lang) => {
    const s = GUIDE_SEEDS[lang];
    return {
      contentId: `art_logistics_${lang}`,
      kind: 'article',
      format: 'industry_news',
      language: lang,
      title: `${s.title} — Standards & Logistics`,
      slug: `standards-logistics-${lang}`,
      excerpt: s.excerpt,
      content: `${s.content}\n\n${s.features}\n\n${s.maintenance}`,
      linkedProductIds: [],
      guideSections: [],
      readTimeMinutes: 4,
      seoTitle: `${s.title}`,
      seoDescription: s.excerpt,
      canonicalUrl: `https://supplies-for-sales.com/${lang}/article/standards-logistics-${lang}`,
      schemaType: 'Article',
      status: 'published',
      author: 'Fleet & Logistics Desk',
      publishedDate: now,
      updatedAt: now,
    };
  });

  // Language-isolated FAQs (Shipping, Warranty, Returns)
  const faqs: FaqEntryEntity[] = ALL_LANGUAGE_CODES.flatMap((lang) => {
    const s = GUIDE_SEEDS[lang];
    return [
      {
        faqId: `faq_shipping_${lang}`,
        language: lang,
        scope: 'shipping',
        question: s.faqDispatchQ,
        answer: s.faqDispatchA,
        sortOrder: 1,
        status: 'published',
        updatedAt: now,
      },
      {
        faqId: `faq_warranty_${lang}`,
        language: lang,
        scope: 'warranty',
        question: s.faqWarrantyQ,
        answer: s.faqWarrantyA,
        sortOrder: 2,
        status: 'published',
        updatedAt: now,
      },
      {
        faqId: `faq_returns_${lang}`,
        language: lang,
        scope: 'returns',
        question: s.faqReturnsQ,
        answer: s.faqReturnsA,
        sortOrder: 3,
        status: 'published',
        updatedAt: now,
      },
    ];
  });

  const promotions: PromotionEntity[] = ALL_LANGUAGE_CODES.map((lang) => ({
    promotionId: `promo_trade_${lang}`,
    language: lang,
    title: SECTION_LABELS[lang].flash_deals.title,
    promotionType: 'flash_sale',
    discountValue: 15,
    minimumSpendEur: 150,
    couponCode: 'TRADE15',
    targetCustomerType: 'all',
    startAt: now,
    endAt: new Date(Date.now() + 14 * 86400000).toISOString(),
    stockLimit: 100,
    claimedCount: 14,
    bannerHeadline: SECTION_LABELS[lang].flash_deals.subtitle,
    status: 'active',
    updatedAt: now,
  }));

  const emailTemplates: EmailTemplateEntity[] = [
    {
      templateId: 'tpl_newsletter_en',
      language: 'en',
      name: 'Weekly Warehouse & Stock Bulletin',
      templateType: 'newsletter',
      subject: 'New Stock & Verified Equipment Updates',
      previewText: 'Explore newly synced inventory and commercial procurement guides.',
      bodyHtml: '<h2>Weekly Warehouse Highlights</h2><p>Browse verified in-stock equipment ready for dispatch.</p>',
      ctaLabel: 'Browse Catalog',
      ctaUrl: '/en/search',
      status: 'active',
      updatedAt: now,
    },
    {
      templateId: 'tpl_abandoned_cart_en',
      language: 'en',
      name: 'Abandoned Cart Recovery Reminder',
      templateType: 'abandoned_cart',
      subject: 'Complete your Supplies For Sales order — stock allocation pending',
      previewText: 'Return to your cart or generate a formal VAT Proforma Quote.',
      bodyHtml: '<h2>Your Reserved Cart</h2><p>Complete checkout or lock pricing via Proforma Quote.</p>',
      ctaLabel: 'Return to Cart',
      ctaUrl: '/en/checkout',
      status: 'active',
      updatedAt: now,
    },
    {
      templateId: 'tpl_back_in_stock_en',
      language: 'en',
      name: 'Back In Stock Notification',
      templateType: 'back_in_stock',
      subject: 'Back in Stock Alert — Ready for Dispatch',
      previewText: 'Your watched SKU is now back in warehouse inventory.',
      bodyHtml: '<h2>Item Restocked</h2><p>Order today for priority dispatch from our European warehouse.</p>',
      ctaLabel: 'Order Now',
      ctaUrl: '/en/search',
      status: 'active',
      updatedAt: now,
    },
    {
      templateId: 'tpl_price_drop_en',
      language: 'en',
      name: 'Trade Price Drop Alert',
      templateType: 'price_drop',
      subject: 'Price Drop Notice on Tracked Catalog Equipment',
      previewText: 'Take advantage of updated seasonal pricing.',
      bodyHtml: '<h2>Price Update</h2><p>Tracked items in your wishlist or category now feature updated trade pricing.</p>',
      ctaLabel: 'View Offers',
      ctaUrl: '/en/deals',
      status: 'active',
      updatedAt: now,
    },
  ];

  const marketingSegments: MarketingSegmentEntity[] = [
    { segmentId: 'seg_new_en', language: 'en', name: 'New Customers (30 Days)', segmentType: 'new_customers', estimatedSize: 142, status: 'active', updatedAt: now },
    { segmentId: 'seg_active_en', language: 'en', name: 'Active Repeat Buyers', segmentType: 'active_customers', estimatedSize: 380, status: 'active', updatedAt: now },
    { segmentId: 'seg_vip_en', language: 'en', name: 'VIP Procurement Accounts', segmentType: 'vip_customers', minSpendEur: 5000, estimatedSize: 48, status: 'active', updatedAt: now },
    { segmentId: 'seg_wholesale_en', language: 'en', name: 'Wholesale B2B Accounts', segmentType: 'wholesale_customers', minSpendEur: 2000, estimatedSize: 96, status: 'active', updatedAt: now },
    { segmentId: 'seg_high_value_en', language: 'en', name: 'High-Value Fleet Buyers', segmentType: 'high_value_buyers', minSpendEur: 10000, estimatedSize: 27, status: 'active', updatedAt: now },
    { segmentId: 'seg_inactive_en', language: 'en', name: 'Inactive Re-engagement (90d)', segmentType: 'inactive_customers', estimatedSize: 115, status: 'active', updatedAt: now },
  ];

  return {
    pages: [],
    brandPages: [],
    landingPages: [],
    articles,
    blogs: [],
    guides,
    faqs,
    banners: [],
    promotions,
    campaigns: [
      {
        campaignId: 'cmp_cart_recovery_en',
        language: 'en',
        name: 'Automated Abandoned Cart Recovery',
        channel: 'email',
        triggerType: 'abandoned_cart',
        subject: 'Your reserved supplies are ready',
        body: 'Return to checkout to finalize dispatch or convert your basket into a formal VAT Proforma Quote.',
        segmentId: 'seg_active_en',
        templateId: 'tpl_abandoned_cart_en',
        sentCount: 0,
        clicks: 0,
        conversions: 0,
        revenueEur: 0,
        status: 'active',
        updatedAt: now,
      },
    ],
    newsletters: [],
    emailTemplates,
    marketingSegments,
    homepageSections,
    contentAnalytics: [
      {
        metricId: 'met_guide_procurement_en',
        language: 'en',
        contentType: 'guide',
        contentId: 'guide_procurement_en',
        title: GUIDE_SEEDS.en.title,
        views: 1,
        clicks: 0,
        conversions: 0,
        totalTimeSeconds: 0,
        revenueEur: 0,
        trafficSource: 'organic',
        updatedAt: now,
      },
    ],
    mediaAssets: [],
    notificationsLog: [],
  };
}

export function loadCmsPlatformState(): CmsPlatformState {
  const base = createInitialCmsPlatformState();
  try {
    const raw = localStorage.getItem(CMS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<CmsPlatformState>;
    const mergeById = <T extends object>(
      defaults: T[],
      saved: T[] | undefined,
      idKey: keyof T
    ): T[] => {
      if (!Array.isArray(saved) || saved.length === 0) return defaults;
      const map = new Map<string, T>();
      defaults.forEach((d) => map.set(String(d[idKey]), d));
      saved.forEach((s) => map.set(String(s[idKey]), s));
      return Array.from(map.values());
    };
    return {
      pages: parsed.pages || base.pages,
      brandPages: parsed.brandPages || base.brandPages,
      landingPages: parsed.landingPages || base.landingPages,
      articles: mergeById(base.articles, parsed.articles, 'contentId'),
      blogs: parsed.blogs || base.blogs,
      guides: mergeById(base.guides, parsed.guides, 'contentId'),
      faqs: mergeById(base.faqs, parsed.faqs, 'faqId'),
      banners: parsed.banners || base.banners,
      promotions: mergeById(base.promotions, parsed.promotions, 'promotionId'),
      campaigns: mergeById(base.campaigns, parsed.campaigns, 'campaignId'),
      newsletters: parsed.newsletters || base.newsletters,
      emailTemplates: mergeById(base.emailTemplates, parsed.emailTemplates, 'templateId'),
      marketingSegments: mergeById(base.marketingSegments, parsed.marketingSegments, 'segmentId'),
      homepageSections: mergeById(base.homepageSections, parsed.homepageSections, 'sectionId'),
      contentAnalytics: mergeById(base.contentAnalytics, parsed.contentAnalytics, 'metricId'),
      mediaAssets: parsed.mediaAssets || base.mediaAssets,
      notificationsLog: parsed.notificationsLog || base.notificationsLog,
    };
  } catch {
    return base;
  }
}

export function saveCmsPlatformStateLocal(state: CmsPlatformState): void {
  try {
    localStorage.setItem(CMS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function getHomepageSectionsForLanguage(
  state: CmsPlatformState,
  lang: SupportedLanguage
): HomepageSectionEntity[] {
  const existing = state.homepageSections
    .filter((s) => s.language === lang)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  if (existing.length > 0) return existing;
  return createDefaultHomepageSectionsForLanguage(lang);
}

/**
 * Fetches live Firestore CMS collections respecting security rules:
 * - Public storefront fetches only published/active entities cleanly.
 * - Staff/Admin fetches all statuses plus marketing, subscribers, segments, analytics & media library.
 */
export async function fetchCmsPlatformFromFirestore(
  firestoreDb: Firestore,
  canManageCms: boolean
): Promise<Partial<CmsPlatformState>> {
  const out: Partial<CmsPlatformState> = {};

  const safeFetch = async <T>(
    colName: string,
    idField: string,
    publicFilter?: { field: string; value: string }
  ): Promise<T[] | null> => {
    try {
      const ref = collection(firestoreDb, colName);
      const q =
        !canManageCms && publicFilter
          ? query(ref, where(publicFilter.field, '==', publicFilter.value), limit(250))
          : query(ref, limit(400));
      const snap = await getDocs(q);
      if (snap.empty) return null;
      return snap.docs.map((d) => ({ ...(d.data() as T), [idField]: d.id }));
    } catch {
      return null;
    }
  };

  const [
    pages,
    brandPages,
    landingPages,
    articles,
    blogs,
    guides,
    faqs,
    banners,
    promotions,
    homepageSections,
  ] = await Promise.all([
    safeFetch<CmsPageEntity>('pages', 'pageId', { field: 'status', value: 'published' }),
    safeFetch<CmsPageEntity>('brandPages', 'pageId', { field: 'status', value: 'published' }),
    safeFetch<CmsPageEntity>('landingPages', 'pageId', { field: 'status', value: 'published' }),
    safeFetch<EditorialContentEntity>('articles', 'contentId', { field: 'status', value: 'published' }),
    safeFetch<EditorialContentEntity>('blogs', 'contentId', { field: 'status', value: 'published' }),
    safeFetch<EditorialContentEntity>('guides', 'contentId', { field: 'status', value: 'published' }),
    safeFetch<FaqEntryEntity>('faqs', 'faqId', { field: 'status', value: 'published' }),
    safeFetch<TargetedBannerEntity>('banners', 'bannerId', { field: 'status', value: 'active' }),
    safeFetch<PromotionEntity>('promotions', 'promotionId', { field: 'status', value: 'active' }),
    safeFetch<HomepageSectionEntity>('homepageSections', 'sectionId', { field: 'status', value: 'published' }),
  ]);

  if (pages) out.pages = pages;
  if (brandPages) out.brandPages = brandPages;
  if (landingPages) out.landingPages = landingPages;
  if (articles) out.articles = articles;
  if (blogs) out.blogs = blogs;
  if (guides) out.guides = guides;
  if (faqs) out.faqs = faqs;
  if (banners) out.banners = banners;
  if (promotions) out.promotions = promotions;
  if (homepageSections) out.homepageSections = homepageSections;

  if (canManageCms) {
    const [
      campaigns,
      newsletters,
      emailTemplates,
      marketingSegments,
      contentAnalytics,
      mediaAssets,
      notificationsLog,
    ] = await Promise.all([
      safeFetch<MarketingCampaignEntity>('campaigns', 'campaignId'),
      safeFetch<NewsletterSubscriberEntity>('newsletters', 'newsletterId'),
      safeFetch<EmailTemplateEntity>('emailTemplates', 'templateId'),
      safeFetch<MarketingSegmentEntity>('marketingSegments', 'segmentId'),
      safeFetch<ContentAnalyticEntity>('contentAnalytics', 'metricId'),
      safeFetch<MediaAssetEntity>('mediaAssets', 'assetId'),
      safeFetch<NotificationBroadcastEntity>('notificationsLog', 'notifId'),
    ]);

    if (campaigns) out.campaigns = campaigns;
    if (newsletters) out.newsletters = newsletters;
    if (emailTemplates) out.emailTemplates = emailTemplates;
    if (marketingSegments) out.marketingSegments = marketingSegments;
    if (contentAnalytics) out.contentAnalytics = contentAnalytics;
    if (mediaAssets) out.mediaAssets = mediaAssets;
    if (notificationsLog) out.notificationsLog = notificationsLog;
  }

  return out;
}

export async function writeCmsDocument(
  firestoreDb: Firestore,
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>
): Promise<{ persistedToFirestore: boolean; error?: string }> {
  try {
    const clean = Object.fromEntries(
      Object.entries(payload).filter(([, v]) => v !== undefined)
    );
    await setDoc(doc(firestoreDb, collectionName, docId), clean, { merge: true });
    return { persistedToFirestore: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`CMS write to ${collectionName}/${docId} cached locally (${message})`);
    return { persistedToFirestore: false, error: message };
  }
}

export async function deleteCmsDocument(
  firestoreDb: Firestore,
  collectionName: string,
  docId: string
): Promise<{ deletedFromFirestore: boolean; error?: string }> {
  try {
    await deleteDoc(doc(firestoreDb, collectionName, docId));
    return { deletedFromFirestore: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`CMS delete from ${collectionName}/${docId} (${message})`);
    return { deletedFromFirestore: false, error: message };
  }
}

export const CMS_WORKFLOW_TRANSITIONS: Record<CmsApprovalStatus, CmsApprovalStatus[]> = {
  draft: ['pending_review', 'approved', 'scheduled', 'published', 'archived'],
  pending_review: ['approved', 'rejected', 'draft', 'published'],
  approved: ['scheduled', 'published', 'draft', 'archived'],
  scheduled: ['published', 'draft', 'archived'],
  published: ['archived', 'draft'],
  rejected: ['draft', 'pending_review', 'archived'],
  archived: ['draft'],
};

/**
 * Generates an enterprise multi-language XML sitemap with xhtml:link hreflang alternates
 * covering all 11 languages (/en/ .. /ro/), or scoped to a single language.
 */
export function buildMultilingualXmlSitemap(opts: {
  origin: string;
  languageFilter?: SupportedLanguage;
  products: Product[];
  categories: Category[];
  brands: Brand[];
  pages: CmsPageEntity[];
  guides: EditorialContentEntity[];
  articles: EditorialContentEntity[];
  blogs: EditorialContentEntity[];
}): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const today = new Date().toISOString().slice(0, 10);
  const langs = opts.languageFilter ? [opts.languageFilter] : ALL_LANGUAGE_CODES;
  void opts.origin;

  const urlBlocks: string[] = [];

  const pushLocalizedPage = (rawPath: string, priority: string) => {
    for (const lang of langs) {
      const loc = buildCanonicalUrl(buildLocalizedPath(lang, rawPath));
      const alternates = [
        ...ALL_LANGUAGE_CODES.map(
          (altLang) =>
            `    <xhtml:link rel="alternate" hreflang="${altLang}" href="${esc(
              buildCanonicalUrl(buildLocalizedPath(altLang, rawPath))
            )}" />`
        ),
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(
          buildCanonicalUrl(buildLocalizedPath('en', rawPath))
        )}" />`,
      ].join('\n');
      urlBlocks.push(
        `  <url>\n    <loc>${esc(loc)}</loc>\n${alternates}\n    <lastmod>${today}</lastmod>\n    <priority>${priority}</priority>\n  </url>`
      );
    }
  };

  ['/', '/categories', '/brands', '/guides', '/articles', '/faq', '/content', '/deals', '/sell', '/sellers'].forEach(
    (route, idx) => pushLocalizedPage(route, idx === 0 ? '1.0' : '0.8')
  );

  opts.categories
    .filter((c) => c.status === 'active')
    .slice(0, 1000)
    .forEach((c) => pushLocalizedPage(`/category/${c.slug}`, '0.8'));

  opts.brands
    .filter((b) => b.status === 'active')
    .slice(0, 1000)
    .forEach((b) => pushLocalizedPage(`/brand/${b.slug}`, '0.7'));

  opts.products
    .filter((p) => p.status === 'active')
    .slice(0, 4000)
    .forEach((p) => {
      const prodLang = (p.language as SupportedLanguage) || 'en';
      if (opts.languageFilter && prodLang !== opts.languageFilter) return;
      const loc = buildCanonicalUrl(buildLocalizedProductPath(prodLang, p.slug));
      urlBlocks.push(
        `  <url>\n    <loc>${esc(loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`
      );
    });

  const pushCmsSlug = (
    items: Array<{ language: SupportedLanguage; slug: string; status: string }>,
    prefix: string,
    priority: string
  ) => {
    items
      .filter((i) => i.status === 'published' && (!opts.languageFilter || i.language === opts.languageFilter))
      .forEach((i) => {
        const loc = `${CANONICAL_SITE_ORIGIN}/${i.language}/${prefix}/${esc(i.slug)}`;
        urlBlocks.push(
          `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${priority}</priority>\n  </url>`
        );
      });
  };

  pushCmsSlug(opts.pages, 'p', '0.8');
  pushCmsSlug(opts.guides, 'guide', '0.8');
  pushCmsSlug(opts.articles, 'article', '0.7');
  pushCmsSlug(opts.blogs, 'blog', '0.7');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urlBlocks.join('\n')}\n</urlset>`;
}
