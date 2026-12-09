import type { Locale } from '../i18n/i18n';

/**
 * Tourism specials in and around the Godavari Pushkaralu area. Each spot links to Google Maps
 * directions by name; the app reads no location. Photos are bundled from Wikimedia Commons under the
 * licence shown (credits in web/public/tourism/CREDITS.txt). NEEDS REVIEW (OQ-076): descriptions are
 * deliberately general; confirm facts, licences and the list itself with the owner before launch.
 */
export interface TourismPhoto {
  readonly src: string;
  readonly artist: string;
  readonly license: string;
  readonly page: string;
}

export interface TourismSpot {
  readonly id: string;
  /** Place name as used for the Google Maps search. */
  readonly name: string;
  readonly description: Readonly<Record<Locale, string>>;
  readonly photo: TourismPhoto;
}

const COMMONS = 'https://commons.wikimedia.org/wiki/File:';
const MAPS_DIRECTIONS = 'https://www.google.com/maps/dir/?api=1&destination=';

export const TOURISM_SPOTS: readonly TourismSpot[] = [
  {
    id: 'dowleswaram',
    name: 'Dowleswaram Barrage',
    description: {
      en: 'A historic barrage across the Godavari near Rajahmundry, named after the engineer Sir Arthur Cotton.',
      te: 'రాజమండ్రి సమీపంలో గోదావరిపై ఉన్న చారిత్రక బ్యారేజ్; ఇంజినీర్ సర్ ఆర్థర్ కాటన్ పేరుతో పిలుస్తారు.',
      hi: 'राजमहेंद्रवरम के पास गोदावरी पर ऐतिहासिक बैराज, जो इंजीनियर सर आर्थर कॉटन के नाम पर है।',
    },
    photo: {
      src: '/tourism/dowleswaram.jpg',
      artist: 'Adityamadhav83',
      license: 'CC BY-SA 3.0',
      page: `${COMMONS}Dowleswaram_Barrage_near_Rajahmundry_on_River_Godavari.jpg`,
    },
  },
  {
    id: 'havelock',
    name: 'Havelock Bridge Rajahmundry',
    description: {
      en: 'The old railway bridge across the Godavari at Rajahmundry, a landmark of the city.',
      te: 'రాజమండ్రి వద్ద గోదావరిపై ఉన్న పాత రైల్వే వంతెన; నగరానికి ఒక గుర్తు.',
      hi: 'राजमहेंद्रवरम में गोदावरी पर पुराना रेल पुल, शहर की पहचान।',
    },
    photo: {
      src: '/tourism/havelock.jpg',
      artist: 'Adityamadhav83',
      license: 'CC BY 4.0',
      page: `${COMMONS}Rajahmundry_end_point_of_Havelock_old_Railway_Bridge.jpg`,
    },
  },
  {
    id: 'papikondalu',
    name: 'Papikondalu',
    description: {
      en: 'Hills along a gorge of the Godavari, known for boat trips on the river.',
      te: 'గోదావరి లోయ వెంబడి ఉన్న కొండలు; నదిలో పడవ ప్రయాణాలకు ప్రసిద్ధి.',
      hi: 'गोदावरी की घाटी के साथ पहाड़ियाँ, नाव यात्रा के लिए प्रसिद्ध।',
    },
    photo: {
      src: '/tourism/papikondalu.jpg',
      artist: 'Shravyakalaveni',
      license: 'CC BY-SA 4.0',
      page: `${COMMONS}PAPIKONDALU_GODAVARI.jpg`,
    },
  },
  {
    id: 'pattiseema',
    name: 'Pattiseema Veerabhadra Swamy Temple',
    description: {
      en: 'A temple on the bank of the Godavari, close to the Papikondalu boat route.',
      te: 'గోదావరి ఒడ్డున ఉన్న ఆలయం; పాపికొండల పడవ మార్గానికి దగ్గరలో.',
      hi: 'गोदावरी के तट पर मंदिर, पापिकोंडालु नाव मार्ग के पास।',
    },
    photo: {
      src: '/tourism/pattiseema.jpg',
      artist: 'Drashokk',
      license: 'CC BY-SA 4.0',
      page: `${COMMONS}Pattiseema_temple.jpg`,
    },
  },
  {
    id: 'antarvedi',
    name: 'Antarvedi Temple',
    description: {
      en: 'A temple town near where a branch of the Godavari meets the sea, known for its Lakshmi Narasimha temple.',
      te: 'గోదావరి ఒక శాఖ సముద్రంలో కలిసే చోటుకు దగ్గరలోని ఆలయ గ్రామం; లక్ష్మీ నరసింహ ఆలయానికి ప్రసిద్ధి.',
      hi: 'गोदावरी की एक धारा के समुद्र से मिलने के स्थान के पास मंदिर नगर; लक्ष्मी नरसिंह मंदिर के लिए प्रसिद्ध।',
    },
    photo: {
      src: '/tourism/antarvedi.jpg',
      artist: 'B.K.Viswanadh',
      license: 'CC BY 4.0',
      page: `${COMMONS}Antarvedi_temple_gopuram.jpg`,
    },
  },
  {
    id: 'draksharamam',
    name: 'Draksharamam Bhimeswara Temple',
    description: {
      en: 'The Bhimeswara temple, one of the five Pancharama Kshetras of Shiva.',
      te: 'శివుని పంచారామ క్షేత్రాలలో ఒకటైన భీమేశ్వర ఆలయం.',
      hi: 'भीमेश्वर मंदिर, शिव के पंचाराम क्षेत्रों में से एक।',
    },
    photo: {
      src: '/tourism/draksharamam.jpg',
      artist: 'Anudeep43',
      license: 'CC BY-SA 4.0',
      page: `${COMMONS}Draksharamam_temple.jpg`,
    },
  },
  {
    id: 'maredumilli',
    name: 'Maredumilli',
    description: {
      en: 'Forest area in the Eastern Ghats, known for nature walks and waterfalls.',
      te: 'తూర్పు కనుమల్లోని అటవీ ప్రాంతం; ప్రకృతి నడకలు, జలపాతాలకు ప్రసిద్ధి.',
      hi: 'पूर्वी घाट का वन क्षेत्र, प्रकृति भ्रमण और झरनों के लिए प्रसिद्ध।',
    },
    photo: {
      src: '/tourism/maredumilli.jpg',
      artist: 'Venkat2336',
      license: 'CC BY-SA 3.0',
      page: `${COMMONS}Marebilli_forest.jpg`,
    },
  },
];

/** Google Maps directions to the place, opened in a new tab. The app sends no location. */
export function directionsUrl(spot: TourismSpot): string {
  return MAPS_DIRECTIONS + encodeURIComponent(spot.name + ', Andhra Pradesh');
}
