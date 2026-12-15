// Curated popular places for offline-first search.
// Coordinates are approximate (±200-500 m) — good enough for nearest-station
// routing, not for door-precise navigation. Aliases (`k`) catch common
// alternate spellings/abbreviations users type.

export type PopularPlaceType =
  | 'monument' | 'temple' | 'mosque' | 'museum'
  | 'mall' | 'market' | 'food' | 'cafe' | 'restaurant' | 'cinema'
  | 'park' | 'lake'
  | 'science' | 'transport' | 'education' | 'research'
  | 'hospital' | 'stadium' | 'area' | 'bridge' | 'club';

export const POPULAR_PLACE_LABELS: Record<PopularPlaceType, string> = {
  monument: 'Heritage Monument',
  temple: 'Temple',
  mosque: 'Mosque',
  museum: 'Museum',
  mall: 'Mall',
  market: 'Market',
  food: 'Food Street',
  cafe: 'Cafe & Coffee',
  restaurant: 'Restaurant',
  cinema: 'Cinema & Entertainment',
  park: 'Park',
  lake: 'Lake',
  science: 'Science & Exhibition',
  transport: 'Transport Hub',
  education: 'Campus',
  research: 'Research Institute',
  hospital: 'Hospital',
  stadium: 'Stadium',
  area: 'Neighbourhood',
  bridge: 'Bridge',
  club: 'Club',
};

export type PopularPlaceLang = 'en' | 'gu' | 'hi';

const LABELS_GU: Record<PopularPlaceType, string> = {
  monument: 'વારસાગત સ્મારક',
  temple: 'મંદિર',
  mosque: 'મસ્જિદ',
  museum: 'સંગ્રહાલય',
  mall: 'મોલ',
  market: 'બજાર',
  food: 'ફૂડ સ્ટ્રીટ',
  cafe: 'કાફે અને કોફી',
  restaurant: 'રેસ્ટોરન્ટ',
  cinema: 'સિનેમા અને મનોરંજન',
  park: 'બગીચો',
  lake: 'તળાવ',
  science: 'વિજ્ઞાન પ્રદર્શન',
  transport: 'પરિવહન કેન્દ્ર',
  education: 'કૅમ્પસ',
  research: 'સંશોધન સંસ્થા',
  hospital: 'હોસ્પિટલ',
  stadium: 'સ્ટેડિયમ',
  area: 'વિસ્તાર',
  bridge: 'પુલ',
  club: 'ક્લબ',
};

const LABELS_HI: Record<PopularPlaceType, string> = {
  monument: 'विरासत स्मारक',
  temple: 'मंदिर',
  mosque: 'मस्जिद',
  museum: 'संग्रहालय',
  mall: 'मॉल',
  market: 'बाज़ार',
  food: 'फूड स्ट्रीट',
  cafe: 'कैफे और कॉफी',
  restaurant: 'रेस्टोरेंट',
  cinema: 'सिनेमा और मनोरंजन',
  park: 'पार्क',
  lake: 'झील',
  science: 'विज्ञान प्रदर्शनी',
  transport: 'परिवहन केंद्र',
  education: 'कैंपस',
  research: 'अनुसंधान संस्थान',
  hospital: 'अस्पताल',
  stadium: 'स्टेडियम',
  area: 'इलाका',
  bridge: 'पुल',
  club: 'क्लब',
};

export const getPlaceLabel = (type: PopularPlaceType, lang: PopularPlaceLang = 'en'): string =>
  lang === 'gu' ? LABELS_GU[type] : lang === 'hi' ? LABELS_HI[type] : POPULAR_PLACE_LABELS[type];

export interface PopularPlace {
  /** Display name */
  n: string;
  /** Category */
  t: PopularPlaceType;
  /** [lat, lng] */
  c: [number, number];
  /** Extra lowercase search keywords (space separated), optional */
  k?: string;
  /** Designated nearest metro station ID */
  s?: string;
}

