import type { Brand, Category, Product } from '../types/ecommerce';
import { slugify } from './catalogUtils';
import type { SupportedLanguage } from './i18n';
import { translateCategoryName } from './i18n';
import type { StorageProductFolderGroup } from './imageOptimizer';

export interface EnrichedStorageProductData {
  productName: string;
  slug: string;
  sku: string;
  barcode: string;
  brandId: string;
  brandName: string;
  supplierId: string;
  supplierSku: string;
  categoryId: string;
  categoryName: string;
  subcategoryId: string;
  subcategoryName: string;
  departmentId: string;
  categoryPath: string[];
  price: number;
  salePrice: number | null;
  costPrice: number;
  currency: 'EUR';
  condition: string;
  taxClass: string;
  countryOfOrigin: string;
  warranty: string;
  shippingInfo: string;
  returnInfo: string;
  weight: number;
  length: number;
  width: number;
  height: number;
  shortDescription: string;
  longDescription: string;
  highlights: string[];
  specifications: Record<string, string>;
  attributes: Record<string, string>;
  seoTitle: string;
  seoDescription: string;
  featured: boolean;
  newArrival: boolean;
  trending: boolean;
  bestSeller: boolean;
}

interface KnownSkuMeta {
  name: string;
  localizedNames: Partial<Record<SupportedLanguage, string>> & { en: string };
  brandId: string;
  brandName: string;
  subcategoryId: string;
  subcategoryName: string;
  classLabel: string;
  materialSpec: string;
  driveSpec: string;
  capacitySpec: string;
  weightKg: number;
  dimsCm: [number, number, number];
  origin: string;
}

const KNOWN_SKU_METADATA: Record<string, KnownSkuMeta> = {
  '03638': {
    name: 'SF500T Commercial Broadcast Spreader',
    localizedNames: {
      en: 'SF500T Commercial Broadcast Spreader',
      it: 'Spandiconcime Centrifugo Professionale SF500T',
      es: 'Esparcidor Centrífugo Comercial SF500T',
      de: 'Gewerblicher Schleuderstreuer SF500T',
      fr: 'Épandeur Centrifuge Professionnel SF500T',
    },
    brandId: 'brand_europarts_turf',
    brandName: 'SF Commercial Turf',
    subcategoryId: 'cat_spreaders_walk_ride',
    subcategoryName: 'Ride-On & Stainless Rotary Spreaders',
    classLabel: 'High-Capacity Turf & Granular Spreader',
    materialSpec: 'Powder-coated tubular steel chassis with UV-stabilized poly hopper',
    driveSpec: 'Heavy-duty enclosed bevel-gearbox rotary spinner',
    capacitySpec: '50 kg granular load capacity · 3.5–5.5 m variable swath',
    weightKg: 34,
    dimsCm: [112, 74, 88],
    origin: 'Italy / European Union',
  },
  '04179': {
    name: 'SP-300SS Stainless Steel Rotary Spreader',
    localizedNames: {
      en: 'SP-300SS Stainless Steel Rotary Spreader',
      it: 'Spandiconcime Rotativo in Acciaio Inox SP-300SS',
      es: 'Esparcidor Rotativo de Acero Inoxidable SP-300SS',
      de: 'Edelstahl-Schleuderstreuer SP-300SS',
      fr: 'Épandeur Rotatif en Acier Inoxydable SP-300SS',
    },
    brandId: 'brand_europarts_turf',
    brandName: 'SF Commercial Turf',
    subcategoryId: 'cat_spreaders_walk_ride',
    subcategoryName: 'Ride-On & Stainless Rotary Spreaders',
    classLabel: '304 Stainless Commercial Spreader',
    materialSpec: 'Marine/de-icing grade 304 stainless steel frame and fasteners',
    driveSpec: 'Sealed bronze-gear differential drive with pneumatic turf tires',
    capacitySpec: '45 kg hopper capacity · precision helical agitator',
    weightKg: 29,
    dimsCm: [106, 68, 84],
    origin: 'Italy / European Union',
  },
  '04502': {
    name: 'Series 500 Heavy-Duty Turf Applicator',
    localizedNames: {
      en: 'Series 500 Heavy-Duty Turf Applicator',
      it: 'Applicatore Professionale per Tappeti Erbosi Serie 500',
      es: 'Aplicador Profesional de Césped Serie 500',
      de: 'Schwerlast-Rasenapplikator Serie 500',
      fr: 'Applicateur Gazon Haute Capacité Série 500',
    },
    brandId: 'brand_europarts_turf',
    brandName: 'SF Commercial Turf',
    subcategoryId: 'cat_spreaders_walk_ride',
    subcategoryName: 'Ride-On & Stainless Rotary Spreaders',
    classLabel: 'Commercial Drop & Rotary Applicator',
    materialSpec: 'Reinforced weldment frame with chemical-resistant polymer hopper',
    driveSpec: 'Direct-axle cam-actuated stainless metering gate',
    capacitySpec: '55 kg load rated · 12-position micro-rate calibration quadrant',
    weightKg: 38,
    dimsCm: [118, 76, 92],
    origin: 'European Union',
  },
  '04526': {
    name: 'Series 526 Commercial Field Utility Unit',
    localizedNames: {
      en: 'Series 526 Commercial Field Utility Unit',
      it: 'Unità Operativa Commerciale da Campo Serie 526',
      es: 'Unidad Comercial Utilitaria de Campo Serie 526',
      de: 'Gewerbliche Feld-Versorgungseinheit Serie 526',
      fr: 'Unité Utilitaire Professionnelle de Terrain Série 526',
    },
    brandId: 'brand_europarts_turf',
    brandName: 'SF Commercial Turf',
    subcategoryId: 'cat_spreaders_walk_ride',
    subcategoryName: 'Ride-On & Stainless Rotary Spreaders',
    classLabel: 'Commercial Field & Grounds Applicator',
    materialSpec: 'Shot-blasted epoxy-coated steel frame with heavy wall hopper',
    driveSpec: 'Dual-wheel traction drive with greaseable sealed pillow bearings',
    capacitySpec: '40 kg hopper volume · balanced low-center-of-gravity stance',
    weightKg: 27,
    dimsCm: [102, 65, 82],
    origin: 'European Union',
  },
  '91166': {
    name: 'Series 550 High-Capacity Granular Spreader',
    localizedNames: {
      en: 'Series 550 High-Capacity Granular Spreader',
      it: 'Spandigranuli ad Alta Capacità Serie 550',
      es: 'Esparcidor Granular de Alta Capacidad Serie 550',
      de: 'Großraum-Granulatstreuer Serie 550',
      fr: 'Épandeur à Granulés Haute Capacité Série 550',
    },
    brandId: 'brand_europarts_turf',
    brandName: 'SF Commercial Turf',
    subcategoryId: 'cat_spreaders_walk_ride',
    subcategoryName: 'Ride-On & Stainless Rotary Spreaders',
    classLabel: 'Commercial Golf & Municipal Turf Spreader',
    materialSpec: 'Corrosion-shielded structural steel & high-density MDPE hopper',
    driveSpec: 'Oil-bath lubricated bevel gear reducer with stainless vane disc',
    capacitySpec: '65 kg bulk hopper · up to 6 m adjustable broadcast pattern',
    weightKg: 42,
    dimsCm: [122, 80, 94],
    origin: 'European Union',
  },
  '92665': {
    name: 'Honda-Powered Commercial Groundcare Unit',
    localizedNames: {
      en: 'Honda-Powered Commercial Groundcare Unit',
      it: 'Macchina Professionale Cura del Verde Motore Honda',
      es: 'Unidad Comercial de Mantenimiento Motor Honda',
      de: 'Gewerbliches Bodenpflegegerät mit Honda-Motor',
      fr: 'Unité Professionnelle Entretien Espaces Verts Moteur Honda',
    },
    brandId: 'brand_honda_commercial',
    brandName: 'Honda Power Commercial',
    subcategoryId: 'cat_field_implements',
    subcategoryName: 'Field Implements & Row Equipment',
    classLabel: 'Honda GX-Series Motorized Groundcare Equipment',
    materialSpec: 'Commercial steel deck with vibration-isolated engine cradle',
    driveSpec: '4-stroke Honda OHV commercial gasoline engine with hydrostatic assist',
    capacitySpec: 'Continuous multi-hectare commercial duty · rapid start governor',
    weightKg: 68,
    dimsCm: [148, 86, 102],
    origin: 'Japan / EU Assembly',
  },
  '92666': {
    name: 'Lesco Chariot Ride-On Turf Spreader',
    localizedNames: {
      en: 'Lesco Chariot Ride-On Turf Spreader',
      it: 'Spandiconcime Semovente Uomo a Bordo Lesco Chariot',
      es: 'Esparcidor Autopropulsado de Conductor a Bordo Lesco Chariot',
      de: 'Aufsitz-Rasenstreuer Lesco Chariot',
      fr: 'Épandeur Autoporté Professionnel Lesco Chariot',
    },
    brandId: 'brand_lesco_turf',
    brandName: 'Lesco Commercial Turf',
    subcategoryId: 'cat_spreaders_walk_ride',
    subcategoryName: 'Ride-On & Stainless Rotary Spreaders',
    classLabel: 'Zero-Turn Stand-On / Ride-On Commercial Spreader',
    materialSpec: 'Tubular laser-cut steel platform with stainless hopper hardware',
    driveSpec: 'Self-propelled hydraulic ride-on drive with independent spinner control',
    capacitySpec: '100 kg twin-zone capacity · 12 km/h commercial turf application speed',
    weightKg: 145,
    dimsCm: [162, 98, 118],
    origin: 'USA / EU Distribution',
  },
  '93333': {
    name: 'Commercial 2018-Series Turf Maintenance Unit',
    localizedNames: {
      en: 'Commercial 2018-Series Turf Maintenance Unit',
      it: 'Unità Professionale Manutenzione Tappeti Erbosi Serie 2018',
      es: 'Unidad Comercial de Mantenimiento de Césped Serie 2018',
      de: 'Gewerbliche Rasenpflege-Einheit Serie 2018',
      fr: 'Unité Professionnelle Entretien Pelouse Série 2018',
    },
    brandId: 'brand_europarts_turf',
    brandName: 'SF Commercial Turf',
    subcategoryId: 'cat_field_implements',
    subcategoryName: 'Field Implements & Row Equipment',
    classLabel: 'Commercial Multi-Surface Turf Maintenance System',
    materialSpec: 'Heavy-gauge CNC-formed steel housing with replaceable wear shoes',
    driveSpec: 'Reinforced V-belt / PTO intermediate drive assembly',
    capacitySpec: 'Continuous stadium, park, and contractor estate servicing',
    weightKg: 94,
    dimsCm: [140, 92, 95],
    origin: 'European Union',
  },
  '93830': {
    name: 'Cosmo 500 Tractor PTO Broadcast Spreader',
    localizedNames: {
      en: 'Cosmo 500 Tractor PTO Broadcast Spreader',
      it: 'Spandiconcime Portato per Trattore PTO Cosmo 500',
      es: 'Abonadora Centrífuga para Tractor TDF Cosmo 500',
      de: 'Zapfwellen-Düngerstreuer für Traktoren Cosmo 500',
      fr: 'Épandeur Centrifuge Porté Prise de Force Cosmo 500',
    },
    brandId: 'brand_cosmo_agro',
    brandName: 'Cosmo Agro Engineering',
    subcategoryId: 'cat_spreaders_pto',
    subcategoryName: 'Tractor PTO & 3-Point Spreaders',
    classLabel: 'Category I/II 3-Point Hitch PTO Spreader',
    materialSpec: 'Seamless pressed steel hopper with multi-stage anti-corrosion enamel',
    driveSpec: '540 RPM tractor PTO input shaft with heavy cast-iron oil-bath gearbox',
    capacitySpec: '350–500 L hopper volume · 12–14 m dual-vane throw width',
    weightKg: 76,
    dimsCm: [120, 120, 128],
    origin: 'Italy',
  },
  '94012': {
    name: 'Lely H Precision Commercial Fertilizer Spreader',
    localizedNames: {
      en: 'Lely H Precision Commercial Fertilizer Spreader',
      it: 'Spandiconcime di Precisione Professionale Lely H',
      es: 'Abonadora de Precisión Comercial Lely H',
      de: 'Präzisions-Gewerbedüngerstreuer Lely H',
      fr: 'Épandeur d’Engrais de Précision Professionnel Lely H',
    },
    brandId: 'brand_lely_precision',
    brandName: 'Lely Precision',
    subcategoryId: 'cat_spreaders_pto',
    subcategoryName: 'Tractor PTO & 3-Point Spreaders',
    classLabel: 'Precision Spoon-Fed 3-Point Fertilizer Spreader',
    materialSpec: 'Heavy structural cone hopper with stainless-steel ejector ring',
    driveSpec: '540 RPM PTO driven ejector disc with centrifugal spoon vanes',
    capacitySpec: '600 L agricultural capacity · asymmetrical border-spreading accuracy',
    weightKg: 132,
    dimsCm: [135, 132, 136],
    origin: 'Netherlands / European Union',
  },
  '94176': {
    name: 'Vicon VS400VITI Commercial Pendulum Spreader',
    localizedNames: {
      en: 'Vicon VS400VITI Commercial Pendulum Spreader',
      it: 'Spandiconcime Pendolare per Vigneto e Frutteto Vicon VS400VITI',
      es: 'Abonadora Pendular para Viñedo y Frutales Vicon VS400VITI',
      de: 'Pendelstreuer für Wein- & Obstbau Vicon VS400VITI',
      fr: 'Épandeur Pendulaire Vigne & Verger Vicon VS400VITI',
    },
    brandId: 'brand_vicon_agro',
    brandName: 'Vicon Agricultural',
    subcategoryId: 'cat_spreaders_pto',
    subcategoryName: 'Tractor PTO & 3-Point Spreaders',
    classLabel: 'Vineyard & Orchard Oscillating Spout Spreader',
    materialSpec: 'Narrow-profile fiberglass-reinforced hopper & stainless dosing unit',
    driveSpec: 'Oscillating pendulum spout driven by 540 RPM tractor PTO',
    capacitySpec: '400 L slimline hopper · pinpoint 1.5–12 m orchard & vineyard placement',
    weightKg: 128,
    dimsCm: [115, 108, 124],
    origin: 'Netherlands / Italy',
  },
  '94475': {
    name: 'FSP-500 3-Point Hitch Pendulum Spreader',
    localizedNames: {
      en: 'FSP-500 3-Point Hitch Pendulum Spreader',
      it: 'Spandiconcime Pendolare Attacco 3 Punti FSP-500',
      es: 'Abonadora Pendular Enganche 3 Puntos FSP-500',
      de: 'Dreipunkt-Pendelstreuer FSP-500',
      fr: 'Épandeur Pendulaire Attelage 3 Points FSP-500',
    },
    brandId: 'brand_cosmo_agro',
    brandName: 'Cosmo Agro Engineering',
    subcategoryId: 'cat_spreaders_pto',
    subcategoryName: 'Tractor PTO & 3-Point Spreaders',
    classLabel: 'Compact Utility Tractor Pendulum Spreader',
    materialSpec: 'Steel tubular 3-point frame with composite spout & poly liner',
    driveSpec: 'Category I 3-point linkage with 540 RPM oscillating pendulum actuator',
    capacitySpec: '500 L granular fertilizer, sand, salt & seed distribution',
    weightKg: 108,
    dimsCm: [118, 114, 120],
    origin: 'Italy',
  },
  '94492': {
    name: 'Commercial Heavy-Frame Field Utility Unit',
    localizedNames: {
      en: 'Commercial Heavy-Frame Field Utility Unit',
      it: 'Telaio Attrezzatura Agricola Rinforzato Uso Commerciale',
      es: 'Bastidor Utilitario Reforzado de Campo Uso Comercial',
      de: 'Schwerlast-Feldrahmen für Gewerbeeinsatz',
      fr: 'Châssis Utilitaire Agricole Renforcé Usage Professionnel',
    },
    brandId: 'brand_cosmo_agro',
    brandName: 'Cosmo Agro Engineering',
    subcategoryId: 'cat_field_implements',
    subcategoryName: 'Field Implements & Row Equipment',
    classLabel: 'Agricultural & Groundcare Structural Attachment',
    materialSpec: 'Laser-profiled S355 high-tensile structural steel frame',
    driveSpec: 'Universal tractor & utility carrier multi-pin hitch interface',
    capacitySpec: 'High static payload tolerance for multi-season estate service',
    weightKg: 112,
    dimsCm: [145, 95, 88],
    origin: 'European Union',
  },
  CSS48DLG: {
    name: 'CSS48DLG 48-Inch Commercial Dual-Line Attachment',
    localizedNames: {
      en: 'CSS48DLG 48-Inch Commercial Dual-Line Attachment',
      it: 'Accessorio Doppia Linea 48 Pollici (122 cm) CSS48DLG',
      es: 'Implemento Comercial Doble Línea 48 Pulgadas (122 cm) CSS48DLG',
      de: '48-Zoll (122 cm) Gewerbe-Doppellinien-Anbaugerät CSS48DLG',
      fr: 'Accessoire Professionnel Double Ligne 48 Pouces (122 cm) CSS48DLG',
    },
    brandId: 'brand_lesco_turf',
    brandName: 'Lesco Commercial Turf',
    subcategoryId: 'cat_mower_decks',
    subcategoryName: 'Wide-Swath Mower Decks & Attachments',
    classLabel: '48-Inch (122 cm) Commercial Dual-Line Turf Attachment',
    materialSpec: '7-gauge fabricated steel deck shell with replaceable skid plates',
    driveSpec: 'Quick-latch commercial mount with dual-line hydraulic/mechanical feed',
    capacitySpec: '122 cm (48 in) working swath for tight-access commercial estates',
    weightKg: 118,
    dimsCm: [132, 128, 52],
    origin: 'USA / EU Distribution',
  },
  CSS48R: {
    name: 'CSS48R 48-Inch Reinforced Commercial Deck Unit',
    localizedNames: {
      en: 'CSS48R 48-Inch Reinforced Commercial Deck Unit',
      it: 'Piatto Rinforzato 48 Pollici (122 cm) Uso Commerciale CSS48R',
      es: 'Plataforma Reforzada 48 Pulgadas (122 cm) Uso Comercial CSS48R',
      de: 'Verstärktes 48-Zoll (122 cm) Gewerbe-Mähdeck CSS48R',
      fr: 'Plateau Renforcé 48 Pouces (122 cm) Usage Professionnel CSS48R',
    },
    brandId: 'brand_lesco_turf',
    brandName: 'Lesco Commercial Turf',
    subcategoryId: 'cat_mower_decks',
    subcategoryName: 'Wide-Swath Mower Decks & Attachments',
    classLabel: '48-Inch (122 cm) Reinforced Commercial Deck',
    materialSpec: 'Reinforced double-walled 7-gauge steel skirt with anti-scalp rollers',
    driveSpec: 'Cast-iron spindle housings with serviceable grease fittings',
    capacitySpec: '122 cm commercial cut/sweep width · municipal & contractor rated',
    weightKg: 124,
    dimsCm: [132, 130, 54],
    origin: 'USA / EU Distribution',
  },
  CSS60DLG: {
    name: 'CSS60DLG 60-Inch Wide-Swath Commercial Attachment',
    localizedNames: {
      en: 'CSS60DLG 60-Inch Wide-Swath Commercial Attachment',
      it: 'Accessorio Larga Fascia 60 Pollici (152 cm) CSS60DLG',
      es: 'Implemento de Gran Anchura 60 Pulgadas (152 cm) CSS60DLG',
      de: '60-Zoll (152 cm) Großflächen-Anbaugerät CSS60DLG',
      fr: 'Accessoire Grande Largeur 60 Pouces (152 cm) CSS60DLG',
    },
    brandId: 'brand_lesco_turf',
    brandName: 'Lesco Commercial Turf',
    subcategoryId: 'cat_mower_decks',
    subcategoryName: 'Wide-Swath Mower Decks & Attachments',
    classLabel: '60-Inch (152 cm) Dual-Line Commercial Deck Attachment',
    materialSpec: 'Welded structural 7-gauge steel shell with reinforced leading edge',
    driveSpec: 'High-torque Kevlar-corded drive belt & cast spindle bearings',
    capacitySpec: '152 cm (60 in) productivity swath for golf fairways & parks',
    weightKg: 148,
    dimsCm: [162, 134, 54],
    origin: 'USA / EU Distribution',
  },
  CSS60R: {
    name: 'CSS60R 60-Inch Heavy-Duty Commercial Deck Unit',
    localizedNames: {
      en: 'CSS60R 60-Inch Heavy-Duty Commercial Deck Unit',
      it: 'Piatto Heavy-Duty 60 Pollici (152 cm) CSS60R',
      es: 'Plataforma Reforzada 60 Pulgadas (152 cm) CSS60R',
      de: 'Schwerlast-60-Zoll (152 cm) Gewerbe-Mähdeck CSS60R',
      fr: 'Plateau Haute Résistance 60 Pouces (152 cm) CSS60R',
    },
    brandId: 'brand_lesco_turf',
    brandName: 'Lesco Commercial Turf',
    subcategoryId: 'cat_mower_decks',
    subcategoryName: 'Wide-Swath Mower Decks & Attachments',
    classLabel: '60-Inch (152 cm) Heavy-Duty Reinforced Deck',
    materialSpec: 'Heavy-impact perimeter bull-bar bumper on CNC-welded steel deck',
    driveSpec: 'Triple-spindle commercial drive engineered for full-day mowing cycles',
    capacitySpec: '152 cm wide swath · rapid height-of-cut pin indexing system',
    weightKg: 156,
    dimsCm: [164, 136, 56],
    origin: 'USA / EU Distribution',
  },
};

function deterministicHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

interface ClassificationInfo {
  family: 'ev' | 'known' | 'row' | 'industrial';
  categoryId: string;
  categoryName: string;
  subcategoryId: string;
  subcategoryName: string;
  brandId: string;
  brandName: string;
  supplierId: string;
  departmentTag: string;
  unitClass: string;
  dutyGrade: string;
  materialSpec: string;
  driveSpec: string;
  capacitySpec: string;
  compatibilityNote: string;
  complianceNote: string;
  packageNote: string;
  weightKg: number;
  dimsCm: [number, number, number];
  origin: string;
  warranty: string;
  shippingInfo: string;
  basePrice: number;
  salePrice: number | null;
}

function classifyProductBySku(skuRaw: string, isKnownCatId?: string): ClassificationInfo {
  const skuUpper = skuRaw.toUpperCase();
  const hash = deterministicHash(skuUpper);

  if (skuUpper.startsWith('EV-') || isKnownCatId === 'cat_electric_vehicles') {
    const num = parseInt(skuUpper.replace(/\D+/g, ''), 10) || 1;
    const isCargo = num % 2 === 0;
    const basePrice = 0;
    const salePrice: number | null = null;
    return {
      family: 'ev',
      categoryId: 'cat_electric_vehicles',
      categoryName: 'Electric Utility Vehicles',
      subcategoryId: isCargo ? 'cat_ev_cargo_fleets' : 'cat_ev_campus_carts',
      subcategoryName: isCargo
        ? 'Cargo Bed & Facility Haulers'
        : 'Resort, Golf & Campus Utility Carts',
      brandId: 'brand_sfs_ev_fleet',
      brandName: 'SFS Fleet Mobility',
      supplierId: 'sup_eu_ev_division',
      departmentTag: 'Fleet Mobility',
      unitClass: isCargo
        ? '48V/72V Electric Cargo Utility Vehicle'
        : 'Zero-Emission Campus & Resort Passenger Cart',
      dutyGrade: 'Heavy Commercial Fleet & Municipal',
      materialSpec:
        'Anti-corrosion hot-dip galvanized or e-coated tubular steel chassis with automotive TPO body panels',
      driveSpec:
        'High-efficiency AC brushless traction motor with regenerative braking & smart CAN-bus controller',
      capacitySpec: isCargo
        ? '500 kg rear cargo bed payload · 75–95 km operational range per charge'
        : '4–6 passenger ergonomic seating · 25% gradeability · quiet <58 dB acoustic profile',
      compatibilityNote:
        'Compatible with standard EU Type-F 230V / 16A industrial smart chargers, fleet telematics modules, and tow hitch accessories.',
      complianceNote:
        'CE Machinery Directive compliant, electromagnetic compatibility tested (EMC), weatherproof IP65 drivetrain controller.',
      packageNote:
        'Delivered pre-inspected on reinforced wooden transport skid with onboard smart charger, ignition keyset, and operator dossier.',
      weightKg: 420 + (num % 5) * 35,
      dimsCm: [285, 122, 182],
      origin: 'European Union / CKD Final Assembly',
      warranty: '24-Month Drivetrain & Chassis Commercial Warranty',
      shippingInfo:
        'Scheduled palletized freight carrier dispatch within 3-5 business days across Europe.',
      basePrice,
      salePrice,
    };
  }

  if (KNOWN_SKU_METADATA[skuUpper]) {
    const meta = KNOWN_SKU_METADATA[skuUpper];
    return {
      family: 'known',
      categoryId: 'cat_turf_spreaders',
      categoryName: 'Commercial Spreaders & Turf Care',
      subcategoryId: meta.subcategoryId,
      subcategoryName: meta.subcategoryName,
      brandId: meta.brandId,
      brandName: meta.brandName,
      supplierId: 'sup_eu_turf_machinery',
      departmentTag: 'Turf & Groundcare',
      unitClass: meta.classLabel,
      dutyGrade: 'Heavy-Duty Professional',
      materialSpec: meta.materialSpec,
      driveSpec: meta.driveSpec,
      capacitySpec: meta.capacitySpec,
      compatibilityNote:
        'Engineered for commercial lawn tractors, zero-turn fleet mounts, Category I/II 3-point tractor hitches, or municipal contractor trailers.',
      complianceNote:
        'Built to EN ISO agricultural and groundcare safety standards with shielded rotating components and UV/chemical-resistant coatings.',
      packageNote:
        'Supplied complete with mounting hardware, calibration chart, operator manual, and factory pre-delivery inspection checklist.',
      weightKg: meta.weightKg,
      dimsCm: meta.dimsCm,
      origin: meta.origin,
      warranty: '12-Month Commercial Equipment Warranty',
      shippingInfo:
        'Dispatched from regional European hub via insured pallet courier in 2-4 business days.',
      basePrice: 0,
      salePrice: null,
    };
  }

  if (skuUpper.startsWith('ROW-') || isKnownCatId === 'cat_commercial_equipment') {
    const num = parseInt(skuUpper.replace(/\D+/g, ''), 10) || (hash % 100);
    const basePrice = 0;
    const salePrice: number | null = null;
    return {
      family: 'row',
      categoryId: 'cat_commercial_equipment',
      categoryName: 'Groundcare & Agricultural Machinery',
      subcategoryId: 'cat_field_implements',
      subcategoryName: 'Field Implements & Row Equipment',
      brandId: 'brand_cosmo_agro',
      brandName: 'Cosmo Agro Engineering',
      supplierId: 'sup_eu_agricultural',
      departmentTag: 'Field Machinery',
      unitClass: `Series ROW-${num} Agricultural & Estate Implement`,
      dutyGrade: 'Commercial Agricultural',
      materialSpec:
        'Heavy-wall structural steel weldments finished in baked industrial polyurethane enamel with hardened steel wear pins',
      driveSpec:
        'Mechanical / Category I-II agricultural hitch & PTO-ready auxiliary drive architecture',
      capacitySpec:
        'Rated for continuous seasonal cultivation, paddock maintenance, estate grading, and commercial landscaping workloads',
      compatibilityNote:
        'Direct-fit compatibility with compact utility tractors, estate transport frames, and Euro-standard Category I/II linkages.',
      complianceNote:
        'CE agricultural equipment safety labeled with reinforced pinch-point guarding and traceable batch serialization.',
      packageNote:
        'Ships banded on an industrial Euro-pallet or heavy carton including hardware kit and EU technical documentation.',
      weightKg: 35 + (num % 8) * 14,
      dimsCm: [110 + (num % 4) * 15, 85, 76],
      origin: 'Italy / European Union',
      warranty: '12-Month Standard Commercial Warranty',
      shippingInfo:
        'Ships within 2-3 business days via tracked commercial freight or parcel express.',
      basePrice,
      salePrice,
    };
  }

  const basePrice = 0;
  const salePrice: number | null = null;
  const isDrivetrain = hash % 2 === 0;
  return {
    family: 'industrial',
    categoryId: 'cat_industrial_supplies',
    categoryName: 'Commercial Hardware & Fleet Parts',
    subcategoryId: isDrivetrain ? 'cat_fleet_drivetrain' : 'cat_commercial_fasteners',
    subcategoryName: isDrivetrain
      ? 'OEM Drivetrain, Electrical & Chassis Parts'
      : 'Workshop Consumables & Direct Assemblies',
    brandId: 'brand_europarts_industrial',
    brandName: 'EuroParts Industrial',
    supplierId: 'sup_eu_direct_parts',
    departmentTag: 'Commercial Supplies',
    unitClass: isDrivetrain
      ? 'OEM Fleet Service & Drivetrain Sub-Assembly'
      : 'Commercial Workshop & Equipment Replacement Component',
    dutyGrade: 'Industrial Standard',
    materialSpec:
      'CNC-machined alloy steel, high-tensile fasteners, or reinforced industrial composite rated for cyclic vibration',
    driveSpec:
      'Drop-in OEM tolerance fitment engineered for rapid workshop installation and minimal equipment downtime',
    capacitySpec:
      'Tested for continuous MRO facility procurement, agricultural equipment servicing, and fleet bay stock',
    compatibilityNote:
      'Cross-referenced for direct integration across commercial utility vehicles, turf spreaders, groundcare attachments, and EU workshop tooling.',
    complianceNote:
      'RoHS & REACH material compliant, batch-inspected to ISO 9001 quality management tolerances.',
    packageNote:
      'Individually barcoded, protective-wrapped anti-static/VCI commercial carton ready for immediate shelf binning or parcel dispatch.',
    weightKg: Number((1.4 + (hash % 18) * 0.85).toFixed(1)),
    dimsCm: [32 + (hash % 3) * 12, 24 + (hash % 2) * 8, 16 + (hash % 3) * 6],
    origin: 'Germany / European Union',
    warranty: '12-Month Manufacturer Replacement Guarantee',
    shippingInfo: 'Next-business-day European warehouse dispatch on active in-stock SKUs.',
    basePrice,
    salePrice,
  };
}

