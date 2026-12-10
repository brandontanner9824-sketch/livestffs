import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { slugify } from './catalogUtils';

/**
 * Admin-only explicit Firestore bootstrapper for the 39 Master Categories
 * and initial 4-level hierarchy nodes (Level 1 -> Level 2 -> Level 3 -> Level 4).
 * Never invoked automatically on mount; strictly triggered by an authenticated Admin
 * inside the Admin Category Management console.
 */
const MASTER_CATEGORY_NAMES: Array<{
  name: string;
  featured?: boolean;
  popular?: boolean;
  googleCategoryId: string;
  children?: Array<{
    name: string;
    children?: Array<{
      name: string;
      children?: string[];
    }>;
  }>;
}> = [
  {
    name: 'Electronics',
    featured: true,
    popular: true,
    googleCategoryId: '222',
    children: [
      {
        name: 'Computers',
        children: [
          {
            name: 'Laptops',
            children: ['Gaming Laptops', 'Business Ultrabooks', 'Workstation Laptops'],
          },
          {
            name: 'Desktops & Servers',
            children: ['Tower Workstations', 'Mini PCs', 'Rackmount Servers'],
          },
        ],
      },
      {
        name: 'Networking',
        children: [
          {
            name: 'Enterprise Routers',
            children: ['Wi-Fi 7 Routers', 'Managed Switches', 'Mesh Systems'],
          },
        ],
      },
    ],
  },
  {
    name: 'Computers & Laptops',
    featured: true,
    popular: true,
    googleCategoryId: '278',
    children: [
      {
        name: 'Monitors & Displays',
        children: [
          {
            name: '4K Monitors',
            children: ['USB-C Monitors', 'Ultrawide Monitors'],
          },
        ],
      },
    ],
  },
  { name: 'Mobile Phones', featured: true, popular: true, googleCategoryId: '267' },
  { name: 'Tablets', featured: false, popular: true, googleCategoryId: '4745' },
  { name: 'TV & Entertainment', featured: true, popular: true, googleCategoryId: '404' },
  { name: 'Audio Equipment', featured: true, popular: false, googleCategoryId: '224' },
  { name: 'Gaming', featured: true, popular: true, googleCategoryId: '1279' },
  { name: 'Cameras', featured: false, popular: false, googleCategoryId: '141' },
  {
    name: 'Office Supplies',
    featured: true,
    popular: true,
    googleCategoryId: '922',
    children: [
      {
        name: 'Printers & Scanners',
        children: [
          {
            name: 'Laser Printers',
            children: ['Monochrome Laser', 'Color Multifunction'],
          },
        ],
      },
    ],
  },
  { name: 'Furniture', featured: true, popular: true, googleCategoryId: '436' },
  { name: 'Home & Kitchen', featured: true, popular: true, googleCategoryId: '536' },
  { name: 'Appliances', featured: true, popular: true, googleCategoryId: '604' },
  { name: 'Garden Equipment', featured: false, popular: true, googleCategoryId: '689' },
  {
    name: 'Tools & Hardware',
    featured: true,
    popular: true,
    googleCategoryId: '632',
    children: [
      {
        name: 'Power Tools',
        children: [
          {
            name: 'Drills & Drivers',
            children: ['Brushless Hammer Drills', 'Impact Drivers'],
          },
        ],
      },
    ],
  },
  { name: 'Building Supplies', featured: false, popular: false, googleCategoryId: '116' },
  {
    name: 'Industrial Equipment',
    featured: true,
    popular: true,
    googleCategoryId: '111',
    children: [
      {
        name: 'Material Handling',
        children: [
          {
            name: 'Pallet Jacks & Lifts',
            children: ['Electric Pallet Jacks', 'Hydraulic Scissor Tables'],
          },
        ],
      },
    ],
  },
  { name: 'Automotive', featured: true, popular: true, googleCategoryId: '888' },
  { name: 'Tyres & Wheels', featured: false, popular: false, googleCategoryId: '913' },
  { name: 'Motorcycle Products', featured: false, popular: false, googleCategoryId: '5614' },
  { name: 'Agricultural Equipment', featured: false, popular: false, googleCategoryId: '3086' },
  { name: 'Pet Supplies', featured: false, popular: true, googleCategoryId: '1' },
  { name: 'Health & Beauty', featured: true, popular: true, googleCategoryId: '469' },
  { name: 'Sports & Fitness', featured: true, popular: true, googleCategoryId: '988' },
  { name: 'Camping & Outdoor', featured: false, popular: true, googleCategoryId: '1011' },
  { name: 'Baby Products', featured: false, popular: false, googleCategoryId: '537' },
  { name: 'Toys & Games', featured: false, popular: true, googleCategoryId: '1239' },
  { name: 'School Supplies', featured: false, popular: false, googleCategoryId: '922' },
  { name: 'Security Products', featured: true, popular: true, googleCategoryId: '2053' },
  { name: 'Solar & Energy', featured: true, popular: true, googleCategoryId: '505390' },
  { name: 'Generators', featured: true, popular: true, googleCategoryId: '503736' },
  { name: 'Water Systems', featured: false, popular: false, googleCategoryId: '2072' },
  { name: 'Pools & Outdoor Living', featured: false, popular: false, googleCategoryId: '2147' },
  { name: 'Fashion', featured: false, popular: true, googleCategoryId: '166' },
  { name: 'Footwear', featured: false, popular: true, googleCategoryId: '187' },
  { name: 'Jewellery', featured: false, popular: false, googleCategoryId: '188' },
  { name: 'Watches', featured: false, popular: false, googleCategoryId: '201' },
  { name: 'Travel & Luggage', featured: false, popular: false, googleCategoryId: '5181' },
  { name: 'Seasonal Items', featured: false, popular: false, googleCategoryId: '8' },
  { name: 'Clearance', featured: true, popular: true, googleCategoryId: '8' },
];

