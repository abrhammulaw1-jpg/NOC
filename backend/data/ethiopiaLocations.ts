export interface EthiopianCity {
  city: string;
  cityAm: string;
  region: string;
  lat: number;
  lng: number;
}

export interface EthiopianRegion {
  id: string;
  nameEn: string;
  nameAm: string;
  capital: string;
  cities: EthiopianCity[];
}

export const ETHIOPIA_REGIONS: EthiopianRegion[] = [
  {
    id: 'addis_ababa',
    nameEn: 'Addis Ababa',
    nameAm: 'አዲስ አበባ',
    capital: 'Addis Ababa',
    cities: [
      { city: 'Addis Ababa', cityAm: 'አዲስ አበባ', region: 'Addis Ababa', lat: 9.0054, lng: 38.7636 },
      { city: 'Kaliti Terminal', cityAm: 'ቃሊቲ ተርሚናል', region: 'Addis Ababa', lat: 8.9324, lng: 38.7812 },
      { city: 'Akaki', cityAm: 'አቃቂ', region: 'Addis Ababa', lat: 8.8768, lng: 38.7897 },
      { city: 'Bole Cargo Hub', cityAm: 'ቦሌ ካርጎ', region: 'Addis Ababa', lat: 8.9779, lng: 38.7993 },
    ],
  },
  {
    id: 'dire_dawa',
    nameEn: 'Dire Dawa',
    nameAm: 'ድሬዳዋ',
    capital: 'Dire Dawa',
    cities: [
      { city: 'Dire Dawa', cityAm: 'ድሬዳዋ', region: 'Dire Dawa', lat: 9.6009, lng: 41.8501 },
      { city: 'Melka Jebdu', cityAm: 'መልካ ጀብዱ', region: 'Dire Dawa', lat: 9.6502, lng: 41.7348 },
    ],
  },
  {
    id: 'oromia',
    nameEn: 'Oromia',
    nameAm: 'ኦሮሚያ',
    capital: 'Adama',
    cities: [
      { city: 'Adama', cityAm: 'አዳማ', region: 'Oromia', lat: 8.5400, lng: 39.2700 },
      { city: 'Modjo', cityAm: 'ሞጆ', region: 'Oromia', lat: 8.5867, lng: 39.1211 },
      { city: 'Bishoftu', cityAm: 'ቢሾፍቱ', region: 'Oromia', lat: 8.7523, lng: 38.9785 },
      { city: 'Jimma', cityAm: 'ጅማ', region: 'Oromia', lat: 7.6734, lng: 36.8344 },
      { city: 'Shashamane', cityAm: 'ሻሸመኔ', region: 'Oromia', lat: 7.2000, lng: 38.6000 },
      { city: 'Nekemte', cityAm: 'ነቀምቴ', region: 'Oromia', lat: 9.0893, lng: 36.5554 },
      { city: 'Ambo', cityAm: 'አምቦ', region: 'Oromia', lat: 8.9833, lng: 37.8500 },
      { city: 'Assela', cityAm: 'አሰላ', region: 'Oromia', lat: 7.9500, lng: 39.1333 },
      { city: 'Bale Robe', cityAm: 'ባሌ ሮቤ', region: 'Oromia', lat: 7.1167, lng: 40.0000 },
      { city: 'Chiro', cityAm: 'ጭሮ', region: 'Oromia', lat: 9.0695, lng: 40.8667 },
      { city: 'Metu', cityAm: 'መቱ', region: 'Oromia', lat: 8.3000, lng: 35.5833 },
      { city: 'Moyale', cityAm: 'ሞያሌ', region: 'Oromia', lat: 3.5333, lng: 39.0500 },
      { city: 'Batu (Ziway)', cityAm: 'ባቱ (ዝዋይ)', region: 'Oromia', lat: 7.9333, lng: 38.7167 },
      { city: 'Sebeta', cityAm: 'ሰበታ', region: 'Oromia', lat: 8.9167, lng: 38.6167 },
      { city: 'Woliso', cityAm: 'ወሊሶ', region: 'Oromia', lat: 8.5333, lng: 37.9667 },
      { city: 'Dembi Dolo', cityAm: 'ደምቢ ዶሎ', region: 'Oromia', lat: 8.5333, lng: 34.8000 },
      { city: 'Gimbi', cityAm: 'ጊምቢ', region: 'Oromia', lat: 9.1667, lng: 35.8333 },
      { city: 'Haramaya', cityAm: 'ሐረማያ', region: 'Oromia', lat: 9.4000, lng: 42.0167 },
      { city: 'Yabello', cityAm: 'ያቤሎ', region: 'Oromia', lat: 4.8833, lng: 38.0833 },
    ],
  },
  {
    id: 'amhara',
    nameEn: 'Amhara',
    nameAm: 'አማራ',
    capital: 'Bahir Dar',
    cities: [
      { city: 'Bahir Dar', cityAm: 'ባህር ዳር', region: 'Amhara', lat: 11.5742, lng: 37.3614 },
      { city: 'Gondar', cityAm: 'ጎንደር', region: 'Amhara', lat: 12.6000, lng: 37.4667 },
      { city: 'Dessie', cityAm: 'ደሴ', region: 'Amhara', lat: 11.1333, lng: 39.6333 },
      { city: 'Kombolcha', cityAm: 'ኮምቦልቻ', region: 'Amhara', lat: 11.0815, lng: 39.7434 },
      { city: 'Debre Birhan', cityAm: 'ደብረ ብርሃን', region: 'Amhara', lat: 9.6800, lng: 39.5300 },
      { city: 'Debre Markos', cityAm: 'ደብረ ማርቆስ', region: 'Amhara', lat: 10.3500, lng: 37.7333 },
      { city: 'Woldia', cityAm: 'ወልዲያ', region: 'Amhara', lat: 11.8333, lng: 39.6000 },
      { city: 'Debre Tabor', cityAm: 'ደብረ ታቦር', region: 'Amhara', lat: 11.8500, lng: 38.0167 },
      { city: 'Lalibela', cityAm: 'ላሊበላ', region: 'Amhara', lat: 12.0322, lng: 39.0472 },
      { city: 'Injibara', cityAm: 'እንጅባራ', region: 'Amhara', lat: 10.9500, lng: 36.9333 },
      { city: 'Metema', cityAm: 'መተማ', region: 'Amhara', lat: 12.9500, lng: 36.1500 },
      { city: 'Kemise', cityAm: 'ከሚሴ', region: 'Amhara', lat: 10.7167, lng: 39.8667 },
    ],
  },
  {
    id: 'tigray',
    nameEn: 'Tigray',
    nameAm: 'ትግራይ',
    capital: 'Mekelle',
    cities: [
      { city: 'Mekelle', cityAm: 'መቀሌ', region: 'Tigray', lat: 13.4967, lng: 39.4753 },
      { city: 'Adigrat', cityAm: 'አዲግራት', region: 'Tigray', lat: 14.2770, lng: 39.4620 },
      { city: 'Aksum', cityAm: 'አክሱም', region: 'Tigray', lat: 14.1211, lng: 38.7234 },
      { city: 'Shire', cityAm: 'ሽሬ', region: 'Tigray', lat: 14.1000, lng: 38.2833 },
      { city: 'Adwa', cityAm: 'አድዋ', region: 'Tigray', lat: 14.1667, lng: 38.9000 },
      { city: 'Alamata', cityAm: 'አላማጣ', region: 'Tigray', lat: 12.4167, lng: 39.5500 },
      { city: 'Humera', cityAm: 'ሁመራ', region: 'Tigray', lat: 14.2950, lng: 36.6175 },
      { city: 'Wukro', cityAm: 'ውቅሮ', region: 'Tigray', lat: 13.7833, lng: 39.6000 },
    ],
  },
  {
    id: 'sidama',
    nameEn: 'Sidama',
    nameAm: 'ሲዳማ',
    capital: 'Hawassa',
    cities: [
      { city: 'Hawassa', cityAm: 'ሀዋሳ', region: 'Sidama', lat: 7.0504, lng: 38.4955 },
      { city: 'Yirgalem', cityAm: 'ይርጋለም', region: 'Sidama', lat: 6.7500, lng: 38.4167 },
      { city: 'Aleta Wondo', cityAm: 'አለታ ወንዶ', region: 'Sidama', lat: 6.6000, lng: 38.4167 },
      { city: 'Daye', cityAm: 'ዳዬ', region: 'Sidama', lat: 6.5500, lng: 38.8000 },
    ],
  },
  {
    id: 'central_ethiopia',
    nameEn: 'Central Ethiopia',
    nameAm: 'ማዕከላዊ ኢትዮጵያ',
    capital: 'Hosanna',
    cities: [
      { city: 'Hosanna', cityAm: 'ሆሳዕና', region: 'Central Ethiopia', lat: 7.5500, lng: 37.8500 },
      { city: 'Welkite', cityAm: 'ወልቂጤ', region: 'Central Ethiopia', lat: 8.2833, lng: 37.7833 },
      { city: 'Worabe', cityAm: 'ወራቤ', region: 'Central Ethiopia', lat: 8.0167, lng: 38.1833 },
      { city: 'Butajira', cityAm: 'ቡታጅራ', region: 'Central Ethiopia', lat: 8.1167, lng: 38.3667 },
      { city: 'Durame', cityAm: 'ዱራሜ', region: 'Central Ethiopia', lat: 7.2333, lng: 37.8833 },
      { city: 'Halaba Kulito', cityAm: 'ሀላባ ቁሊቶ', region: 'Central Ethiopia', lat: 7.3167, lng: 38.0833 },
    ],
  },
  {
    id: 'south_ethiopia',
    nameEn: 'South Ethiopia',
    nameAm: 'ደቡብ ኢትዮጵያ',
    capital: 'Wolaita Sodo',
    cities: [
      { city: 'Wolaita Sodo', cityAm: 'ወላይታ ሶዶ', region: 'South Ethiopia', lat: 6.8500, lng: 37.7500 },
      { city: 'Arba Minch', cityAm: 'አርባ ምንጭ', region: 'South Ethiopia', lat: 6.0333, lng: 37.5500 },
      { city: 'Dilla', cityAm: 'ዲላ', region: 'South Ethiopia', lat: 6.4167, lng: 38.3167 },
      { city: 'Jinka', cityAm: 'ጂንካ', region: 'South Ethiopia', lat: 5.7833, lng: 36.5667 },
      { city: 'Sawla', cityAm: 'ሳውላ', region: 'South Ethiopia', lat: 6.3000, lng: 36.8833 },
      { city: 'Karat (Konso)', cityAm: 'ካራት (ኮንሶ)', region: 'South Ethiopia', lat: 5.3333, lng: 37.4333 },
    ],
  },
  {
    id: 'south_west_ethiopia',
    nameEn: "South West Ethiopia Peoples'",
    nameAm: 'ደቡብ ምዕራብ ኢትዮጵያ',
    capital: 'Bonga',
    cities: [
      { city: 'Bonga', cityAm: 'ቦንጋ', region: "South West Ethiopia Peoples'", lat: 7.2667, lng: 36.2333 },
      { city: 'Mizan Teferi', cityAm: 'ሚዛን ተፈሪ', region: "South West Ethiopia Peoples'", lat: 6.9833, lng: 35.5833 },
      { city: 'Tepi', cityAm: 'ቴፒ', region: "South West Ethiopia Peoples'", lat: 7.2000, lng: 35.4500 },
      { city: 'Tercha', cityAm: 'ተርጫ', region: "South West Ethiopia Peoples'", lat: 7.1833, lng: 37.1667 },
    ],
  },
  {
    id: 'somali',
    nameEn: 'Somali',
    nameAm: 'ሶማሌ',
    capital: 'Jijiga',
    cities: [
      { city: 'Jijiga', cityAm: 'ጅግጅጋ', region: 'Somali', lat: 9.3500, lng: 42.8000 },
      { city: 'Gode', cityAm: 'ጎዴ', region: 'Somali', lat: 5.9500, lng: 43.5500 },
      { city: 'Kebri Dehar', cityAm: 'ቀብሪ ደሃር', region: 'Somali', lat: 6.7333, lng: 44.2667 },
      { city: 'Degehabur', cityAm: 'ደገሃቡር', region: 'Somali', lat: 8.2167, lng: 43.5667 },
      { city: 'Tog Wajale', cityAm: 'ቶግ ውጫሌ', region: 'Somali', lat: 9.6000, lng: 43.3333 },
      { city: 'Shinile', cityAm: 'ሽኒሌ', region: 'Somali', lat: 9.6833, lng: 41.8500 },
    ],
  },
  {
    id: 'afar',
    nameEn: 'Afar',
    nameAm: 'አፋር',
    capital: 'Semera',
    cities: [
      { city: 'Semera', cityAm: 'ሰመራ', region: 'Afar', lat: 11.7956, lng: 41.0086 },
      { city: 'Awash', cityAm: 'አዋሽ', region: 'Afar', lat: 8.9833, lng: 40.1667 },
      { city: 'Logiya', cityAm: 'ሎጊያ', region: 'Afar', lat: 11.7167, lng: 40.9833 },
      { city: 'Mille', cityAm: 'ሚሌ', region: 'Afar', lat: 11.4167, lng: 40.7667 },
      { city: 'Asaita', cityAm: 'አሳይታ', region: 'Afar', lat: 11.5667, lng: 41.4333 },
      { city: 'Abala', cityAm: 'አባላ', region: 'Afar', lat: 13.3500, lng: 39.7500 },
    ],
  },
  {
    id: 'benishangul_gumuz',
    nameEn: 'Benishangul-Gumuz',
    nameAm: 'ቤንሻንጉል ጉሙዝ',
    capital: 'Assosa',
    cities: [
      { city: 'Assosa', cityAm: 'አሶሳ', region: 'Benishangul-Gumuz', lat: 10.0667, lng: 34.5333 },
      { city: 'Gilgel Beles', cityAm: 'ግልገል በለስ', region: 'Benishangul-Gumuz', lat: 11.1667, lng: 36.2500 },
      { city: 'Chagni', cityAm: 'ቻግኒ', region: 'Benishangul-Gumuz', lat: 10.9500, lng: 36.5000 },
      { city: 'Kamashi', cityAm: 'ካማሺ', region: 'Benishangul-Gumuz', lat: 9.5167, lng: 35.8833 },
    ],
  },
  {
    id: 'gambela',
    nameEn: 'Gambela',
    nameAm: 'ጋምቤላ',
    capital: 'Gambela',
    cities: [
      { city: 'Gambela', cityAm: 'ጋምቤላ', region: 'Gambela', lat: 8.2500, lng: 34.5833 },
      { city: 'Itang', cityAm: 'ኢታንግ', region: 'Gambela', lat: 8.2000, lng: 34.2833 },
      { city: 'Pugnido', cityAm: 'ፑኚዶ', region: 'Gambela', lat: 7.6500, lng: 34.2667 },
      { city: 'Abobo', cityAm: 'አቦቦ', region: 'Gambela', lat: 7.8500, lng: 34.5500 },
    ],
  },
  {
    id: 'harari',
    nameEn: 'Harari',
    nameAm: 'ሐረሪ',
    capital: 'Harar',
    cities: [
      { city: 'Harar', cityAm: 'ሐረር', region: 'Harari', lat: 9.3139, lng: 42.1182 },
    ],
  },
];

export const ALL_ETHIOPIAN_CITIES: EthiopianCity[] = ETHIOPIA_REGIONS.flatMap((r) => r.cities);

const CITY_LOOKUP = new Map<string, EthiopianCity>(
  ALL_ETHIOPIAN_CITIES.map((c) => [c.city.toLowerCase(), c])
);

export function findCityMeta(cityName: string, fallbackRegion?: string): EthiopianCity {
  const match = CITY_LOOKUP.get(cityName.trim().toLowerCase());
  if (match) return match;
  return {
    city: cityName.trim(),
    cityAm: cityName.trim(),
    region: fallbackRegion?.trim() || 'Ethiopia',
    lat: 9.0054,
    lng: 38.7636,
  };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25);
}