function buildProductTitle(folder: StorageProductFolderGroup, unitClass: string): string {
  const skuUpper = folder.sku.toUpperCase();
  if (KNOWN_SKU_METADATA[skuUpper]) {
    return `${KNOWN_SKU_METADATA[skuUpper].name} (${folder.sku})`;
  }
  if (skuUpper.startsWith('EV-')) {
    return `Commercial Electric Utility Vehicle · Model ${folder.sku}`;
  }
  if (skuUpper.startsWith('ROW-')) {
    return `Groundcare & Agricultural Equipment Unit · ${folder.sku}`;
  }
  if (folder.suggestedName && !folder.suggestedName.startsWith('Product ')) {
    return folder.suggestedName;
  }
  return `${unitClass} · SKU ${folder.sku}`;
}

export function buildCatalogEnrichment(
  folder: StorageProductFolderGroup
): EnrichedStorageProductData {
  const cls = classifyProductBySku(folder.sku);
  const productName = buildProductTitle(folder, cls.unitClass);
  const slug = slugify(`${productName}-${folder.sku}`) || slugify(folder.sku) || folder.sku;
  const costPrice = 0;
  const galleryCount = folder.galleryImages.length;
  const hash = deterministicHash(folder.sku.toUpperCase());
  const barcode = `80${String(1000000000 + (hash % 8999999999)).slice(0, 11)}`;

  const rawShort = `${productName} [${cls.categoryName} > ${cls.subcategoryName}]: Engineered for ${cls.dutyGrade.toLowerCase()} workflows with ${cls.materialSpec.toLowerCase()}, ${cls.driveSpec.toLowerCase()}, and ${cls.capacitySpec.toLowerCase()}. Weight: ${cls.weightKg} kg (${cls.dimsCm[0]}×${cls.dimsCm[1]}×${cls.dimsCm[2]} cm). Brand: ${cls.brandName}. Includes ${cls.warranty}, 21% EU VAT invoicing in EUR (€), and ${galleryCount} verified product image${galleryCount === 1 ? '' : 's'}.`;
  const shortDescription = rawShort.length > 590 ? `${rawShort.slice(0, 586)}...` : rawShort;

  const longDescription = [
    `01. Executive Commercial & Technical Overview\nThe ${productName} (Catalog SKU: ${folder.sku} · EAN/Barcode: ${barcode}) is an enterprise-ready solution categorized under ${cls.categoryName} › ${cls.subcategoryName}. Built by ${cls.brandName} to ${cls.dutyGrade} standards, it is engineered to deliver consistent, low-downtime operational performance for European contractors, facility managers, municipal fleets, agricultural estates, and institutional buyers.`,
    `02. Engineering Architecture, Materials & Construction\nStructural Construction: ${cls.materialSpec}. Every load-bearing joint, mounting bracket, and exposed fastener is specified to withstand continuous outdoor humidity, seasonal thermal cycling, abrasion, and high-frequency mechanical vibration without premature fatigue.`,
    `03. Drive System, Capacity & Operating Envelope\nPower & Mechanical Drive: ${cls.driveSpec}.\nRated Output & Capacity: ${cls.capacitySpec}.\nPhysical Footprint: Approximate shipping weight of ${cls.weightKg} kg with envelope dimensions of ${cls.dimsCm[0]} cm (L) × ${cls.dimsCm[1]} cm (W) × ${cls.dimsCm[2]} cm (H). Optimized weight distribution ensures predictable operator ergonomics and stable load handling.`,
    `04. System Compatibility & Field Deployment\n${cls.compatibilityNote}\nCatalog Availability: Synchronized directly in EUR (€) so fleet buyers, estates, and parts departments can procure assemblies and replacements under a unified SKU.`,
    `05. Compliance, Safety Assurance & Inspection Archive\n${cls.complianceNote}\nVisual Verification: Backed by ${galleryCount} high-resolution inspection photograph${galleryCount === 1 ? '' : 's'} served directly from our cloud repository. ${cls.packageNote}`,
    `06. Commercial Pricing (EUR), EU VAT Invoicing & Logistics\nUnit pricing is denominated transparently in Euros (€) with formal VAT documentation (Standard EU VAT 21%) issued on all orders and bulk B2B quotations. ${cls.shippingInfo} Covered by ${cls.warranty} and supported by a straightforward 30-day commercial return guarantee.`,
  ].join('\n\n');

  const highlights = [
    `Verified Commercial SKU ${folder.sku} · Manufacturer: ${cls.brandName} (${cls.dutyGrade})`,
    `Structural Build: ${cls.materialSpec}`,
    `Drive & Mechanism: ${cls.driveSpec}`,
    `Operational Envelope: ${cls.capacitySpec}`,
    `Physical Specs: ${cls.weightKg} kg · ${cls.dimsCm[0]} × ${cls.dimsCm[1]} × ${cls.dimsCm[2]} cm · Origin: ${cls.origin}`,
    `Compatibility: ${cls.compatibilityNote}`,
    `Compliance & Inspection: ${galleryCount} verified archive image${galleryCount === 1 ? '' : 's'} · ${cls.complianceNote}`,
    `Commercial Assurance: Priced in EUR (€) · 21% EU VAT Invoice · ${cls.warranty}`,
  ];

  const specifications: Record<string, string> = {
    'Catalog SKU': folder.sku,
    'Barcode / EAN-13': barcode,
    'Manufacturer / Brand': cls.brandName,
    Department: cls.categoryName,
    Subcategory: cls.subcategoryName,
    'Equipment Class': cls.unitClass,
    'Duty Rating': cls.dutyGrade,
    'Chassis & Materials': cls.materialSpec,
    'Drive / Interface': cls.driveSpec,
    'Capacity / Envelope': cls.capacitySpec,
    Weight: `${cls.weightKg} kg`,
    'Dimensions (L×W×H)': `${cls.dimsCm[0]} × ${cls.dimsCm[1]} × ${cls.dimsCm[2]} cm`,
    'Country of Origin': cls.origin,
    Condition: 'New / Commercial Inspected',
    Currency: 'EUR (€)',
    'Tax Class': 'Standard EU VAT (21%)',
    'Visual Documentation': `${galleryCount} Verified Image${galleryCount === 1 ? '' : 's'}`,
    Warranty: cls.warranty,
  };

  const attributes: Record<string, string> = {
    Department: cls.departmentTag,
    Subcategory: cls.subcategoryName,
    Brand: cls.brandName,
    'Duty Grade': cls.dutyGrade,
    Series: folder.sku.includes('-') ? folder.sku.split('-')[0] : cls.departmentTag,
  };

  const returnInfo =
    '30-day commercial return policy on unused equipment in original packaging with formal RMA support.';

  return {
    productName,
    slug,
    sku: folder.sku,
    barcode,
    brandId: cls.brandId,
    brandName: cls.brandName,
    supplierId: cls.supplierId,
    supplierSku: `EU-${folder.sku}`,
    categoryId: cls.categoryId,
    categoryName: cls.categoryName,
    subcategoryId: cls.subcategoryId,
    subcategoryName: cls.subcategoryName,
    departmentId: cls.categoryId,
    categoryPath: [cls.categoryId, cls.subcategoryId],
    price: cls.basePrice,
    salePrice: cls.salePrice,
    costPrice,
    currency: 'EUR',
    condition: 'New',
    taxClass: 'Standard EU VAT (21%)',
    countryOfOrigin: cls.origin,
    warranty: cls.warranty,
    shippingInfo: cls.shippingInfo,
    returnInfo,
    weight: cls.weightKg,
    length: cls.dimsCm[0],
    width: cls.dimsCm[1],
    height: cls.dimsCm[2],
    shortDescription,
    longDescription,
    highlights,
    specifications,
    attributes,
    seoTitle: `${productName} | Buy in EUR (€)`,
    seoDescription: shortDescription.slice(0, 315),
    featured: Boolean(KNOWN_SKU_METADATA[folder.sku.toUpperCase()] || folder.sku.startsWith('EV-')),
    newArrival: folder.sourceFolder === 'import_staging',
    trending: Boolean(galleryCount > 1 || folder.sku.startsWith('EV-')),
    bestSeller: Boolean(KNOWN_SKU_METADATA[folder.sku.toUpperCase()]),
  };
}

export function buildEnrichedCategoriesFromStorage(
  groups: StorageProductFolderGroup[]
): Category[] {
  if (groups.length === 0) return [];

  const l1Buckets = new Map<
    string,
    { id: string; name: string; image: string; count: number }
  >();
  const l2Buckets = new Map<
    string,
    { id: string; parentId: string; name: string; image: string; count: number }
  >();

  for (const g of groups) {
    const cls = classifyProductBySku(g.sku);
    const l1 = l1Buckets.get(cls.categoryId);
    if (!l1) {
      l1Buckets.set(cls.categoryId, {
        id: cls.categoryId,
        name: cls.categoryName,
        image: g.mainImage || '',
        count: 1,
      });
    } else {
      l1.count++;
      if (!l1.image && g.mainImage) l1.image = g.mainImage;
    }

    const l2 = l2Buckets.get(cls.subcategoryId);
    if (!l2) {
      l2Buckets.set(cls.subcategoryId, {
        id: cls.subcategoryId,
        parentId: cls.categoryId,
        name: cls.subcategoryName,
        image: g.mainImage || '',
        count: 1,
      });
    } else {
      l2.count++;
      if (!l2.image && g.mainImage) l2.image = g.mainImage;
    }
  }

  let order = 1;
  const result: Category[] = [];

  for (const b of l1Buckets.values()) {
    result.push({
      categoryId: b.id,
      categoryName: b.name,
      slug: slugify(b.name) || b.id,
      parentCategory: null,
      level: 1,
      ancestorIds: [],
      fullPath: slugify(b.name) || b.id,
      image: b.image,
      description: `${b.count} live products in ${b.name} priced in EUR (€).`,
      featured: true,
      popular: true,
      sortOrder: order++,
      status: 'active',
    });
  }

  for (const sub of l2Buckets.values()) {
    const parentSlug =
      slugify(l1Buckets.get(sub.parentId)?.name || sub.parentId) || sub.parentId;
    const subSlug = slugify(sub.name) || sub.id;
    result.push({
      categoryId: sub.id,
      categoryName: sub.name,
      slug: subSlug,
      parentCategory: sub.parentId,
      level: 2,
      ancestorIds: [sub.parentId],
      fullPath: `${parentSlug}/${subSlug}`,
      image: sub.image,
      description: `${sub.count} specialized SKUs in ${sub.name} priced in EUR (€).`,
      featured: false,
      popular: true,
      sortOrder: order++,
      status: 'active',
    });
  }

  return result;
}