export async function bootstrapMasterCategoriesInFirestore(): Promise<number> {
  const batch = writeBatch(db);
  let count = 0;

  MASTER_CATEGORY_NAMES.forEach((l1, idx) => {
    const l1Id = `cat_${slugify(l1.name).replace(/-/g, '_')}`;
    const l1Slug = slugify(l1.name);
    batch.set(doc(db, 'categories', l1Id), {
      categoryId: l1Id,
      categoryName: l1.name,
      slug: l1Slug,
      parentCategory: null,
      level: 1,
      ancestorIds: [],
      fullPath: l1Slug,
      description: `Shop enterprise and consumer ${l1.name.toLowerCase()} from verified suppliers.`,
      seoTitle: `${l1.name}`,
      seoDescription: `Browse ${l1.name.toLowerCase()} with live inventory, bulk pricing, and fast fulfillment.`,
      googleCategoryId: l1.googleCategoryId,
      featured: Boolean(l1.featured),
      popular: Boolean(l1.popular),
      sortOrder: idx + 1,
      status: 'active',
      createdAt: serverTimestamp(),
    });
    count++;

    (l1.children || []).forEach((l2, l2Idx) => {
      const l2Slug = slugify(l2.name);
      const l2Id = `cat_${l1Slug.replace(/-/g, '_')}_${l2Slug.replace(/-/g, '_')}`;
      batch.set(doc(db, 'categories', l2Id), {
        categoryId: l2Id,
        categoryName: l2.name,
        slug: l2Slug,
        parentCategory: l1Id,
        level: 2,
        ancestorIds: [l1Id],
        fullPath: `${l1Slug}/${l2Slug}`,
        description: `Explore ${l2.name} under ${l1.name}.`,
        seoTitle: `${l2.name} – ${l1.name}`,
        seoDescription: `Compare ${l2.name.toLowerCase()} specifications, pricing, and stock levels.`,
        googleCategoryId: l1.googleCategoryId,
        featured: true,
        popular: true,
        sortOrder: l2Idx + 1,
        status: 'active',
        createdAt: serverTimestamp(),
      });
      count++;

      (l2.children || []).forEach((l3, l3Idx) => {
        const l3Slug = slugify(l3.name);
        const l3Id = `cat_${l2Slug.replace(/-/g, '_')}_${l3Slug.replace(/-/g, '_')}`;
        batch.set(doc(db, 'categories', l3Id), {
          categoryId: l3Id,
          categoryName: l3.name,
          slug: l3Slug,
          parentCategory: l2Id,
          level: 3,
          ancestorIds: [l1Id, l2Id],
          fullPath: `${l1Slug}/${l2Slug}/${l3Slug}`,
          description: `${l3.name} department in ${l2.name}.`,
          seoTitle: `${l3.name} | ${l1.name}`,
          seoDescription: `Shop ${l3.name.toLowerCase()} ready for immediate dispatch.`,
          googleCategoryId: l1.googleCategoryId,
          featured: false,
          popular: true,
          sortOrder: l3Idx + 1,
          status: 'active',
          createdAt: serverTimestamp(),
        });
        count++;

        (l3.children || []).forEach((l4Name, l4Idx) => {
          const l4Slug = slugify(l4Name);
          const l4Id = `cat_${l3Slug.replace(/-/g, '_')}_${l4Slug.replace(/-/g, '_')}`;
          batch.set(doc(db, 'categories', l4Id), {
            categoryId: l4Id,
            categoryName: l4Name,
            slug: l4Slug,
            parentCategory: l3Id,
            level: 4,
            ancestorIds: [l1Id, l2Id, l3Id],
            fullPath: `${l1Slug}/${l2Slug}/${l3Slug}/${l4Slug}`,
            description: `Dedicated product line for ${l4Name}.`,
            seoTitle: `${l4Name}`,
            seoDescription: `Compare top-rated ${l4Name.toLowerCase()} with transparent stock and specs.`,
            googleCategoryId: l1.googleCategoryId,
            featured: false,
            popular: false,
            sortOrder: l4Idx + 1,
            status: 'active',
            createdAt: serverTimestamp(),
          });
          count++;
        });
      });
    });
  });

  await batch.commit();
  return count;
}