export const popularPlaces: PopularPlace[] = [
  // ── Heritage & Monuments ────────────────────────────────────────────────
  { n: 'Sabarmati Ashram', t: 'monument', c: [23.0607, 72.5809], k: 'gandhi ashram gandhi smarak sabarmati hriday kunj' },
  { n: 'Sabarmati Riverfront', t: 'monument', c: [23.0192, 72.5737], k: 'river front nadi walkway promenade flower park paldi' },
  { n: 'Atal Pedestrian Bridge', t: 'bridge', c: [23.0165, 72.5754], k: 'atal bridge foot over bridge sabarmati riverfront flower park ellisbridge paldi', s: 'paldi' },
  { n: 'Riverfront Flower Park & Event Centre', t: 'park', c: [23.0192, 72.5737], k: 'flower park flower show sabarmati riverfront paldi event ground', s: 'paldi' },
  { n: 'Manek Chowk', t: 'market', c: [23.0232, 72.5890], k: 'manek chowk night food market old city khau gali street food', s: 'gheekanta' },
  { n: 'Rani no Hajiro', t: 'monument', c: [23.0232, 72.5845], k: 'rani no hajiro mughalai old city' },
  { n: 'Jama Masjid', t: 'mosque', c: [23.0233, 72.5837], k: 'jama masjid jumma mosque old city' },
  { n: 'Teen Darwaja', t: 'monument', c: [23.0240, 72.5850], k: 'teen darwaza gate bhadra' },
  { n: 'Bhadra Fort', t: 'monument', c: [23.0250, 72.5848], k: 'bhadra fort bhadra kali maidan lal darwaja' },
  { n: 'Sidi Saiyyed Mosque', t: 'mosque', c: [23.0252, 72.5810], k: 'sidi saiyyed jali sidi sayed mosque stone lattice' },
  { n: 'Hutheesing Jain Temple', t: 'temple', c: [23.0390, 72.5940], k: 'hathi singh jain derasar shahibaug' },
  { n: 'Dada Hari ni Vav', t: 'monument', c: [23.0407, 72.6055], k: 'dada hari stepwell vav asarva asarwa dada harir vav' },
  { n: 'Sidi Bashir Mosque (Shaking Minarets)', t: 'monument', c: [23.0238, 72.5997], k: 'shaking minarets jhulta minara sarangpur railway kalupur' },
  { n: 'Sarkhej Roza', t: 'monument', c: [22.9934, 72.5054], k: 'sarkhej roza makbara tomb sufi monument' },
  { n: 'Adalaj Stepwell (Adalaj ni Vav)', t: 'monument', c: [23.1653, 72.5808], k: 'adalaj ni vav adalaj step well rudabai heritage gandhinagar' },
  { n: 'Amdavad ni Gufa (Hussain-Doshi Gufa)', t: 'museum', c: [23.0361, 72.5494], k: 'amdavad ni gufa hussain doshi gufa cept navrangpura art gallery' },
  { n: 'Auto World Vintage Car Museum', t: 'museum', c: [23.0573, 72.6872], k: 'auto world vintage car museum dastan farm kathwada ring road' },
  { n: 'Calico Museum of Textiles', t: 'museum', c: [23.0543, 72.5924], k: 'calico textile museum shahibaug sarabhai' },
  { n: 'Sardar Vallabhbhai Patel National Memorial', t: 'museum', c: [23.0613, 72.5912], k: 'moti shahi mahal patel memorial shahibaug' },
  { n: 'Lalbhai Dalpatbhai Museum', t: 'museum', c: [23.0332, 72.5499], k: 'ld museum navrangpura art sculpture' },
  { n: 'Dandi Kutir Museum', t: 'museum', c: [23.2328, 72.6312], k: 'dandi kutir salt mound gandhi museum gandhinagar mahatma mandir exhibition', s: 'mahatma_mandir' },

  // ── Gandhinagar Government & Convention Hubs ──────────────────────────────
  { n: 'The Helipad Exhibition Centre', t: 'science', c: [23.2378, 72.6395], k: 'helipad exhibition ground centre vibrant gujarat defexpo sector 17 gandhinagar trade fair convention ground', s: 'mahatma_mandir' },
  { n: 'Mahatma Mandir Convention Centre', t: 'science', c: [23.2339, 72.6339], k: 'mahatma mandir convention gandhinagar exhibition vibrant gujarat sector 13 14', s: 'mahatma_mandir' },
  { n: 'Swarnim Sankul (CM Office & Cabinet)', t: 'science', c: [23.2240, 72.6570], k: 'swarnim sankul cmo cm office ministers cabinet new sachivalaya secretariat vidhansabha', s: 'sachivalaya' },
  { n: 'Gujarat Vidhan Sabha (Legislative Assembly)', t: 'monument', c: [23.2250, 72.6560], k: 'vidhan sabha legislative assembly vithalbhai patel bhavan sachivalaya gandhinagar', s: 'sachivalaya' },
  { n: 'Gujarat Secretariat (Sachivalaya)', t: 'science', c: [23.2245, 72.6550], k: 'sachivalaya secretariat gandhinagar government vidhansabha ministry', s: 'sachivalaya' },
  { n: 'Udyog Bhavan Gandhinagar', t: 'science', c: [23.2224, 72.6466], k: 'udyog bhavan sector 11 gandhinagar industries commissioner commerce office', s: 'sector_10a' },
  { n: 'Karmayogi Bhavan', t: 'science', c: [23.2137, 72.6534], k: 'karmayogi bhavan sector 10a gandhinagar government office secretariat', s: 'sachivalaya' },
  { n: 'Swarnim Park Gandhinagar', t: 'park', c: [23.2246, 72.6457], k: 'swarnim park gandhinagar central vista garden sector 11 12', s: 'sachivalaya' },
  { n: 'Indroda Nature Park', t: 'park', c: [23.1928, 72.6505], k: 'indroda park dinosaur fossil zoo garden gandhinagar geer foundation', s: 'dholakuva_circle' },

  // ── Temples ─────────────────────────────────────────────────────────────
  { n: 'Akshardham Temple Gandhinagar', t: 'temple', c: [23.2237, 72.6642], k: 'akshardham swaminarayan mandir gandhinagar sector 20', s: 'akshardham' },
  { n: 'Akshardham Water Show (Sat-Chit-Anand)', t: 'science', c: [23.2237, 72.6642], k: 'akshardham water show laser show sat chit anand swaminarayan sector 20 gandhinagar', s: 'akshardham' },
  { n: 'Swaminarayan Dham (Koba Circle)', t: 'temple', c: [23.1460, 72.6270], k: 'swaminarayan dham koba circle mandir ashram highway' },
  { n: 'Swaminarayan Temple Kalupur', t: 'temple', c: [23.0300, 72.5910], k: 'swaminarayan mandir kalupur heritage temple' },
  { n: 'ISKCON Temple Ahmedabad', t: 'temple', c: [23.0272, 72.5085], k: 'iskcon radha govinda mandir sg highway satellite' },
  { n: 'Jagannath Temple Jamalpur', t: 'temple', c: [22.9925, 72.5855], k: 'jagannath mandir rathyatra jamalpur' },
  { n: 'Camp Hanuman Temple', t: 'temple', c: [23.0655, 72.5810], k: 'camp hanuman shahibaug cantonment military' },
  { n: 'Vaishnodevi Temple', t: 'temple', c: [23.1377, 72.5438], k: 'vaishnodevi temple mandir sg highway circle khodiyar' },
  { n: 'Dadabhagwan Trimandir (Adalaj)', t: 'temple', c: [23.1785, 72.5721], k: 'trimandir dada bhagwan adalaj gandhinagar highway temple' },

  // ── Malls, Cinemas & Markets ────────────────────────────────────────────
  { n: 'Ahmedabad One Mall (Alpha One)', t: 'mall', c: [23.0398, 72.5312], k: 'alpha one mall nexus vastrapur shopping cinema cinepolis' },
  { n: 'Palladium Mall & Phoenix Marketcity', t: 'mall', c: [23.0581, 72.5209], k: 'palladium sg highway thaltej ahmedabad mall phoenix market city luxury pvr' },
  { n: 'Acropolis Mall', t: 'mall', c: [23.0491, 72.5161], k: 'acropolis mall thaltej sg highway pvr cinema' },
  { n: 'Agora Mall', t: 'mall', c: [23.1185, 72.6246], k: 'agora mall bhat motera gandhinagar highway' },
  { n: 'Iscon Mega Mall', t: 'mall', c: [23.0305, 72.5071], k: 'iscon mega mall sg highway satellite' },
  { n: 'Himalaya Mall', t: 'mall', c: [23.0468, 72.5310], k: 'himalaya mall drive in road multiplex gurukul' },
  { n: 'Sunset Drive-In Cinema', t: 'cinema', c: [23.0485, 72.5283], k: 'drive in cinema sunset multiplex movie doordarshan thaltej' },
  { n: 'Titanium City Centre', t: 'mall', c: [23.0130, 72.5130], k: 'titanium city centre mall satellite shivranjani' },
  { n: 'Municipal Market', t: 'market', c: [23.0325, 72.5525], k: 'municipal market navrangpura cg road street shopping' },
  { n: 'Law Garden Night Market', t: 'market', c: [23.0256, 72.5589], k: 'law garden night market khau gali chaniya choli street food' },
  { n: 'Ravivari (Gujari Bazaar)', t: 'market', c: [23.0195, 72.5740], k: 'ravivari gujari sunday flea market riverfront ellisbridge' },
  { n: 'C.G. Road', t: 'market', c: [23.0280, 72.5560], k: 'cg road char rasta shopping navrangpura fashion cafes restaurants' },
  { n: 'Lal Darwaja Market', t: 'market', c: [23.0264, 72.5819], k: 'lal darwaja market shopping old city clothes bhadra' },
  { n: 'Relief Road', t: 'market', c: [23.0266, 72.5829], k: 'relief road shopping electronics wholesale cinema' },
  { n: 'Sector 21 Market Gandhinagar', t: 'market', c: [23.2312, 72.6668], k: 'sector 21 shopping centre market shopping street gandhinagar', s: 'sector_16' },
  { n: 'Devarc Mall (Dev Arc)', t: 'mall', c: [23.0160, 72.5070], k: 'devarc dev arc mall sg highway iskcon' },

  // ── Cafes, Restaurants & Food Streets ───────────────────────────────────
  { n: 'Sindhu Bhavan Road (SBR)', t: 'food', c: [23.0405, 72.5039], k: 'sbr sindhu bhavan restaurants cafes food bodakdev night life dining' },
  { n: 'Urban Chowk (Rajpath Road)', t: 'food', c: [23.0308, 72.5028], k: 'urban chowk food park street food live music rajpath bodakdev sg highway' },
  { n: 'Patang Hotel (Revolving Restaurant)', t: 'restaurant', c: [23.0264, 72.5722], k: 'patang revolving restaurant nehru bridge riverfront ashram road dining' },
  { n: 'Agashiye Restaurant (The House of MG)', t: 'restaurant', c: [23.0270, 72.5816], k: 'agashiye rooftop gujarati thali house of mg lal darwaja heritage dining', s: 'gheekanta' },
  { n: 'Green House Restaurant (House of MG)', t: 'cafe', c: [23.0270, 72.5816], k: 'green house cafe courtyard house of mg lal darwaja snacks coffee' },
  { n: 'New Lucky Restaurant (Lal Darwaja)', t: 'cafe', c: [23.0276, 72.5811], k: 'lucky tea shop new lucky restaurant bun maska chai mf husain lal darwaja', s: 'gheekanta' },
  { n: 'Swati Snacks (Law Garden)', t: 'restaurant', c: [23.0244, 72.5590], k: 'swati snacks panki dal dhokli law garden ellisbridge traditional gujarati food' },
  { n: 'Gordhan Thal (SG Highway)', t: 'restaurant', c: [23.0360, 72.5111], k: 'gordhan thal gujarati thali bodakdev sg highway dining' },
  { n: 'Vishalla Restaurant', t: 'restaurant', c: [22.9936, 72.5357], k: 'vishala vishalla village dining gujarati thali vasna vechaar museum' },
  { n: 'Rajwadu Restaurant', t: 'restaurant', c: [23.0042, 72.5398], k: 'rajwadu rajvadu traditional village restaurant jivraj park dining' },
  { n: 'Gopi Dining Hall', t: 'restaurant', c: [23.0235, 72.5721], k: 'gopi dining hall town hall ashram road gujarati thali lunch dinner' },
  { n: 'Oshwal Restaurant', t: 'restaurant', c: [23.0381, 72.5714], k: 'oshwal restaurant fafda jalebi snack ashram road income tax old high court' },
  { n: 'Das Khaman (Navrangpura)', t: 'restaurant', c: [23.0452, 72.5604], k: 'das khaman surti khaman snacks navrangpura stadium five road' },
  { n: 'Chandra Vilas', t: 'restaurant', c: [23.0278, 72.5898], k: 'chandra vilas heritage gujarati fafda jalebi gandhi road kalupur old city' },
  { n: 'Mangaldas ni Haveli', t: 'restaurant', c: [23.0227, 72.5921], k: 'mangaldas ni haveli heritage dining khadia old city' },
  { n: 'Zen Cafe (Amdavad ni Gufa)', t: 'cafe', c: [23.0362, 72.5494], k: 'zen cafe coffee art gallery gufa cept navrangpura gujarat university' },
  { n: 'The Project Cafe', t: 'cafe', c: [23.0245, 72.5552], k: 'project cafe art boutique dining ambawadi ellisbridge coffee' },
  { n: 'Seva Cafe', t: 'cafe', c: [23.0347, 72.5604], k: 'seva cafe pay it forward voluntary dining cg road navrangpura' },
  { n: 'Unlocked Cafe', t: 'cafe', c: [23.0330, 72.5577], k: 'unlocked cafe board games coffee navrangpura cg road' },
  { n: 'Upper Crust Cafe (Vijay Char Rasta)', t: 'cafe', c: [23.0412, 72.5486], k: 'upper crust bakery restaurant cafe vijay char rasta navrangpura' },
  { n: 'Camilo Coffee (Sindhu Bhavan)', t: 'cafe', c: [23.0455, 72.4917], k: 'camilo coffee specialty cafe sbr sindhu bhavan bodakdev' },
  { n: 'Kaffa Coffee Roasters (SBR)', t: 'cafe', c: [23.0403, 72.5079], k: 'kaffa coffee roasters cafe sindhu bhavan bodakdev' },
  { n: 'The House of Makeba (SBR)', t: 'cafe', c: [23.0395, 72.5050], k: 'makeba rooftop cafe lounge restaurant sindhu bhavan road' },
  { n: 'Starbucks (Bodakdev / Prahlad Nagar)', t: 'cafe', c: [23.0320, 72.5108], k: 'starbucks coffee cafe sg highway bodakdev prahlad nagar' },
  { n: 'Starbucks (Infocity Gandhinagar)', t: 'cafe', c: [23.1850, 72.6304], k: 'starbucks coffee cafe infocity gandhinagar' },
  { n: 'Mocha Cafe & Bar (Bodakdev)', t: 'cafe', c: [23.0318, 72.5113], k: 'mocha cafe coffee dining bodakdev sg highway' },
  { n: 'Turquoise Villa (Vastrapur)', t: 'cafe', c: [23.0283, 72.5433], k: 'turquoise villa bistro cafe vastrapur iim road' },
  { n: '@Mango Restaurant', t: 'restaurant', c: [23.0400, 72.5021], k: 'at mango garden restaurant sindhu bhavan road bodakdev' },
  { n: 'Under the Neem Trees', t: 'restaurant', c: [23.0323, 72.5050], k: 'under the neem trees garden cafe restaurant bodakdev sg highway' },
  { n: 'Barbeque Nation (Drive-In Road)', t: 'restaurant', c: [23.0480, 72.5269], k: 'barbeque nation bbq buffet drive in road memnagar doordarshan' },

  // ── Parks & Lakes ───────────────────────────────────────────────────────
  { n: 'Kankaria Lakefront', t: 'lake', c: [23.0060, 72.6035], k: 'kankariya kankaria talav front amusement balloon safari' },
  { n: 'Kamla Nehru Zoo', t: 'park', c: [23.0055, 72.6060], k: 'zoo ahmedabad kankaria zoo animals' },
  { n: 'Nagina Wadi (Kankaria)', t: 'park', c: [23.0055, 72.6030], k: 'naginawadi kankaria island musical fountain' },
  { n: 'Law Garden', t: 'park', c: [23.0256, 72.5589], k: 'law garden ellisbridge green park' },
  { n: 'Parimal Garden', t: 'park', c: [23.0213, 72.5566], k: 'parimal gardan ellisbridge pond walking track' },
  { n: 'Vastrapur Lake', t: 'lake', c: [23.0384, 72.5290], k: 'vastrapur lake talav open theater amphi' },
  { n: 'Prahlad Nagar Garden', t: 'park', c: [23.0105, 72.5080], k: 'prahladnagar garden jog park' },
  { n: 'Indroda Nature Park (Dinosaur Park)', t: 'park', c: [23.1928, 72.6505], k: 'indroda dinosaur fossil park zoo gandhinagar geer foundation' },
  { n: 'Sarita Udyan', t: 'park', c: [23.2160, 72.6540], k: 'sarita udyan gandhinagar riverfront garden' },
  { n: 'Punit Van', t: 'park', c: [23.2184, 72.6677], k: 'punit van botanical garden gandhinagar' },
  { n: 'Narmada Canal Walkway', t: 'park', c: [23.1251, 72.6220], k: 'narmada canal viewpoint picnic spot gandhinagar walkway bridge' },
  { n: 'Randesan Urban Forest', t: 'park', c: [23.1680, 72.6450], k: 'randesan urban forest bird sanctuary riverfront gandhinagar' },
  { n: 'Sundarvan Nature Discovery Centre', t: 'park', c: [23.0210, 72.5200], k: 'sundarvan zoo snake park jodhpur satellite nature' },

  // ── Science, Technology & IT Parks ──────────────────────────────────────
  { n: 'Gujarat Science City', t: 'science', c: [23.0777, 72.4944], k: 'science city hebatpur planetarium aquatic gallery robotics imax' },
  { n: 'Vikram Sarabhai Community Science Centre (VASCSC)', t: 'science', c: [23.0395, 72.5510], k: 'vascsc vikram sarabhai science centre gujarat university navrangpura' },
  { n: 'GIFT City (Fintech Hub)', t: 'science', c: [23.1595, 72.6845], k: 'gift city gujarat international finance tec ifsc exchange' },
  { n: 'GIFT Diamond Tower & WTC', t: 'science', c: [23.1595, 72.6845], k: 'gift city diamond tower wtc world trade center ifsc stock exchange fin tech', s: 'gift_city' },
  { n: 'Infocity IT Park', t: 'science', c: [23.1923, 72.6397], k: 'info city gandhinagar it park software hub tech' },
  { n: 'TCS Garima Park', t: 'science', c: [23.1905, 72.6255], k: 'tcs garima park tata consultancy services infocity it software sector 9 gandhinagar', s: 'infocity' },
  { n: 'GMDC Ground', t: 'science', c: [23.0380, 72.5260], k: 'gmdc exhibition ground vastrapur gujarat trade expo' },

  // ── Transport Hubs ──────────────────────────────────────────────────────
  { n: 'Sardar Vallabhbhai Patel International Airport (SVPIA)', t: 'transport', c: [23.0780, 72.6256], k: 'ahmedabad airport svpi hansol domestic international terminal 1 terminal 2 flight', s: 'koteshwar_road' },
  { n: 'Ahmedabad Junction Railway Station (Kalupur)', t: 'transport', c: [23.0259, 72.6009], k: 'kalupur railway station adI junction train station platform' },
  { n: 'Sabarmati Bullet Train Terminal (HSR)', t: 'transport', c: [23.0780, 72.5850], k: 'bullet train high speed rail terminal sabarmati multimodal transport hub mahsr', s: 'sabarmati_railway_station' },
  { n: 'Sabarmati Railway Station', t: 'transport', c: [23.0714, 72.5872], k: 'sabarmati station train junction sbt sbib', s: 'sabarmati_railway_station' },
  { n: 'Gandhinagar Capital Railway Station (The Leela)', t: 'transport', c: [23.2345, 72.6430], k: 'gnc gandhinagar capital station train the leela hotel station five star' },
  { n: 'Geeta Mandir Bus Stand (GSRTC Central)', t: 'transport', c: [23.0155, 72.5919], k: 'central bus station gsrtc geeta mandir gita mandir st depot bus terminal' },
  { n: 'Ranip Bus Terminal (GSRTC Sub-Terminal)', t: 'transport', c: [23.0680, 72.5750], k: 'ranip bus stand gsrtc terminal rto circle' },
  { n: 'Maninagar Railway Station', t: 'transport', c: [22.9978, 72.6113], k: 'maninagar station train' },
  { n: 'Asarva Railway Station', t: 'transport', c: [23.0435, 72.6005], k: 'asarwa station train' },

  // ── Education & Research ────────────────────────────────────────────────
  { n: 'IIT Gandhinagar (IITGN)', t: 'education', c: [23.2114, 72.6841], k: 'iit gandhinagar iitgn indian institute technology palaj chiloda campus engineering palaj', s: 'gnlu' },
  { n: 'IIM Ahmedabad (IIMA)', t: 'education', c: [23.0326, 72.5355], k: 'indian institute management iima vastrapur business school b-school' },
  { n: 'DA-IICT (Dhirubhai Ambani Institute)', t: 'education', c: [23.1885, 72.6285], k: 'daiict da iict dhirubhai ambani institute infocity sector 9 tech engineering', s: 'infocity' },
  { n: 'NIFT Gandhinagar', t: 'education', c: [23.1914, 72.6292], k: 'nift national institute fashion technology infocity sector 10b gandhinagar', s: 'infocity' },
  { n: 'Gujarat National Law University (GNLU)', t: 'education', c: [23.1535, 72.6580], k: 'gnlu national law university attalika avenue koba knowledge corridor', s: 'gnlu' },
  { n: 'National Forensic Sciences University (NFSU)', t: 'education', c: [23.2096, 72.6624], k: 'nfsu gfsu forensic science university sector 9 gandhinagar', s: 'sector_10a' },
  { n: 'Pandit Deendayal Energy University (PDEU / PDPU)', t: 'education', c: [23.1564, 72.6651], k: 'pdpu pdeu gandhinagar raysan petroleum university energy' },
  { n: 'National Institute of Design (NID)', t: 'education', c: [23.0100, 72.5703], k: 'nid paldi design school campus', s: 'paldi' },
  { n: 'LD College of Engineering (LDCE)', t: 'education', c: [23.0335, 72.5460], k: 'ldce ld engineering college navrangpura gujarat university' },
  { n: 'CEPT University', t: 'education', c: [23.0348, 72.5505], k: 'cept architecture navrangpura university planning design' },
  { n: 'Gujarat University', t: 'education', c: [23.0355, 72.5430], k: 'gujarat university navrangpura campus gu' },
  { n: 'Gujarat Technological University (GTU)', t: 'education', c: [23.1065, 72.5900], k: 'gtu chandkheda university technical engineering' },
  { n: 'Vishwakarma Govt Engineering College (VGEC)', t: 'education', c: [23.1059, 72.5943], k: 'vgec vishwakarma college engineering chandkheda' },
  { n: 'Nirma University', t: 'education', c: [23.1281, 72.5446], k: 'nirma institute technology sg highway chharodi' },
  { n: 'Silver Oak University', t: 'education', c: [23.1070, 72.5430], k: 'silver oak university college gota engineering tech' },
  { n: 'Ahmedabad Management Association (AMA) & ATIRA', t: 'education', c: [23.0305, 72.5390], k: 'ama atira ahmedabad management association vastrapur iim road textile research' },
  { n: 'Gujarat Vidyapith', t: 'education', c: [23.0445, 72.5545], k: 'gujarat vidyapith ashram road university gandhian' },
  { n: "St. Xavier's College", t: 'education', c: [23.0330, 72.5480], k: 'st xavier college navrangpura' },
  { n: 'Gujarat College', t: 'education', c: [23.0140, 72.5600], k: 'gujarat arts science college ellisbridge' },
  { n: 'Physical Research Laboratory (PRL)', t: 'research', c: [23.0385, 72.5452], k: 'prl navrangpura space research institute isro' },
  { n: 'Space Applications Centre (ISRO SAC)', t: 'research', c: [23.0230, 72.5380], k: 'isro sac jodhpur tekra satellite communication bopal' },
  { n: 'Institute for Plasma Research (IPR Bhat)', t: 'research', c: [23.0981, 72.6246], k: 'ipr plasma research bhat gandhinagar koteshwar nuclear fusion' },

  // ── Hospitals & Healthcare ───────────────────────────────────────────────
  { n: 'Civil Hospital Ahmedabad & BJ Medical', t: 'hospital', c: [23.0500, 72.6017], k: 'civil hospital asarwa bj medical college government hospital' },
  { n: 'U.N. Mehta Institute of Cardiology', t: 'hospital', c: [23.0527, 72.6013], k: 'un mehta heart civil hospital asarwa cardiology institute cardiac' },
  { n: 'Gujarat Cancer & Research Institute (GCRI)', t: 'hospital', c: [23.0500, 72.6017], k: 'gcri cancer hospital civil asarwa mp shah oncology' },
  { n: 'KD Hospital (Kalyan Diabetic Hospital)', t: 'hospital', c: [23.1250, 72.5440], k: 'kd hospital kalyan diabetes sg highway vaishnodevi multispeciality' },
  { n: 'Apollo Hospitals International', t: 'hospital', c: [23.1095, 72.6261], k: 'apollo hospital bhat gandhinagar ahmedabad airport road multispecialty' },
  { n: 'Zydus Hospital', t: 'hospital', c: [23.0585, 72.5174], k: 'zydus sola bhailal amin sg highway hebatpur road' },
  { n: 'CIMS Hospital (Marengo CIMS)', t: 'hospital', c: [23.0720, 72.5180], k: 'cims hospital marengo science city road sola cardiology' },
  { n: 'Sterling Hospital', t: 'hospital', c: [23.0480, 72.5310], k: 'sterling hospital gurukul road memnagar multispecialty' },
  { n: 'SAL Hospital & Medical Institute', t: 'hospital', c: [23.0495, 72.5244], k: 'sal hospital doordarshan kendra drive in thaltej surgery' },
  { n: 'Shalby Hospital (SG Highway)', t: 'hospital', c: [23.0125, 72.5060], k: 'shalby multi specialty sg highway orthopedic knee replacement' },
  { n: 'Gandhinagar Civil Hospital (GMERS)', t: 'hospital', c: [23.2200, 72.6450], k: 'gmers medical college civil hospital gandhinagar sector 12' },
  { n: 'Gujarat High Court', t: 'research', c: [23.0809, 72.5254], k: 'high court sola ghc judicial legal' },

  // ── Stadiums & Arenas ───────────────────────────────────────────────────
  { n: 'Narendra Modi Stadium (Motera)', t: 'stadium', c: [23.0924, 72.5975], k: 'narendra modi stadium motera cricket stadium sardar patel ipl match bcci world cup', s: 'motera_stadium' },
  { n: 'EKA Arena (TransStadia)', t: 'stadium', c: [23.0108, 72.5992], k: 'transstadia kankaria arena football indoor stadium sports' },
  { n: 'Sardar Patel Stadium (Navrangpura)', t: 'stadium', c: [23.0398, 72.5617], k: 'sp stadium sardar patel stadium navrangpura sports club' },

  // ── Clubs & Resorts ─────────────────────────────────────────────────────
  { n: 'GIFT City Club & Grand Mercure', t: 'club', c: [23.1610, 72.6850], k: 'gift city club grand mercure hotel resort gandhinagar ifsc', s: 'gift_city' },
  { n: 'Infocity Club & Resort', t: 'club', c: [23.1930, 72.6320], k: 'infocity club resort sector 9 gandhinagar swimming banquet' },
  { n: 'Rajpath Club', t: 'club', c: [23.0346, 72.5093], k: 'rajpath club bodakdev sg highway recreational' },
  { n: 'Karnavati Club', t: 'club', c: [23.0201, 72.5035], k: 'karnavati club sg highway sarkhej lifestyle' },

  // ── Bridges ─────────────────────────────────────────────────────────────
  { n: 'Ellis Bridge', t: 'bridge', c: [23.0222, 72.5758], k: 'ellis bridge swami vivekananda bridge heritage riverfront' },
  { n: 'Nehru Bridge', t: 'bridge', c: [23.0267, 72.5740], k: 'nehru bridge ashram road patang riverfront' },
  { n: 'Sardar Bridge', t: 'bridge', c: [23.0110, 72.5750], k: 'sardar bridge riverfront jamalpur nid' },
  { n: 'Gandhi Bridge', t: 'bridge', c: [23.0398, 72.5768], k: 'gandhi bridge income tax shahpur riverfront' },
  { n: 'Dadhichi Rishi Bridge', t: 'bridge', c: [23.0522, 72.5775], k: 'dadhichi bridge vadaj shahibaug riverfront' },
  { n: 'Subhash Bridge', t: 'bridge', c: [23.0600, 72.5839], k: 'subhash bridge sabarmati rto ashram riverfront' },

  // ── Key Neighbourhoods, Gandhinagar Sectors & Corridor Hubs ──────────────
  { n: 'Infocity Gandhinagar', t: 'area', c: [23.1922, 72.6397], k: 'infocity sector 9 tech hub gandhinagar', s: 'infocity' },
  { n: 'GIFT City Gandhinagar', t: 'area', c: [23.1550, 72.6850], k: 'gift city fintech ifsc gandhinagar', s: 'gift_city' },
  { n: 'Sargasan Cross Road', t: 'area', c: [23.1929, 72.6155], k: 'sargasan cross road kh-0 sg highway gandhinagar flats societies', s: 'infocity' },
  { n: 'Kudasan', t: 'area', c: [23.1704, 72.6234], k: 'kudasan reliance cross road pratham flats societies gandhinagar', s: 'randesan' },
  { n: 'Raysan', t: 'area', c: [23.1664, 72.6483], k: 'raysan raisan pdpu pdeu flats societies gandhinagar', s: 'raysan' },
  { n: 'Randesan', t: 'area', c: [23.1791, 72.6473], k: 'randesan urjanagar city pulse flats societies gandhinagar', s: 'randesan' },
  { n: 'Adani Shantigram', t: 'area', c: [23.1613, 72.5343], k: 'adani shantigram township flats villas golf sg highway vaishnodevi' },
  { n: 'Adalaj', t: 'area', c: [23.1647, 72.5821], k: 'adalaj cross road trimandir vav gandhinagar highway' },
  { n: 'Zundal', t: 'area', c: [23.1354, 72.5821], k: 'zundal circle sp ring road tragad chandkheda', s: 'tapovan_circle' },
  { n: 'Khoraj', t: 'area', c: [23.1491, 72.5544], k: 'khoraj sg highway vaishnodevi adalaj shantigram' },
  { n: 'Bhat', t: 'area', c: [23.1027, 72.6329], k: 'bhat circle agora apollo hospital airport gandhinagar road', s: 'koteshwar_road' },
  { n: 'Vavol', t: 'area', c: [23.2270, 72.6226], k: 'vavol sector 4 5 uvarsad road gandhinagar societies flats', s: 'mahatma_mandir' },
  { n: 'Pethapur', t: 'area', c: [23.2659, 72.6690], k: 'pethapur sector 24 27 28 gandhinagar societies flats', s: 'sector_24' },
  { n: 'Town Hall', t: 'area', c: [23.0227, 72.5707], k: 'town hall ellisbridge ashram road' },
  { n: 'Satellite', t: 'area', c: [23.0130, 72.5250], k: 'satellite shivranjani jodhpur' },
  { n: 'Prahlad Nagar', t: 'area', c: [23.0095, 72.5095], k: 'prahladnagar corporate road corporate park' },
  { n: 'Bodakdev', t: 'area', c: [23.0398, 72.5163], k: 'bodakdev judges bunglow road' },
  { n: 'Thaltej', t: 'area', c: [23.0505, 72.5075], k: 'thaltej village drive in' },
  { n: 'Bopal', t: 'area', c: [23.0307, 72.4719], k: 'bopal ghuma south bopal ring road' },
  { n: 'Gota', t: 'area', c: [23.1010, 72.5420], k: 'gota cross road ognaj sg highway' },
  { n: 'Chandkheda', t: 'area', c: [23.1080, 72.5880], k: 'chandkheda motera north' },
  { n: 'Motera', t: 'area', c: [23.0990, 72.5860], k: 'motera stadium area sabarmati' },
  { n: 'Vastral', t: 'area', c: [23.0035, 72.6477], k: 'vastral gam east ring road' },
  { n: 'Naroda', t: 'area', c: [23.0860, 72.6610], k: 'naroda patiya dehgam road' },
  { n: 'Nikol', t: 'area', c: [23.0589, 72.6719], k: 'nikol naroda sp ring road' },
  { n: 'Maninagar', t: 'area', c: [22.9960, 72.6030], k: 'maninagar krishna baug jawahar chowk' },
  { n: 'Paldi', t: 'area', c: [23.0080, 72.5560], k: 'paldi cross road bhatta' },
  { n: 'Navrangpura', t: 'area', c: [23.0318, 72.5592], k: 'navrangpura commerce six road' },
  { n: 'Shahibaug', t: 'area', c: [23.0545, 72.5904], k: 'shahi baug shahibaug cantonment circuit house' },
  { n: 'Vejalpur', t: 'area', c: [23.0069, 72.5208], k: 'vejalpur jodhpur gam bakeri city' },
  { n: 'Sarkhej', t: 'area', c: [22.9950, 72.5030], k: 'sarkhej cross road nh8 sanand highway' },
  { n: 'Juhapura', t: 'area', c: [23.0056, 72.5231], k: 'juhapura vejalpur' },
  { n: 'Ambawadi', t: 'area', c: [23.0226, 72.5491], k: 'ambawadi ellisbridge polytechnic' },
  { n: 'Vasna', t: 'area', c: [23.0060, 72.5448], k: 'vasna barrage apmc' },
];