export function buildEnrichedBrandsFromStorage(
  groups: StorageProductFolderGroup[]
): Brand[] {
  if (groups.length === 0) return [];

  const brandBuckets = new Map<
    string,
    { id: string; name: string; logo: string; categoryIds: Set<string>; count: number }
  >();

  for (const g of groups) {
    const cls = classifyProductBySku(g.sku);
    const existing = brandBuckets.get(cls.brandId);
    if (!existing) {
      brandBuckets.set(cls.brandId, {
        id: cls.brandId,
        name: cls.brandName,
        logo: g.mainImage || '',
        categoryIds: new Set([cls.categoryId, cls.subcategoryId]),
        count: 1,
      });
    } else {
      existing.count++;
      existing.categoryIds.add(cls.categoryId);
      existing.categoryIds.add(cls.subcategoryId);
      if (!existing.logo && g.mainImage) existing.logo = g.mainImage;
    }
  }

  return Array.from(brandBuckets.values()).map((b) => ({
    brandId: b.id,
    brandName: b.name,
    slug: slugify(b.name) || b.id,
    logo: b.logo,
    description: `Authorized commercial division with ${b.count} live SKUs priced in EUR (€), complete technical documentation, and European warranty coverage.`,
    website: 'https://supplies-for-sales.com',
    categoryIds: Array.from(b.categoryIds),
    featured: true,
    status: 'active',
  }));
}

export function buildDynamicCategoriesFromProducts(products: Product[]): Category[] {
  if (products.length === 0) return [];
  const buckets = new Map<string, { id: string; name: string; image: string; count: number }>();

  for (const p of products) {
    const rawCat = (p.categoryId || 'uncategorized').trim();
    if (!rawCat || /^(import_staging_simple|import_staging)$/i.test(rawCat)) continue;
    // Split hierarchical breadcrumb strings like "Zu verkaufen > Garten > Rasenmäher" -> top-level & leaf
    const parts = rawCat.split('>').map((s) => s.trim()).filter(Boolean);
    const displayName = parts.length > 1 ? parts[1] : parts[0] || rawCat;
    const catId = rawCat;
    const existing = buckets.get(catId);
    if (!existing) {
      buckets.set(catId, {
        id: catId,
        name: displayName,
        image: p.mainImage || '',
        count: 1,
      });
    } else {
      existing.count++;
      if (!existing.image && p.mainImage) existing.image = p.mainImage;
    }
  }

  let order = 1;
  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .map((b) => ({
      categoryId: b.id,
      categoryName: b.name,
      slug: slugify(b.id) || slugify(b.name) || `cat-${order}`,
      parentCategory: null,
      level: 1 as const,
      ancestorIds: [],
      fullPath: slugify(b.id) || slugify(b.name) || `cat-${order}`,
      image: b.image,
      description: `${b.count} live products in ${b.name}.`,
      featured: order <= 8,
      popular: order <= 12,
      sortOrder: order++,
      status: 'active' as const,
    }));
}

export function buildDynamicBrandsFromProducts(products: Product[]): Brand[] {
  if (products.length === 0) return [];
  const buckets = new Map<string, { id: string; name: string; logo: string; categoryIds: Set<string>; count: number }>();
  for (const p of products) {
    const bName = (p.brandId || '').trim();
    if (!bName) continue;
    const existing = buckets.get(bName);
    if (!existing) {
      buckets.set(bName, {
        id: bName,
        name: bName,
        logo: p.mainImage || '',
        categoryIds: new Set([p.categoryId].filter(Boolean)),
        count: 1,
      });
    } else {
      existing.count++;
      if (p.categoryId) existing.categoryIds.add(p.categoryId);
      if (!existing.logo && p.mainImage) existing.logo = p.mainImage;
    }
  }
  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .map((b) => ({
      brandId: b.id,
      brandName: b.name,
      slug: slugify(b.name) || b.id,
      logo: b.logo,
      description: `${b.count} live products by ${b.name}.`,
      categoryIds: Array.from(b.categoryIds),
      featured: true,
      status: 'active' as const,
    }));
}

// ---------- FULL 5-LANGUAGE LOCALIZATION ENGINE (EN / IT / ES / DE / FR) ----------

const FAMILY_TRANSLATIONS: Record<
  ClassificationInfo['family'],
  Partial<Record<
    SupportedLanguage,
    {
      titleTemplate: (sku: string, variantFlag: boolean) => string;
      dutyGrade: string;
      materialSpec: string;
      driveSpec: string;
      capacitySpec: (variantFlag: boolean) => string;
      compatibility: string;
      compliance: string;
      packaging: string;
      warranty: string;
      shipping: string;
      departmentTag: string;
      unitClass: (sku: string, variantFlag: boolean) => string;
    }
  >> & {
    en: {
      titleTemplate: (sku: string, variantFlag: boolean) => string;
      dutyGrade: string;
      materialSpec: string;
      driveSpec: string;
      capacitySpec: (variantFlag: boolean) => string;
      compatibility: string;
      compliance: string;
      packaging: string;
      warranty: string;
      shipping: string;
      departmentTag: string;
      unitClass: (sku: string, variantFlag: boolean) => string;
    };
  }
> = {
  ev: {
    en: {
      titleTemplate: (sku) => `Commercial Electric Utility Vehicle · Model ${sku}`,
      dutyGrade: 'Heavy Commercial Fleet & Municipal',
      materialSpec:
        'Anti-corrosion hot-dip galvanized or e-coated tubular steel chassis with automotive TPO body panels',
      driveSpec:
        'High-efficiency AC brushless traction motor with regenerative braking & smart CAN-bus controller',
      capacitySpec: (isCargo) =>
        isCargo
          ? '500 kg rear cargo bed payload · 75–95 km operational range per charge'
          : '4–6 passenger ergonomic seating · 25% gradeability · quiet <58 dB acoustic profile',
      compatibility:
        'Compatible with standard EU Type-F 230V / 16A industrial smart chargers, fleet telematics modules, and tow hitch accessories.',
      compliance:
        'CE Machinery Directive compliant, electromagnetic compatibility tested (EMC), weatherproof IP65 drivetrain controller.',
      packaging:
        'Delivered pre-inspected on reinforced wooden transport skid with onboard smart charger, ignition keyset, and operator dossier.',
      warranty: '24-Month Drivetrain & Chassis Commercial Warranty',
      shipping:
        'Scheduled palletized freight carrier dispatch within 3-5 business days across Europe.',
      departmentTag: 'Fleet Mobility',
      unitClass: (_, isCargo) =>
        isCargo
          ? '48V/72V Electric Cargo Utility Vehicle'
          : 'Zero-Emission Campus & Resort Passenger Cart',
    },
    it: {
      titleTemplate: (sku) => `Veicolo Elettrico Commerciale Utilitario · Modello ${sku}`,
      dutyGrade: 'Flotta Commerciale Pesante & Uso Municipale',
      materialSpec:
        'Telaio tubolare in acciaio zincato a caldo anticorrosione con carrozzeria automobilistica in TPO',
      driveSpec:
        'Motore di trazione AC brushless ad alta efficienza con frenata rigenerativa e centralina CAN-bus intelligente',
      capacitySpec: (isCargo) =>
        isCargo
          ? 'Cassone posteriore da 500 kg · autonomia operativa 75–95 km per carica'
          : 'Seduta ergonomica 4–6 passeggeri · pendenza superabile 25% · marcia silenziosa <58 dB',
      compatibility:
        'Compatibile con caricabatterie industriali EU Schuko 230V / 16A, moduli telematici di flotta e gancio traino.',
      compliance:
        'Conforme alla Direttiva Macchine CE, testato EMC e dotato di controller trasmissione stagno IP65.',
      packaging:
        'Consegnato pre-ispezionato su pedana rinforzata con caricabatterie di bordo, doppie chiavi e manuale tecnico.',
      warranty: 'Garanzia Commerciale 24 Mesi su Trasmissione e Telaio',
      shipping:
        'Spedizione programmata su pallet in tutta Europa entro 3-5 giorni lavorativi.',
      departmentTag: 'Mobilità Flotte',
      unitClass: (_, isCargo) =>
        isCargo
          ? 'Veicolo Elettrico Cassonato 48V/72V da Lavoro'
          : 'Navetta Elettrica Zero Emissioni per Strutture e Campus',
    },
    es: {
      titleTemplate: (sku) => `Vehículo Eléctrico Utilitario Comercial · Modelo ${sku}`,
      dutyGrade: 'Flota Comercial Pesada y Uso Municipal',
      materialSpec:
        'Chasis tubular de acero galvanizado anticorrosión con carrocería automotriz en TPO',
      driveSpec:
        'Motor de tracción AC sin escobillas de alta eficiencia con frenado regenerativo y controlador CAN-bus',
      capacitySpec: (isCargo) =>
        isCargo
          ? 'Carga útil de 500 kg en caja trasera · autonomía operativa de 75–95 km por carga'
          : 'Capacidad ergonómica para 4–6 pasajeros · pendiente del 25% · perfil acústico <58 dB',
      compatibility:
        'Compatible con cargadores inteligentes industriales UE 230V / 16A, módulos telemáticos y kit de enganche.',
      compliance:
        'Cumple la Directiva de Maquinaria CE, ensayos EMC y protección climática IP65 en la transmisión.',
      packaging:
        'Entregado preinspeccionado sobre palet reforzado con cargador inteligente integrado, juego de llaves y dossier técnico.',
      warranty: 'Garantía Comercial de 24 Meses en Transmisión y Chasis',
      shipping:
        'Envío programado por transporte paletizado en 3-5 días hábiles a toda Europa.',
      departmentTag: 'Movilidad de Flotas',
      unitClass: (_, isCargo) =>
        isCargo
          ? 'Vehículo Eléctrico de Carga 48V/72V'
          : 'Vehículo Eléctrico Cero Emisiones para Campus y Resort',
    },
    de: {
      titleTemplate: (sku) => `Gewerbliches Elektro-Nutzfahrzeug · Modell ${sku}`,
      dutyGrade: 'Schwerer Flotten- & Kommunaleinsatz',
      materialSpec:
        'Korrosionsgeschützter feuerverzinkter Stahlrohrrahmen mit schlagfester TPO-Karosserie',
      driveSpec:
        'Hocheffizienter bürstenloser AC-Fahrmotor mit Rekuperationsbremse und CAN-Bus-Steuerung',
      capacitySpec: (isCargo) =>
        isCargo
          ? '500 kg Ladeflächen-Nutzlast · 75–95 km Reichweite pro Ladung'
          : 'Ergonomische 4–6 Sitzplätze · 25% Steigfähigkeit · leise <58 dB',
      compatibility:
        'Kompatibel mit EU 230V / 16A Industrieladegeräten, Flottentelematik und Anhängerkupplung.',
      compliance:
        'CE-Maschinenrichtlinie konform, EMV-geprüft und wetterfeste IP65-Antriebssteuerung.',
      packaging:
        'Vorgeprüft auf verstärkter Transportpalette inklusive Bordladegerät, Schlüsselsatz und Betriebshandbuch.',
      warranty: '24 Monate Gewerbe-Garantie auf Antrieb & Fahrgestell',
      shipping:
        'Planmäßiger Speditionsversand auf Palette europaweit innerhalb von 3–5 Werktagen.',
      departmentTag: 'Flottenmobilität',
      unitClass: (_, isCargo) =>
        isCargo
          ? '48V/72V Elektro-Transportfahrzeug mit Pritsche'
          : 'Emissionsfreies Campus- & Resort-Elektrofahrzeug',
    },
    fr: {
      titleTemplate: (sku) => `Véhicule Utilitaire Électrique Professionnel · Modèle ${sku}`,
      dutyGrade: 'Flotte Professionnelle Lourde & Collectivités',
      materialSpec:
        'Châssis tubulaire en acier galvanisé à chaud anticorrosion avec carrosserie TPO automobile',
      driveSpec:
        'Moteur de traction AC sans balais haute efficacité avec freinage régénératif et contrôleur CAN-bus',
      capacitySpec: (isCargo) =>
        isCargo
          ? 'Charge utile plateau arrière 500 kg · autonomie de 75–95 km par charge'
          : '4–6 places ergonomiques · pente franchissable 25% · fonctionnement silencieux <58 dB',
      compatibility:
        'Compatible avec chargeurs industriels UE 230V / 16A, modules télématiques et attelage remorque.',
      compliance:
        'Conforme Directive Machines CE, compatibilité électromagnétique EMC et contrôleur étanche IP65.',
      packaging:
        'Livré pré-inspecté sur palette renforcée avec chargeur embarqué, jeu de clés et dossier technique.',
      warranty: 'Garantie Professionnelle 24 Mois Transmission & Châssis',
      shipping:
        'Expédition programmée sur palette en 3 à 5 jours ouvrés partout en Europe.',
      departmentTag: 'Mobilité de Flotte',
      unitClass: (_, isCargo) =>
        isCargo
          ? 'Utilitaire Électrique Benne 48V/72V'
          : 'Navette Électrique Zéro Émission Campus & Hôtellerie',
    },
  },
  known: {
    en: {
      titleTemplate: (sku) => `${KNOWN_SKU_METADATA[sku.toUpperCase()]?.name || sku} (${sku})`,
      dutyGrade: 'Heavy-Duty Professional',
      materialSpec: 'Powder-coated structural steel chassis & chemical-resistant hopper',
      driveSpec: 'Enclosed commercial gearbox with stainless steel metering components',
      capacitySpec: () => 'Continuous turf, agricultural, and municipal application rate stability',
      compatibility:
        'Engineered for commercial lawn tractors, zero-turn fleet mounts, Category I/II 3-point tractor hitches, or municipal contractor trailers.',
      compliance:
        'Built to EN ISO agricultural and groundcare safety standards with shielded rotating components and UV/chemical-resistant coatings.',
      packaging:
        'Supplied complete with mounting hardware, calibration chart, operator manual, and factory pre-delivery inspection checklist.',
      warranty: '12-Month Commercial Equipment Warranty',
      shipping:
        'Dispatched from regional European hub via insured pallet courier in 2-4 business days.',
      departmentTag: 'Turf & Groundcare',
      unitClass: (sku) =>
        KNOWN_SKU_METADATA[sku.toUpperCase()]?.classLabel || 'Commercial Turf Equipment',
    },
    it: {
      titleTemplate: (sku) =>
        `${KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.it || sku} (${sku})`,
      dutyGrade: 'Professionale Heavy-Duty',
      materialSpec: 'Telaio in acciaio strutturale verniciato a polvere o Inox 304 e tramoggia anti-UV',
      driveSpec: 'Riduttore meccanico/PTO schermato con organi di dosaggio in acciaio inox',
      capacitySpec: () => 'Distribuzione uniforme per prati sportivi, parchi, vigneti e aziende agricole',
      compatibility:
        'Progettato per trattorini professionali, macchine zero-turn, attacchi a 3 punti Categoria I/II e rimorchi municipali.',
      compliance:
        'Costruito secondo le normative di sicurezza EN ISO con protezioni sugli organi rotanti e rivestimenti chimico-resistenti.',
      packaging:
        'Fornito completo di bulloneria di fissaggio, tabella di taratura, manuale d’uso e scheda di pre-consegna.',
      warranty: 'Garanzia Commerciale 12 Mesi su Attrezzatura',
      shipping:
        'Spedizione dal polo logistico europeo con corriere espresso assicurato in 2-4 giorni lavorativi.',
      departmentTag: 'Cura del Verde & Prato',
      unitClass: (sku) =>
        KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.it ||
        'Attrezzatura Professionale per Tappeti Erbosi',
    },
    es: {
      titleTemplate: (sku) =>
        `${KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.es || sku} (${sku})`,
      dutyGrade: 'Uso Profesional Intensivo',
      materialSpec: 'Chasis estructural de acero pintado al polvo o Inox 304 y tolva resistente a UV',
      driveSpec: 'Caja de engranajes sellada / TDF con dosificador en acero inoxidable',
      capacitySpec: () => 'Cobertura uniforme para campos deportivos, parques, huertos y municipalidades',
      compatibility:
        'Diseñado para tractores cortacésped comerciales, giro cero, enganches de 3 puntos Categoría I/II y remolques de servicio.',
      compliance:
        'Fabricado conforme a normas de seguridad agrícola EN ISO con protecciones en piezas rotativas y acabado anticorrosión.',
      packaging:
        'Se entrega completo con herrajes de montaje, tabla de calibración, manual de operador y control de preentrega.',
      warranty: 'Garantía Comercial de 12 Meses en Maquinaria',
      shipping:
        'Despacho desde almacén regional europeo por transporte paletizado asegurado en 2-4 días hábiles.',
      departmentTag: 'Césped y Jardinería Pro',
      unitClass: (sku) =>
        KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.es ||
        'Maquinaria Profesional para Césped',
    },
    de: {
      titleTemplate: (sku) =>
        `${KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.de || sku} (${sku})`,
      dutyGrade: 'Schwerer Profi-Dauereinsatz',
      materialSpec: 'Pulverbeschichteter Stahlrahmen oder 304-Edelstahl mit UV-beständigem Behälter',
      driveSpec: 'Gekapseltes Industriegetriebe / Zapfwellenantrieb mit Edelstahl-Dosiersystem',
      capacitySpec: () => 'Präzise Ausbringung für Golfplätze, Kommunen, Weinbau und Landwirtschaft',
      compatibility:
        'Passend für Gewerbe-Rasentraktoren, Zero-Turn-Flotten, Dreipunkt-Kat. I/II und Kommunalanhänger.',
      compliance:
        'Gefertigt nach EN-ISO-Sicherheitsnormen mit gekapselten Antrieben und chemikalienbeständiger Beschichtung.',
      packaging:
        'Lieferung komplett mit Montagematerial, Streutabelle, Bedienungsanleitung und Werks-Prüfprotokoll.',
      warranty: '12 Monate Gewerbe-Gerätegarantie',
      shipping:
        'Versand ab europäischem Zentrallager per versicherter Spedition in 2–4 Werktagen.',
      departmentTag: 'Rasen- & Grundstückspflege',
      unitClass: (sku) =>
        KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.de ||
        'Gewerbliche Rasenpflegetechnik',
    },
    fr: {
      titleTemplate: (sku) =>
        `${KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.fr || sku} (${sku})`,
      dutyGrade: 'Usage Professionnel Intensif',
      materialSpec: 'Châssis acier époxy ou Inox 304 et trémie haute densité anti-UV',
      driveSpec: 'Boîtier d’engrenages étanche / prise de force avec dosage inox de précision',
      capacitySpec: () => 'Épandage régulier pour golfs, collectivités, vignobles et exploitations agricoles',
      compatibility:
        'Conçu pour tracteurs de tonte pro, tondeuses rayon zéro, attelages 3 points Cat. I/II et remorques.',
      compliance:
        'Conforme aux normes de sécurité EN ISO avec carters de protection et revêtement antichimique.',
      packaging:
        'Livré complet avec kit de fixation, tableau de réglage, manuel opérateur et fiche d’inspection usine.',
      warranty: 'Garantie Professionnelle 12 Mois Équipement',
      shipping:
        'Expédition depuis notre plateforme européenne sous 2 à 4 jours ouvrés par transport assuré.',
      departmentTag: 'Gazon & Espaces Verts',
      unitClass: (sku) =>
        KNOWN_SKU_METADATA[sku.toUpperCase()]?.localizedNames.fr ||
        'Équipement Professionnel Entretien Pelouse',
    },
  },
  row: {
    en: {
      titleTemplate: (sku) => `Groundcare & Agricultural Equipment Unit · ${sku}`,
      dutyGrade: 'Commercial Agricultural',
      materialSpec:
        'Heavy-wall structural steel weldments finished in baked industrial polyurethane enamel with hardened steel wear pins',
      driveSpec:
        'Mechanical / Category I-II agricultural hitch & PTO-ready auxiliary drive architecture',
      capacitySpec: () =>
        'Rated for continuous seasonal cultivation, paddock maintenance, estate grading, and commercial landscaping workloads',
      compatibility:
        'Direct-fit compatibility with compact utility tractors, estate transport frames, and Euro-standard Category I/II linkages.',
      compliance:
        'CE agricultural equipment safety labeled with reinforced pinch-point guarding and traceable batch serialization.',
      packaging:
        'Ships banded on an industrial Euro-pallet or heavy carton including hardware kit and EU technical documentation.',
      warranty: '12-Month Standard Commercial Warranty',
      shipping: 'Ships within 2-3 business days via tracked commercial freight or parcel express.',
      departmentTag: 'Field Machinery',
      unitClass: (sku) => `Series ${sku} Agricultural & Estate Implement`,
    },
    it: {
      titleTemplate: (sku) => `Unità Agricola e Manutenzione Terreni · ${sku}`,
      dutyGrade: 'Agricolo Professionale',
      materialSpec:
        'Struttura saldata in acciaio ad alto spessore con verniciatura poliuretanica a forno e perni temprati',
      driveSpec:
        'Attacco agricolo meccanico Categoria I-II predisposto per presa di forza e trazione di campo',
      capacitySpec: () =>
        'Dimensionata per lavorazione stagionale, manutenzione tenute, livellamento e verde commerciale',
      compatibility:
        'Compatibilità diretta con trattori compatti, telai porta-attrezzi ed attacchi europei Categoria I/II.',
      compliance:
        'Certificazione di sicurezza CE attrezzature agricole con carter antinfortunistici e matricola tracciabile.',
      packaging:
        'Spedito reggiato su Euro-pallet industriale o imballo rinforzato completo di minuteria e documentazione UE.',
      warranty: 'Garanzia Commerciale Standard 12 Mesi',
      shipping:
        'Spedizione in 2-3 giorni lavorativi con corriere tracciato espresso o trasporto merci.',
      departmentTag: 'Macchine da Campo',
      unitClass: (sku) => `Attrezzatura Agricola & Tenute Serie ${sku}`,
    },
    es: {
      titleTemplate: (sku) => `Implemento Agrícola y de Mantenimiento de Terrenos · ${sku}`,
      dutyGrade: 'Agrícola Comercial',
      materialSpec:
        'Soldadura estructural en acero de pared gruesa con esmalte poliuretano horneado y pasadores templados',
      driveSpec:
        'Enganche agrícola mecánico Categoría I-II preparado para TDF y trabajo continuo en campo',
      capacitySpec: () =>
        'Diseñado para cultivo estacional, mantenimiento de fincas, nivelación y paisajismo comercial',
      compatibility:
        'Compatibilidad directa con tractores compactos, bastidores utilitarios y enganches estándar europeos Categoría I/II.',
      compliance:
        'Marcado CE de seguridad para maquinaria agrícola con protecciones reforzadas y trazabilidad de lote.',
      packaging:
        'Se envía flejado sobre Europalet industrial o caja reforzada con kit de tornillería y ficha técnica UE.',
      warranty: 'Garantía Comercial Estándar de 12 Meses',
      shipping:
        'Envío en 2-3 días hábiles mediante transporte comercial rastreado o paquetería urgente.',
      departmentTag: 'Maquinaria de Campo',
      unitClass: (sku) => `Implemento Agrícola Serie ${sku}`,
    },
    de: {
      titleTemplate: (sku) => `Land- & Grundstückspflegegerät · ${sku}`,
      dutyGrade: 'Gewerbliche Landwirtschaft',
      materialSpec:
        'Starkwandige Stahl-Schweißkonstruktion mit eingebranntem Polyurethanlack und gehärteten Verschleißbolzen',
      driveSpec:
        'Mechanischer Kat. I-II Dreipunktanbau mit zapfwellenbereiter Zusatzantriebsarchitektur',
      capacitySpec: () =>
        'Ausgelegt für kontinuierliche Bodenbearbeitung, Weidepflege, Planierarbeiten und Landschaftsbau',
      compatibility:
        'Direkt passend für Kompakttraktoren, Kommunalträger und genormte Kat. I/II Dreipunktaufnahmen.',
      compliance:
        'CE-Landmaschinensicherheitskennzeichnung mit verstärktem Berührungsschutz und Seriennummerierung.',
      packaging:
        'Lieferung gebündelt auf Industrie-Europalette inkl. Befestigungssatz und EU-Dokumentation.',
      warranty: '12 Monate Standard-Gewerbegarantie',
      shipping: 'Versand innerhalb von 2–3 Werktagen per verfolgter Spedition oder Paketdienst.',
      departmentTag: 'Feld- & Landtechnik',
      unitClass: (sku) => `Land- & Kommunal-Anbaugerät Serie ${sku}`,
    },
    fr: {
      titleTemplate: (sku) => `Équipement Agricole & Entretien des Sols · ${sku}`,
      dutyGrade: 'Agricole Professionnel',
      materialSpec:
        'Châssis mécano-soudé acier forte épaisseur avec laque polyuréthane cuite au four et axes traités',
      driveSpec:
        'Attelage agricole mécanique Catégorie I-II prêt pour prise de force et travail intensif',
      capacitySpec: () =>
        'Conçu pour le travail saisonnier des sols, l’entretien des domaines, le nivellement et le paysage',
      compatibility:
        'Montage direct sur micro-tracteurs utilitaires et attelages européens Catégorie I/II.',
      compliance:
        'Certification CE équipements agricoles avec carters de sécurité renforcés et traçabilité par lot.',
      packaging:
        'Expédié cerclé sur palette Europe ou carton renforcé avec boulonnerie et dossier technique UE.',
      warranty: 'Garantie Professionnelle Standard 12 Mois',
      shipping: 'Expédition sous 2 à 3 jours ouvrés par messagerie suivie ou transport routier.',
      departmentTag: 'Matériel Agricole',
      unitClass: (sku) => `Équipement Agricole Série ${sku}`,
    },
  },
  industrial: {
    en: {
      titleTemplate: (sku, isDrivetrain) =>
        `${
          isDrivetrain
            ? 'OEM Fleet Service & Drivetrain Sub-Assembly'
            : 'Commercial Workshop & Equipment Replacement Component'
        } · SKU ${sku}`,
      dutyGrade: 'Industrial Standard',
      materialSpec:
        'CNC-machined alloy steel, high-tensile fasteners, or reinforced industrial composite rated for cyclic vibration',
      driveSpec:
        'Drop-in OEM tolerance fitment engineered for rapid workshop installation and minimal equipment downtime',
      capacitySpec: () =>
        'Tested for continuous MRO facility procurement, agricultural equipment servicing, and fleet bay stock',
      compatibility:
        'Cross-referenced for direct integration across commercial utility vehicles, turf spreaders, groundcare attachments, and EU workshop tooling.',
      compliance:
        'RoHS & REACH material compliant, batch-inspected to ISO 9001 quality management tolerances.',
      packaging:
        'Individually barcoded, protective-wrapped anti-static/VCI commercial carton ready for immediate shelf binning or parcel dispatch.',
      warranty: '12-Month Manufacturer Replacement Guarantee',
      shipping: 'Next-business-day European warehouse dispatch on active in-stock SKUs.',
      departmentTag: 'Commercial Supplies',
      unitClass: (_, isDrivetrain) =>
        isDrivetrain
          ? 'OEM Fleet Service & Drivetrain Sub-Assembly'
          : 'Commercial Workshop & Equipment Replacement Component',
    },
    it: {
      titleTemplate: (sku, isDrivetrain) =>
        `${
          isDrivetrain
            ? 'Ricambio OEM Trasmissione e Manutenzione Flotta'
            : 'Componente di Ricambio per Officina e Attrezzature'
        } · SKU ${sku}`,
      dutyGrade: 'Standard Industriale',
      materialSpec:
        'Acciaio legato lavorato CNC, viteria ad alta resistenza o composito industriale anti-vibrazioni',
      driveSpec:
        'Tolleranza OEM plug-and-play per installazione rapida in officina e fermo macchina ridotto al minimo',
      capacitySpec: () =>
        'Collaudato per manutenzione MRO continua, assistenza macchine agricole e magazzini ricambi',
      compatibility:
        'Compatibilità incrociata con veicoli elettrici utilitari, spandiconcime, attrezzature da campo e utensileria UE.',
      compliance:
        'Conforme alle direttive RoHS & REACH, lotto controllato secondo tolleranze qualità ISO 9001.',
      packaging:
        'Confezionato con codice a barre individuale e protezione anticorrosione VCI pronto per scaffale o spedizione.',
      warranty: 'Garanzia di Sostituzione Produttore 12 Mesi',
      shipping: 'Spedizione dal magazzino europeo il giorno lavorativo successivo per articoli a stock.',
      departmentTag: 'Forniture Commerciali',
      unitClass: (_, isDrivetrain) =>
        isDrivetrain
          ? 'Gruppo Trasmissione e Assistenza Flotta OEM'
          : 'Componente di Ricambio Industriale e Officina',
    },
    es: {
      titleTemplate: (sku, isDrivetrain) =>
        `${
          isDrivetrain
            ? 'Subconjunto OEM de Transmisión y Servicio de Flota'
            : 'Componente Comercial de Repuesto y Taller'
        } · SKU ${sku}`,
      dutyGrade: 'Estándar Industrial',
      materialSpec:
        'Acero aleado mecanizado CNC, fijaciones de alta tracción o compuesto industrial resistente a vibraciones',
      driveSpec:
        'Ajuste directo de tolerancia OEM diseñado para instalación rápida en taller y mínimo tiempo de inactividad',
      capacitySpec: () =>
        'Probado para aprovisionamiento MRO continuo, mantenimiento agrícola y stock técnico de flotas',
      compatibility:
        'Referencia cruzada para vehículos eléctricos utilitarios, esparcidores, implementos agrícolas y equipos de taller UE.',
      compliance:
        'Cumple normativas RoHS y REACH, inspeccionado por lote bajo tolerancias de calidad ISO 9001.',
      packaging:
        'Caja comercial protegida VCI/antiestática con código de barras individual lista para estantería o envío urgente.',
      warranty: 'Garantía de Reemplazo de Fabricante 12 Meses',
      shipping: 'Despacho al día siguiente hábil desde almacén europeo en referencias en stock.',
      departmentTag: 'Suministros Comerciales',
      unitClass: (_, isDrivetrain) =>
        isDrivetrain
          ? 'Subconjunto OEM de Transmisión y Flota'
          : 'Componente de Repuesto para Taller y Maquinaria',
    },
    de: {
      titleTemplate: (sku, isDrivetrain) =>
        `${
          isDrivetrain
            ? 'OEM-Flottenservice- & Antriebsbaugruppe'
            : 'Gewerbliches Werkstatt- & Geräteersatzteil'
        } · SKU ${sku}`,
      dutyGrade: 'Industriestandard',
      materialSpec:
        'CNC-bearbeiteter legierter Stahl, hochfeste Verbindungselemente oder vibrationsbeständiger Industriekunststoff',
      driveSpec:
        'Passgenaue OEM-Toleranz für schnellen Werkstatteinbau und minimale Stillstandszeiten',
      capacitySpec: () =>
        'Geprüft für laufende MRO-Instandhaltung, Landmaschinenservice und Flotten-Ersatzteillager',
      compatibility:
        'Direkt einsetzbar für Elektro-Nutzfahrzeuge, Streuer, Bodenpflegegeräte und EU-Werkstattausrüstung.',
      compliance:
        'RoHS- & REACH-konform, chargengeprüft nach Qualitätsmanagementsystem ISO 9001.',
      packaging:
        'Einzeln barcodierte VCI-/antistatische Schutzverpackung, sofort lager- und versandfertig.',
      warranty: '12 Monate Hersteller-Austauschgarantie',
      shipping: 'Versand am nächsten Werktag ab europäischem Lager bei vorrätigen Artikeln.',
      departmentTag: 'Industriebedarf',
      unitClass: (_, isDrivetrain) =>
        isDrivetrain
          ? 'OEM-Antriebs- & Flottenservice-Baugruppe'
          : 'Gewerbliche Werkstatt- & Ersatzkomponente',
    },
    fr: {
      titleTemplate: (sku, isDrivetrain) =>
        `${
          isDrivetrain
            ? 'Sous-ensemble OEM Transmission & Service Flotte'
            : 'Composant de Rechange Atelier & Équipement Pro'
        } · SKU ${sku}`,
      dutyGrade: 'Standard Industriel',
      materialSpec:
        'Acier allié usiné CNC, visserie haute résistance ou composite industriel résistant aux vibrations cycliques',
      driveSpec:
        'Ajustement direct tolérance OEM conçu pour une pose rapide en atelier et un arrêt machine minimal',
      capacitySpec: () =>
        'Testé pour approvisionnement MRO continu, maintenance agricole et stock technique de flotte',
      compatibility:
        'Compatibilité croisée pour utilitaires électriques, épandeurs, outils de terrain et outillage d’atelier UE.',
      compliance:
        'Conforme RoHS & REACH, contrôlé par lot selon les tolérances qualité ISO 9001.',
      packaging:
        'Emballage individuel code-barres avec protection VCI/antistatique prêt pour mise en rayon ou expédition.',
      warranty: 'Garantie Remplacement Fabricant 12 Mois',
      shipping: 'Expédition le jour ouvré suivant depuis notre entrepôt européen sur articles en stock.',
      departmentTag: 'Fournitures Pro',
      unitClass: (_, isDrivetrain) =>
        isDrivetrain
          ? 'Sous-ensemble OEM Transmission & Flotte'
          : 'Composant de Remplacement Atelier & Machine',
    },
  },
};

const ORIGIN_MAP: Record<string, Partial<Record<SupportedLanguage, string>>> = {
  'Italy / European Union': {
    en: 'Italy / European Union',
    it: 'Italia / Unione Europea',
    es: 'Italia / Unión Europea',
    de: 'Italien / Europäische Union',
    fr: 'Italie / Union Européenne',
  },
  Italy: {
    en: 'Italy',
    it: 'Italia',
    es: 'Italia',
    de: 'Italien',
    fr: 'Italie',
  },
  'European Union': {
    en: 'European Union',
    it: 'Unione Europea',
    es: 'Unión Europea',
    de: 'Europäische Union',
    fr: 'Union Européenne',
  },
  'European Union / CKD Final Assembly': {
    en: 'European Union / Final Assembly',
    it: 'Unione Europea / Assemblaggio Finale',
    es: 'Unión Europea / Ensamblaje Final',
    de: 'Europäische Union / Endmontage',
    fr: 'Union Européenne / Assemblage Final',
  },
  'Germany / European Union': {
    en: 'Germany / European Union',
    it: 'Germania / Unione Europea',
    es: 'Alemania / Unión Europea',
    de: 'Deutschland / Europäische Union',
    fr: 'Allemagne / Union Européenne',
  },
  'Japan / EU Assembly': {
    en: 'Japan / EU Assembly',
    it: 'Giappone / Assemblaggio UE',
    es: 'Japón / Ensamblaje UE',
    de: 'Japan / EU-Montage',
    fr: 'Japon / Assemblage UE',
  },
  'USA / EU Distribution': {
    en: 'USA / EU Distribution',
    it: 'USA / Distribuzione UE',
    es: 'EE. UU. / Distribución UE',
    de: 'USA / EU-Vertrieb',
    fr: 'États-Unis / Distribution UE',
  },
  'Netherlands / European Union': {
    en: 'Netherlands / European Union',
    it: 'Paesi Bassi / Unione Europea',
    es: 'Países Bajos / Unión Europea',
    de: 'Niederlande / Europäische Union',
    fr: 'Pays-Bas / Union Européenne',
  },
  'Netherlands / Italy': {
    en: 'Netherlands / Italy',
    it: 'Paesi Bassi / Italia',
    es: 'Países Bajos / Italia',
    de: 'Niederlande / Italien',
    fr: 'Pays-Bas / Italie',
  },
};

const GENERAL_COPY: Partial<Record<
  SupportedLanguage,
  {
    taxClass: string;
    condition: string;
    conditionSpec: string;
    returnInfo: string;
    seriesLabel: string;
    verifiedImg: (n: number) => string;
    specKeys: {
      sku: string;
      barcode: string;
      brand: string;
      department: string;
      subcategory: string;
      equipmentClass: string;
      dutyRating: string;
      materials: string;
      drive: string;
      capacity: string;
      weight: string;
      dimensions: string;
      origin: string;
      condition: string;
      currency: string;
      taxClass: string;
      visualDocs: string;
      warranty: string;
    };
    attrKeys: {
      department: string;
      subcategory: string;
      brand: string;
      dutyGrade: string;
      series: string;
    };
    shortBuilder: (p: {
      title: string;
      cat: string;
      subcat: string;
      duty: string;
      mat: string;
      drive: string;
      cap: string;
      weight: number;
      dims: string;
      brand: string;
      warranty: string;
      imgCount: number;
    }) => string;
    longSectionsBuilder: (p: {
      title: string;
      sku: string;
      barcode: string;
      cat: string;
      subcat: string;
      brand: string;
      duty: string;
      mat: string;
      drive: string;
      cap: string;
      weight: number;
      dims: [number, number, number];
      compat: string;
      compliance: string;
      packaging: string;
      shipping: string;
      warranty: string;
      taxClass: string;
      imgCount: number;
      customRawLong?: string;
    }) => string;
    highlightsBuilder: (p: {
      sku: string;
      brand: string;
      duty: string;
      mat: string;
      drive: string;
      cap: string;
      weight: number;
      dims: [number, number, number];
      origin: string;
      compat: string;
      compliance: string;
      warranty: string;
      imgCount: number;
    }) => string[];
  }
>> & { en: {
    taxClass: string;
    condition: string;
    conditionSpec: string;
    returnInfo: string;
    seriesLabel: string;
    verifiedImg: (n: number) => string;
    specKeys: {
      sku: string;
      barcode: string;
      brand: string;
      department: string;
      subcategory: string;
      equipmentClass: string;
      dutyRating: string;
      materials: string;
      drive: string;
      capacity: string;
      weight: string;
      dimensions: string;
      origin: string;
      condition: string;
      currency: string;
      taxClass: string;
      visualDocs: string;
      warranty: string;
    };
    attrKeys: {
      department: string;
      subcategory: string;
      brand: string;
      dutyGrade: string;
      series: string;
    };
    shortBuilder: (p: {
      title: string;
      cat: string;
      subcat: string;
      duty: string;
      mat: string;
      drive: string;
      cap: string;
      weight: number;
      dims: string;
      brand: string;
      warranty: string;
      imgCount: number;
    }) => string;
    longSectionsBuilder: (p: {
      title: string;
      sku: string;
      barcode: string;
      cat: string;
      subcat: string;
      brand: string;
      duty: string;
      mat: string;
      drive: string;
      cap: string;
      weight: number;
      dims: [number, number, number];
      compat: string;
      compliance: string;
      packaging: string;
      shipping: string;
      warranty: string;
      taxClass: string;
      imgCount: number;
      customRawLong?: string;
    }) => string;
    highlightsBuilder: (p: {
      sku: string;
      brand: string;
      duty: string;
      mat: string;
      drive: string;
      cap: string;
      weight: number;
      dims: [number, number, number];
      origin: string;
      compat: string;
      compliance: string;
      warranty: string;
      imgCount: number;
    }) => string[];
  } } = {
  en: {
    taxClass: 'Standard EU VAT (21%)',
    condition: 'New',
    conditionSpec: 'New / Commercial Inspected',
    returnInfo: '30-day commercial return policy on unused equipment in original packaging with formal RMA support.',
    seriesLabel: 'Series',
    verifiedImg: (n) => `${n} Verified Image${n === 1 ? '' : 's'}`,
    specKeys: {
      sku: 'Catalog SKU',
      barcode: 'Barcode / EAN-13',
      brand: 'Manufacturer / Brand',
      department: 'Department',
      subcategory: 'Subcategory',
      equipmentClass: 'Equipment Class',
      dutyRating: 'Duty Rating',
      materials: 'Chassis & Materials',
      drive: 'Drive / Interface',
      capacity: 'Capacity / Envelope',
      weight: 'Weight',
      dimensions: 'Dimensions (L×W×H)',
      origin: 'Country of Origin',
      condition: 'Condition',
      currency: 'Currency',
      taxClass: 'Tax Class',
      visualDocs: 'Visual Documentation',
      warranty: 'Warranty',
    },
    attrKeys: {
      department: 'Department',
      subcategory: 'Subcategory',
      brand: 'Brand',
      dutyGrade: 'Duty Grade',
      series: 'Series',
    },
    shortBuilder: (p) =>
      `${p.title} [${p.cat} > ${p.subcat}]: Engineered for ${p.duty.toLowerCase()} workflows with ${p.mat.toLowerCase()}, ${p.drive.toLowerCase()}, and ${p.cap.toLowerCase()}. Weight: ${p.weight} kg (${p.dims} cm). Brand: ${p.brand}. Includes ${p.warranty}, 21% EU VAT invoicing in EUR (€), and ${p.imgCount} verified image${p.imgCount === 1 ? '' : 's'}.`,
    longSectionsBuilder: (p) =>
      [
        `01. Executive Commercial & Technical Overview\n${p.customRawLong ? `${p.customRawLong}\n\n` : ''}The ${p.title} (Catalog SKU: ${p.sku} · EAN/Barcode: ${p.barcode || p.sku}) is listed directly from live Firestore inventory under ${p.cat} › ${p.subcat}. Built by ${p.brand} to ${p.duty} standards for European contractors, facility managers, municipal fleets, and agricultural operations.`,
        `02. Engineering Architecture, Materials & Construction\nStructural Construction: ${p.mat}. Every load-bearing joint, bracket, and fastener is engineered for continuous outdoor humidity, thermal cycling, and mechanical vibration.`,
        `03. Drive System, Capacity & Operating Envelope\nPower & Mechanical Drive: ${p.drive}.\nRated Output & Capacity: ${p.cap}.\nPhysical Footprint: ${p.weight} kg · ${p.dims[0]} cm (L) × ${p.dims[1]} cm (W) × ${p.dims[2]} cm (H).`,
        `04. System Compatibility & Field Deployment\n${p.compat}`,
        `05. Compliance, Safety Assurance & Inspection Archive\n${p.compliance}\nVisual Verification: ${p.imgCount} verified product image${p.imgCount === 1 ? '' : 's'}. ${p.packaging}`,
        `06. Commercial Pricing (EUR), EU VAT Invoicing & Logistics\nPriced in Euros (€) with formal VAT documentation (${p.taxClass}). ${p.shipping} Covered by ${p.warranty} and a 30-day return guarantee.`,
      ].join('\n\n'),
    highlightsBuilder: (p) => [
      `Verified Commercial SKU ${p.sku} · Manufacturer: ${p.brand} (${p.duty})`,
      `Structural Build: ${p.mat}`,
      `Drive & Mechanism: ${p.drive}`,
      `Operational Envelope: ${p.cap}`,
      `Physical Specs: ${p.weight} kg · ${p.dims[0]} × ${p.dims[1]} × ${p.dims[2]} cm · Origin: ${p.origin}`,
      `Compatibility: ${p.compat}`,
      `Compliance & Inspection: ${p.imgCount} verified image${p.imgCount === 1 ? '' : 's'} · ${p.compliance}`,
      `Commercial Assurance: Priced in EUR (€) · 21% EU VAT Invoice · ${p.warranty}`,
    ],
  },
  it: {
    taxClass: 'IVA Standard UE (21%)',
    condition: 'Nuovo',
    conditionSpec: 'Nuovo / Ispezionato Uso Commerciale',
    returnInfo: 'Politica di reso commerciale 30 giorni su attrezzature inutilizzate nell’imballo originale con procedura RMA.',
    seriesLabel: 'Serie',
    verifiedImg: (n) => `${n} Immagin${n === 1 ? 'e' : 'i'} Verificat${n === 1 ? 'a' : 'e'}`,
    specKeys: {
      sku: 'SKU Catalogo',
      barcode: 'Codice a Barre / EAN-13',
      brand: 'Produttore / Marchio',
      department: 'Reparto',
      subcategory: 'Sottocategoria',
      equipmentClass: 'Classe Attrezzatura',
      dutyRating: 'Classe di Utilizzo',
      materials: 'Telaio e Materiali',
      drive: 'Trasmissione / Attacco',
      capacity: 'Capacità / Prestazioni',
      weight: 'Peso',
      dimensions: 'Dimensioni (L×P×H)',
      origin: 'Paese di Origine',
      condition: 'Condizione',
      currency: 'Valuta',
      taxClass: 'Regime Fiscale',
      visualDocs: 'Documentazione Visiva',
      warranty: 'Garanzia',
    },
    attrKeys: {
      department: 'Reparto',
      subcategory: 'Sottocategoria',
      brand: 'Marchio',
      dutyGrade: 'Grado Utilizzo',
      series: 'Serie',
    },
    shortBuilder: (p) =>
      `${p.title} [${p.cat} > ${p.subcat}]: Progettato per utilizzo ${p.duty.toLowerCase()} con ${p.mat.toLowerCase()}, ${p.drive.toLowerCase()} e ${p.cap.toLowerCase()}. Peso: ${p.weight} kg (${p.dims} cm). Marchio: ${p.brand}. Include ${p.warranty}, fatturazione IVA UE 21% in EUR (€) e ${p.imgCount} immagin${p.imgCount === 1 ? 'e' : 'i'} verificat${p.imgCount === 1 ? 'a' : 'e'}.`,
    longSectionsBuilder: (p) =>
      [
        `01. Panoramica Commerciale e Tecnica\n${p.customRawLong ? `${p.customRawLong}\n\n` : ''}Il prodotto ${p.title} (SKU Catalogo: ${p.sku} · EAN: ${p.barcode || p.sku}) è sincronizzato in tempo reale da Firestore nella categoria ${p.cat} › ${p.subcat} su Supplies For Sales. Realizzato da ${p.brand} secondo standard ${p.duty} per aziende europee, municipalità, flotte e operatori agricoli.`,
        `02. Architettura Costruttiva e Materiali\nStruttura Costruttiva: ${p.mat}. Ogni giunto portante, staffa e fissaggio è dimensionato per resistere a umidità esterna continua, escursioni termiche e vibrazioni meccaniche.`,
        `03. Sistema di Trazione, Capacità e Ingombri\nMotore e Trasmissione: ${p.drive}.\nCapacità Operativa: ${p.cap}.\nDati Fisici: Peso indicativo ${p.weight} kg · Dimensioni ${p.dims[0]} cm (L) × ${p.dims[1]} cm (P) × ${p.dims[2]} cm (H).`,
        `04. Compatibilità di Sistema e Impiego Operativo\n${p.compat}`,
        `05. Conformità, Sicurezza e Archivio Ispezione\n${p.compliance}\nVerifica Visiva: ${p.imgCount} immagin${p.imgCount === 1 ? 'e' : 'i'} verificat${p.imgCount === 1 ? 'a' : 'e'}. ${p.packaging}`,
        `06. Prezzi Commerciali (EUR), Fatturazione IVA UE e Logistica\nPrezzo espresso in Euro (€) con regolare fattura (${p.taxClass}). ${p.shipping} Coperto da ${p.warranty} e reso commerciale garantito entro 30 giorni.`,
      ].join('\n\n'),
    highlightsBuilder: (p) => [
      `SKU Commerciale Verificato ${p.sku} · Produttore: ${p.brand} (${p.duty})`,
      `Struttura Costruttiva: ${p.mat}`,
      `Trasmissione e Meccanica: ${p.drive}`,
      `Capacità Operativa: ${p.cap}`,
      `Specifiche Fisiche: ${p.weight} kg · ${p.dims[0]} × ${p.dims[1]} × ${p.dims[2]} cm · Origine: ${p.origin}`,
      `Compatibilità: ${p.compat}`,
      `Conformità e Ispezione: ${p.imgCount} immagin${p.imgCount === 1 ? 'e' : 'i'} · ${p.compliance}`,
      `Garanzia Commerciale: Prezzo in EUR (€) · Fattura IVA UE 21% · ${p.warranty}`,
    ],
  },
  es: {
    taxClass: 'IVA Estándar UE (21%)',
    condition: 'Nuevo',
    conditionSpec: 'Nuevo / Inspeccionado Uso Comercial',
    returnInfo: 'Política de devolución comercial de 30 días para equipos sin uso en su embalaje original con soporte RMA.',
    seriesLabel: 'Serie',
    verifiedImg: (n) => `${n} Imagen${n === 1 ? '' : 'es'} Verificada${n === 1 ? '' : 's'}`,
    specKeys: {
      sku: 'SKU Catálogo',
      barcode: 'Código de Barras / EAN-13',
      brand: 'Fabricante / Marca',
      department: 'Departamento',
      subcategory: 'Subcategoría',
      equipmentClass: 'Clase de Equipo',
      dutyRating: 'Grado de Servicio',
      materials: 'Chasis y Materiales',
      drive: 'Transmisión / Acoplamiento',
      capacity: 'Capacidad / Rendimiento',
      weight: 'Peso',
      dimensions: 'Dimensiones (L×An×Al)',
      origin: 'País de Origen',
      condition: 'Estado',
      currency: 'Moneda',
      taxClass: 'Régimen Fiscal',
      visualDocs: 'Documentación Visual',
      warranty: 'Garantía',
    },
    attrKeys: {
      department: 'Departamento',
      subcategory: 'Subcategoría',
      brand: 'Marca',
      dutyGrade: 'Nivel de Servicio',
      series: 'Serie',
    },
    shortBuilder: (p) =>
      `${p.title} [${p.cat} > ${p.subcat}]: Diseñado para uso ${p.duty.toLowerCase()} con ${p.mat.toLowerCase()}, ${p.drive.toLowerCase()} y ${p.cap.toLowerCase()}. Peso: ${p.weight} kg (${p.dims} cm). Marca: ${p.brand}. Incluye ${p.warranty}, factura con IVA UE 21% en EUR (€) y ${p.imgCount} imagen${p.imgCount === 1 ? '' : 'es'} verificada${p.imgCount === 1 ? '' : 's'}.`,
    longSectionsBuilder: (p) =>
      [
        `01. Resumen Ejecutivo Comercial y Técnico\n${p.customRawLong ? `${p.customRawLong}\n\n` : ''}El producto ${p.title} (SKU: ${p.sku} · EAN: ${p.barcode || p.sku}) se sincroniza directamente desde Firestore en ${p.cat} › ${p.subcat} en Supplies For Sales. Fabricado por ${p.brand} bajo estándares ${p.duty} para contratistas europeos, flotas municipales y explotaciones agrícolas.`,
        `02. Arquitectura de Ingeniería, Materiales y Construcción\nConstrucción Estructural: ${p.mat}. Cada unión portante, soporte y fijación resiste humedad exterior continua, ciclos térmicos y vibración mecánica.`,
        `03. Sistema de Transmisión, Capacidad y Dimensiones\nTransmisión Mecánica: ${p.drive}.\nCapacidad Operativa: ${p.cap}.\nDimensiones Físicas: Peso aproximado de ${p.weight} kg · ${p.dims[0]} cm (L) × ${p.dims[1]} cm (An) × ${p.dims[2]} cm (Al).`,
        `04. Compatibilidad del Sistema y Despliegue\n${p.compat}`,
        `05. Normativa, Seguridad y Archivo de Inspección\n${p.compliance}\nVerificación Visual: ${p.imgCount} imagen${p.imgCount === 1 ? '' : 'es'} verificada${p.imgCount === 1 ? '' : 's'}. ${p.packaging}`,
        `06. Precios Comerciales (EUR), Facturación IVA UE y Logística\nPrecios en Euros (€) con factura oficial (${p.taxClass}). ${p.shipping} Cubierto por ${p.warranty} y garantía comercial de devolución de 30 días.`,
      ].join('\n\n'),
    highlightsBuilder: (p) => [
      `SKU Comercial Verificado ${p.sku} · Fabricante: ${p.brand} (${p.duty})`,
      `Estructura: ${p.mat}`,
      `Transmisión y Mecanismo: ${p.drive}`,
      `Capacidad Operativa: ${p.cap}`,
      `Especificaciones Físicas: ${p.weight} kg · ${p.dims[0]} × ${p.dims[1]} × ${p.dims[2]} cm · Origen: ${p.origin}`,
      `Compatibilidad: ${p.compat}`,
      `Normativa e Inspección: ${p.imgCount} imagen${p.imgCount === 1 ? '' : 'es'} · ${p.compliance}`,
      `Garantía Comercial: Precio en EUR (€) · Factura IVA UE 21% · ${p.warranty}`,
    ],
  },
  de: {
    taxClass: 'Standard EU-MwSt. (21%)',
    condition: 'Neu',
    conditionSpec: 'Neu / Gewerblich Geprüft',
    returnInfo: '30 Tage gewerbliches Rückgaberecht für unbenutzte Ware in Originalverpackung mit RMA-Support.',
    seriesLabel: 'Serie',
    verifiedImg: (n) => `${n} Geprüfte${n === 1 ? 's' : ''} Bild${n === 1 ? '' : 'er'}`,
    specKeys: {
      sku: 'Katalog-SKU',
      barcode: 'Barcode / EAN-13',
      brand: 'Hersteller / Marke',
      department: 'Abteilung',
      subcategory: 'Unterkategorie',
      equipmentClass: 'Geräteklasse',
      dutyRating: 'Belastungsklasse',
      materials: 'Rahmen & Werkstoffe',
      drive: 'Antrieb / Schnittstelle',
      capacity: 'Kapazität / Leistung',
      weight: 'Gewicht',
      dimensions: 'Abmessungen (L×B×H)',
      origin: 'Herkunftsland',
      condition: 'Zustand',
      currency: 'Währung',
      taxClass: 'Steuerklasse',
      visualDocs: 'Bilddokumentation',
      warranty: 'Garantie',
    },
    attrKeys: {
      department: 'Abteilung',
      subcategory: 'Unterkategorie',
      brand: 'Marke',
      dutyGrade: 'Einsatzklasse',
      series: 'Serie',
    },
    shortBuilder: (p) =>
      `${p.title} [${p.cat} > ${p.subcat}]: Entwickelt für ${p.duty.toLowerCase()} mit ${p.mat.toLowerCase()}, ${p.drive.toLowerCase()} und ${p.cap.toLowerCase()}. Gewicht: ${p.weight} kg (${p.dims} cm). Marke: ${p.brand}. Inklusive ${p.warranty}, 21% EU-MwSt.-Rechnung in EUR (€) und ${p.imgCount} geprüften Produktbildern.`,
    longSectionsBuilder: (p) =>
      [
        `01. Kommerzielle & Technische Gesamtübersicht\n${p.customRawLong ? `${p.customRawLong}\n\n` : ''}Das Produkt ${p.title} (Katalog-SKU: ${p.sku} · EAN: ${p.barcode || p.sku}) stammt direkt aus dem Live-Firestore-Bestand unter ${p.cat} › ${p.subcat} auf Supplies For Sales. Hergestellt von ${p.brand} nach ${p.duty}-Standards für europäische Bauunternehmen, Kommunen und Agrarbetriebe.`,
        `02. Konstruktion, Werkstoffe & Verarbeitung\nBauweise: ${p.mat}. Alle tragenden Verbindungen und Befestigungen sind für dauerhafte Außenfeuchte, Temperaturwechsel und mechanische Vibration ausgelegt.`,
        `03. Antriebssystem, Kapazität & Abmessungen\nAntrieb & Mechanik: ${p.drive}.\nLeistungsdaten: ${p.cap}.\nMaße & Gewicht: ca. ${p.weight} kg · ${p.dims[0]} cm (L) × ${p.dims[1]} cm (B) × ${p.dims[2]} cm (H).`,
        `04. Systemkompatibilität & Einsatzbereich\n${p.compat}`,
        `05. Konformität, Sicherheit & Prüfarchiv\n${p.compliance}\nBildnachweis: ${p.imgCount} verifizierte Produktbilder. ${p.packaging}`,
        `06. Preise in EUR (€), EU-MwSt.-Rechnung & Logistik\nTransparente Stückpreise in Euro (€) mit offizieller Rechnung (${p.taxClass}). ${p.shipping} Inklusive ${p.warranty} und 30 Tagen Rückgabegarantie.`,
      ].join('\n\n'),
    highlightsBuilder: (p) => [
      `Geprüfte Gewerbe-SKU ${p.sku} · Hersteller: ${p.brand} (${p.duty})`,
      `Konstruktion: ${p.mat}`,
      `Antrieb & Mechanik: ${p.drive}`,
      `Leistungsbereich: ${p.cap}`,
      `Physische Daten: ${p.weight} kg · ${p.dims[0]} × ${p.dims[1]} × ${p.dims[2]} cm · Herkunft: ${p.origin}`,
      `Kompatibilität: ${p.compat}`,
      `Konformität & Prüfung: ${p.imgCount} Produktbilder · ${p.compliance}`,
      `Handelsgarantie: Preise in EUR (€) · 21% EU-MwSt. · ${p.warranty}`,
    ],
  },
  fr: {
    taxClass: 'TVA Standard UE (21%)',
    condition: 'Neuf',
    conditionSpec: 'Neuf / Contrôlé Usage Pro',
    returnInfo: 'Politique de retour commercial de 30 jours sur équipement non utilisé dans son emballage d’origine avec RMA.',
    seriesLabel: 'Série',
    verifiedImg: (n) => `${n} Image${n === 1 ? '' : 's'} Vérifiée${n === 1 ? '' : 's'}`,
    specKeys: {
      sku: 'SKU Catalogue',
      barcode: 'Code-barres / EAN-13',
      brand: 'Fabricant / Marque',
      department: 'Département',
      subcategory: 'Sous-catégorie',
      equipmentClass: 'Classe d’Équipement',
      dutyRating: 'Indice de Service',
      materials: 'Châssis & Matériaux',
      drive: 'Transmission / Interface',
      capacity: 'Capacité / Plage',
      weight: 'Poids',
      dimensions: 'Dimensions (L×l×H)',
      origin: 'Pays d’Origine',
      condition: 'État',
      currency: 'Devise',
      taxClass: 'Régime Fiscal',
      visualDocs: 'Documentation Visuelle',
      warranty: 'Garantie',
    },
    attrKeys: {
      department: 'Département',
      subcategory: 'Sous-catégorie',
      brand: 'Marque',
      dutyGrade: 'Gamme Service',
      series: 'Série',
    },
    shortBuilder: (p) =>
      `${p.title} [${p.cat} > ${p.subcat}] : Conçu pour un usage ${p.duty.toLowerCase()} avec ${p.mat.toLowerCase()}, ${p.drive.toLowerCase()} et ${p.cap.toLowerCase()}. Poids : ${p.weight} kg (${p.dims} cm). Marque : ${p.brand}. Inclut ${p.warranty}, facturation TVA UE 21% en EUR (€) et ${p.imgCount} image${p.imgCount === 1 ? '' : 's'} vérifiée${p.imgCount === 1 ? '' : 's'}.`,
    longSectionsBuilder: (p) =>
      [
        `01. Synthèse Commerciale et Technique\n${p.customRawLong ? `${p.customRawLong}\n\n` : ''}Le produit ${p.title} (SKU Catalogue : ${p.sku} · EAN : ${p.barcode || p.sku}) est synchronisé en direct depuis Firestore dans ${p.cat} › ${p.subcat} sur Supplies For Sales. Fabriqué par ${p.brand} selon les exigences ${p.duty} pour les entreprises européennes, collectivités et exploitations agricoles.`,
        `02. Architecture d’Ingénierie, Matériaux & Construction\nStructure : ${p.mat}. Chaque assemblage porteur et fixation résiste à l’humidité extérieure continue, aux variations thermiques et aux vibrations mécaniques.`,
        `03. Motorisation, Capacité & Encombrement\nTransmission : ${p.drive}.\nCapacité Nominale : ${p.cap}.\nGabarit : Poids d’environ ${p.weight} kg · ${p.dims[0]} cm (L) × ${p.dims[1]} cm (l) × ${p.dims[2]} cm (H).`,
        `04. Compatibilité Système & Déploiement\n${p.compat}`,
        `05. Conformité, Sécurité & Contrôle Visuel\n${p.compliance}\nVérification Visuelle : ${p.imgCount} image${p.imgCount === 1 ? '' : 's'} vérifiée${p.imgCount === 1 ? '' : 's'}. ${p.packaging}`,
        `06. Tarification EUR (€), Facturation TVA UE & Logistique\nPrix affichés en Euros (€) avec facture officielle (${p.taxClass}). ${p.shipping} Couvert par ${p.warranty} et garantie retour commercial de 30 jours.`,
      ].join('\n\n'),
    highlightsBuilder: (p) => [
      `SKU Professionnel Vérifié ${p.sku} · Fabricant : ${p.brand} (${p.duty})`,
      `Structure : ${p.mat}`,
      `Transmission & Mécanisme : ${p.drive}`,
      `Capacité Opérationnelle : ${p.cap}`,
      `Dimensions & Poids : ${p.weight} kg · ${p.dims[0]} × ${p.dims[1]} × ${p.dims[2]} cm · Origine : ${p.origin}`,
      `Compatibilité : ${p.compat}`,
      `Conformité & Contrôle : ${p.imgCount} image${p.imgCount === 1 ? '' : 's'} · ${p.compliance}`,
      `Assurance Commerciale : Prix en EUR (€) · Facture TVA UE 21% · ${p.warranty}`,
    ],
  },
};

function translateOrigin(rawOrigin: string | undefined, lang: SupportedLanguage): string {
  const clean = (rawOrigin || 'European Union').trim();
  const mapped = ORIGIN_MAP[clean];
  if (mapped && mapped[lang]) return mapped[lang];
  return clean;
}

export interface LocalizedProductCopy {
  productName: string;
  shortDescription: string;
  longDescription: string;
  highlights: string[];
  specifications: Record<string, string>;
  attributes: Record<string, string>;
  localizedCategoryName: string;
  localizedSubcategoryName: string;
  warranty: string;
  shippingInfo: string;
  returnInfo: string;
  taxClass: string;
  condition: string;
  countryOfOrigin: string;
}

export function getLocalizedProductCopy(
  product: Product,
  lang: SupportedLanguage,
  categoryName?: string,
  subcategoryName?: string
): LocalizedProductCopy {
  const tr = product.translations?.[lang];
  const localizedCategoryName =
    tr?.categoryName ||
    translateCategoryName(
      product.categoryId,
      categoryName || product.specifications?.Department || '',
      lang
    );
  const localizedSubcategoryName = translateCategoryName(
    product.subcategoryId || '',
    subcategoryName || product.specifications?.Subcategory || '',
    lang
  );

  const gen = GENERAL_COPY[lang] || GENERAL_COPY.en;

  // Preserve real Firestore product copy whenever language matches native document or no explicit translation overrides it
  const productNativeLang = (product.language || product.languageCode || 'en').toLowerCase().slice(0, 2);
  if (lang === 'en' || productNativeLang === lang || (!tr && product.productName && !product.productName.startsWith('Product '))) {
    return {
      productName: tr?.productName || product.productName,
      shortDescription: tr?.shortDescription || product.shortDescription || '',
      longDescription: tr?.longDescription || product.longDescription || product.shortDescription || '',
      highlights: (tr?.highlights && tr.highlights.length > 0 ? tr.highlights : product.highlights) || [],
      specifications: product.specifications || {},
      attributes: product.attributes || {},
      localizedCategoryName,
      localizedSubcategoryName,
      warranty: tr?.warranty || product.warranty || gen.specKeys.warranty,
      shippingInfo: tr?.shippingInfo || product.shippingInfo || '',
      returnInfo: tr?.returnInfo || product.returnInfo || gen.returnInfo,
      taxClass: product.taxClass || gen.taxClass,
      condition: product.condition || gen.condition,
      countryOfOrigin: translateOrigin(product.countryOfOrigin, lang),
    };
  }

  const skuUpper = (product.sku || product.productId || '').toUpperCase();
  const cls = classifyProductBySku(product.sku || product.productId || 'SKU', product.categoryId);
  const famPack = FAMILY_TRANSLATIONS[cls.family][lang] || FAMILY_TRANSLATIONS[cls.family].en;
  const hash = deterministicHash(skuUpper);
  const flag = cls.family === 'ev'
    ? (parseInt(skuUpper.replace(/\D+/g, ''), 10) || 1) % 2 === 0
    : hash % 2 === 0;

  const knownMeta = KNOWN_SKU_METADATA[skuUpper];
  const localizedProductName =
    tr?.productName ||
    product.productName ||
    (knownMeta ? `${knownMeta.localizedNames[lang] || knownMeta.localizedNames.en} (${product.sku})` : famPack.titleTemplate(product.sku || product.productId, flag));

  const localizedOrigin = translateOrigin(product.countryOfOrigin || cls.origin, lang);
  const weightKg = product.weight || 0;
  const dims: [number, number, number] = [
    product.length || 0,
    product.width || 0,
    product.height || 0,
  ];
  const imgCount = product.galleryImages?.length || (product.mainImage ? 1 : 0);
  const brandLabel = product.specifications?.['Manufacturer / Brand'] || product.attributes?.Brand || product.brandId || '';
  const catLabel = localizedCategoryName || categoryName || '';
  const subcatLabel = localizedSubcategoryName || subcategoryName || '';

  return {
    productName: localizedProductName,
    shortDescription: tr?.shortDescription || product.shortDescription || '',
    longDescription: tr?.longDescription || product.longDescription || product.shortDescription || '',
    highlights:
      tr?.highlights && tr.highlights.length > 0
        ? tr.highlights
        : product.highlights || [],
    specifications:
      product.specifications && Object.keys(product.specifications).length > 0
        ? product.specifications
        : {},
    attributes:
      product.attributes && Object.keys(product.attributes).length > 0
        ? product.attributes
        : {},
    localizedCategoryName: catLabel,
    localizedSubcategoryName: subcatLabel,
    warranty: tr?.warranty || product.warranty || famPack.warranty,
    shippingInfo: tr?.shippingInfo || product.shippingInfo || famPack.shipping,
    returnInfo: tr?.returnInfo || product.returnInfo || gen.returnInfo,
    taxClass: product.taxClass || gen.taxClass,
    condition: product.condition || gen.condition,
    countryOfOrigin: localizedOrigin || `${weightKg} ${dims[0]}`,
  };
}
