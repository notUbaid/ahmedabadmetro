/**
 * Verified station gates, nearby civic landmarks, and multimodal transfer notes
 * for all 54 operational Ahmedabad & Gandhinagar Metro stations.
 */

export interface StationFact {
  gates: string[];
  landmarks: string;
  parking?: string;
}

export const STATION_FACTS: Record<string, StationFact> = {
  thaltej_gam: {
    gates: ['Gate 1: Thaltej Gam Lake & SP Ring Road West', 'Gate 2: Hebatpur Road / Shilaj Junction'],
    landmarks: 'Thaltej Gam, Hebatpur, Shilaj Approach, Science City West feeder',
    parking: 'AMC Park & Ride plot and service road bays available',
  },
  thaltej: {
    gates: ['Gate 1: SG Highway / Acropolis Mall side', 'Gate 2: Thaltej Cross Road & Drive-In Road'],
    landmarks: 'SG Highway, Acropolis Mall, Palladium Mall corridor, Zydus Hospital feeder',
    parking: 'Limited service-bay parking near Thaltej Cross Road',
  },
  doordarshan_kendra: {
    gates: ['Gate 1: Doordarshan Tower & Drive-In Cinema', 'Gate 2: Sardar Patel Colony'],
    landmarks: 'Doordarshan Kendra, SAL Hospital, Drive-In Cinema, Helmet Circle approach',
  },
  gurukul_road: {
    gates: ['Gate 1: Swaminarayan Gurukul Temple', 'Gate 2: Ahmedabad One (Alpha One) Mall & Subhash Chowk'],
    landmarks: 'Ahmedabad One Mall, Vastrapur Lake, Memnagar, Sterling Hospital',
  },
  gujarat_university: {
    gates: ['Gate 1: Gujarat University Campus & LD College of Engineering', 'Gate 2: Helmet Circle / 132ft Ring Road'],
    landmarks: 'Gujarat University, LDCE, CEPT University, ATIRA, AMA, Navrangpura',
  },
  commerce_six_road: {
    gates: ['Gate 1: Navrangpura / CG Road North', 'Gate 2: HL College & Commerce Six Road Circle'],
    landmarks: 'IIM Ahmedabad (feeder), HL College, Navrangpura, Vastrapur East',
  },
  stadium: {
    gates: ['Gate 1: Sardar Patel Stadium Navrangpura & Post Office', 'Gate 2: Swastik Cross Road / CG Road'],
    landmarks: 'Sardar Patel Stadium (Navrangpura), Income Tax Circle, CG Road',
  },
  old_high_court: {
    gates: [
      'Gate 1: Income Tax Circle & Ashram Road North',
      'Gate 2: Old High Court Concourse & Interchange Elevators (Level 1 ↔ Level 2)',
      'Gate 3: Sabarmati Riverfront West Promenade',
    ],
    landmarks: 'Old High Court, Income Tax Circle, Ashram Road, Sabarmati Riverfront, Atal Bridge North',
  },
  shahpur: {
    gates: ['Gate 1: Shahpur Darwaja & Khanpur Road', 'Gate 2: Delhi Chakla / Riverfront East'],
    landmarks: 'Shahpur, Khanpur, Delhi Darwaja, Civil Hospital West approach',
  },
  gheekanta: {
    gates: ['Gate 1: Civil Court / Gheekanta Bazar', 'Gate 2: Pankore Naka & Old City'],
    landmarks: 'Gheekanta, Bhadra Fort, Teen Darwaja, Sidi Saiyyed Mosque, Manek Chowk',
  },
  kalupur: {
    gates: [
      'Gate 1: Ahmedabad Junction Railway Station (Platform 1 Concourse)',
      'Gate 2: Kalupur Flower Market & Sarangpur Circle',
    ],
    landmarks: 'Kalupur Railway Station (ADI), AMTS Bus Route 15 (Airport), Sidi Bashir Shaking Minarets',
    parking: '24-hour Railway Station complex parking adjacent to concourse',
  },
  kankaria_east: {
    gates: ['Gate 1: Kankaria Lake Gate 3 & Kamla Nehru Zoo', 'Gate 2: Rambaug & Pushpa Senani Marg'],
    landmarks: 'Kankaria Lakefront, Kamla Nehru Zoo, Nagina Wadi, Rambaug',
  },
  apparel_park: {
    gates: ['Gate 1: GMRC Operations Depot & Khokhra Bridge', 'Gate 2: Amraiwadi Industrial Estate'],
    landmarks: 'Apparel Park SEZ, Khokhra, GMRC Depot',
  },
  amraiwadi: {
    gates: ['Gate 1: CTM Cross Road / Express Highway Feeder', 'Gate 2: Amraiwadi Municipal Market'],
    landmarks: 'Amraiwadi, CTM Crossroads, NE-1 Expressway feeder',
  },
  rabari_colony: {
    gates: ['Gate 1: NH-8 / CTM Junction', 'Gate 2: Rabari Colony AMTS/BRTS Stand'],
    landmarks: 'Rabari Colony, CTM Junction, Hatkeshwar',
  },
  vastral: {
    gates: ['Gate 1: Sureliya Estate & Vastral Road', 'Gate 2: Madhav School Road'],
    landmarks: 'Vastral Crossroads, Sureliya Estate',
  },
  nirant_cross_roads: {
    gates: ['Gate 1: Nirant Cross Road BRTS Corridor', 'Gate 2: Vastral East Ring Road'],
    landmarks: 'Nirant Cross Roads, Janmarg BRTS link, Vastral East',
  },
  vastral_gam: {
    gates: ['Gate 1: SP Ring Road East Interchange', 'Gate 2: Vastral Gam Village & Pranami Temple'],
    landmarks: 'Vastral Gam Terminus, SP Ring Road East, Odhav feeder',
    parking: 'Dedicated AMC Surface Park & Ride lot with high two-wheeler/car capacity',
  },
  apmc: {
    gates: ['Gate 1: APMC Vasna Market Main Gate', 'Gate 2: Sarkhej-Vasna Link Road'],
    landmarks: 'Vasna APMC Market, Juhapura/Sarkhej feeder, Vishala approach',
    parking: 'Dedicated surface parking area near APMC South Terminus',
  },
  jivraj_park: {
    gates: ['Gate 1: Jivraj Park Hospital & Vejalpur Road', 'Gate 2: Shyamal Cross Road Link'],
    landmarks: 'Jivraj Park, Shyamal Cross Roads, Vejalpur, Sarkhej Roza feeder',
  },
  rajiv_nagar: {
    gates: ['Gate 1: Rajiv Nagar Housing Board', 'Gate 2: Anjali Cross Road / Bhattha'],
    landmarks: 'Rajiv Nagar, Anjali Circle, Bhattha',
  },
  shreyas: {
    gates: ['Gate 1: Shreyas Crossing & Ambawadi', 'Gate 2: Manekbaug Road / Dharnidhar'],
    landmarks: 'Shreyas Crossing, Ambawadi, Nehrunagar, Manekbaug',
  },
  paldi: {
    gates: ['Gate 1: NID (National Institute of Design) & Mahalaxmi Cross Road', 'Gate 2: Paldi Bus Terminus & Sanskar Kendra'],
    landmarks: 'NID Ahmedabad, Sanskar Kendra Museum, Paldi BRTS/AMTS, Ellisbridge South',
  },
  gandhigram: {
    gates: ['Gate 1: Gandhigram Railway Station & Nehru Bridge', 'Gate 2: Ashram Road Business District'],
    landmarks: 'Gandhigram Railway Station, Ashram Road, Atal Bridge South, Riverfront Flower Park',
  },
  usmanpura: {
    gates: ['Gate 1: Usmanpura Garden & AMC West Zone Office', 'Gate 2: Sabarmati Riverfront West Promenade'],
    landmarks: 'Usmanpura, Vidyapith approach, Sabarmati Riverfront West',
  },
  vijay_nagar: {
    gates: ['Gate 1: Vijay Cross Road & Naranpura', 'Gate 2: Sardar Patel Colony North'],
    landmarks: 'Vijay Crossroads, Naranpura, Gujarat University North',
  },
  vadaj: {
    gates: ['Gate 1: Vadaj AMTS Bus Terminus & Dandi Bridge', 'Gate 2: Sabarmati Ashram South Feeder'],
    landmarks: 'Vadaj Bus Stand, Gandhi Ashram / Sabarmati Ashram (southern approach), Dandi Bridge',
    parking: 'AMC Pay & Park plot available for two-wheelers & autos',
  },
  ranip: {
    gates: ['Gate 1: GSRTC Central Inter-State Bus Terminus (Ranip)', 'Gate 2: Subhash Bridge & RTO Circle'],
    landmarks: 'Ranip GSRTC Central Bus Port, RTO Ahmedabad, Subhash Bridge, Sabarmati Ashram North',
    parking: 'GSRTC Bus Port multi-modal Pay & Park access',
  },
  sabarmati_railway_station: {
    gates: [
      'Gate 1: Sabarmati Junction Railway Station (SBT / SBIB Foot Overbridge Walkway)',
      'Gate 2: Chimnabai Patel Bridge & High-Speed Rail (Bullet Train) Connector',
    ],
    landmarks: 'Sabarmati Junction Railway Station (SBT / SBIB), Mumbai–Ahmedabad HSR Bullet Train Terminal, Chimnabai Bridge',
    parking: '24-hour Western Railway complex parking connected via pedestrian walkway',
  },
  aec: {
    gates: ['Gate 1: Torrent Power (AEC) Substation', 'Gate 2: Naranpura Railway Crossing'],
    landmarks: 'AEC Cross Road, Sola / Akhbarnagar feeder, Pragatinagar',
  },
  sabarmati: {
    gates: ['Gate 1: Sabarmati Power House & Ramnagar Main Road', 'Gate 2: Dharmanagar / Chandkheda South'],
    landmarks: 'Sabarmati Power House, Ramnagar, Acher, Manav Mitra Convention Centre, Sabarmati HSR North Approach',
  },
  motera_stadium: {
    gates: ['Gate 1: Narendra Modi Stadium Main VIP Concourse', 'Gate 2: Koteshwar Road & Janmarg BRTS Feeder'],
    landmarks: 'Narendra Modi Stadium (Motera Cricket Ground), Sardar Patel Sports Enclave, SVPIA feeder (7.5 km)',
    parking: 'Ample ground parking on non-event days; match-day traffic cordons apply',
  },
  koteshwar_road: {
    gates: ['Gate 1: Koteshwar Mahadev Temple & Riverfront North', 'Gate 2: Airport Feeder Auto/Cab Bay'],
    landmarks: 'Closest station to Ahmedabad SVPIA Airport (6.8 km), Koteshwar Temple, Red ↔ Yellow Line hub',
  },
  vishwakarma_college: {
    gates: ['Gate 1: Vishwakarma Government Engineering College (VGEC)', 'Gate 2: Chandkheda IOC Road'],
    landmarks: 'VGEC Chandkheda, GTU Chandkheda Campus, Visat Circle feeder',
  },
  tapovan_circle: {
    gates: ['Gate 1: Tapovan Circle & SP Ring Road North', 'Gate 2: Chandkheda D-Cabin approach'],
    landmarks: 'Tapovan Circle, SP Ring Road North, Bhat approach',
  },
  narmada_canal: {
    gates: ['Gate 1: Narmada Main Canal Promenade & Koba Highway', 'Gate 2: Adalaj Stepwell / Trimandir feeder'],
    landmarks: 'Narmada Main Canal, Adalaj Ni Vav (feeder), Dada Bhagwan Trimandir feeder',
  },
  koba_circle: {
    gates: ['Gate 1: Koba Circle Highway Junction', 'Gate 2: PDEU Bridge & Kudasan approach'],
    landmarks: 'Koba Circle, Gandhinagar–Ahmedabad NH, Karai',
  },
  juna_koba: {
    gates: ['Gate 1: Juna Koba Main Road', 'Gate 2: Sabarmati Riverview Corridor'],
    landmarks: 'Juna Koba, Nabhoi',
  },
  koba_gam: {
    gates: ['Gate 1: Koba Gam Bus Stop', 'Gate 2: Apollo Hospitals Bhat / Gandhinagar Road'],
    landmarks: 'Koba Gam, Apollo Hospital Gandhinagar feeder',
  },
  gnlu: {
    gates: ['Gate 1: Gujarat National Law University (GNLU) Main Gate', 'Gate 2: Purple Line Concourse (GIFT City Shuttle)'],
    landmarks: 'GNLU, GIFT City Transfer Hub, Knowledge Corridor, Kudasan South',
  },
  raysan: {
    gates: ['Gate 1: Raysan Village & Knowledge Corridor South', 'Gate 2: Bhaijipura Cross Road'],
    landmarks: 'Raysan, Kudasan East, IIIT-V / Knowledge Corridor',
  },
  randesan: {
    gates: ['Gate 1: Randesan Park & Residential Sector', 'Gate 2: Swaminarayan Dham approach'],
    landmarks: 'Randesan, Sargasan East',
  },
  dholakuva_circle: {
    gates: ['Gate 1: Dholakuva Circle (CH-0 Approach)', 'Gate 2: Infocity South / Urjanagar'],
    landmarks: 'Dholakuva Circle, Kudasan North, Sargasan Circle feeder',
  },
  infocity: {
    gates: ['Gate 1: Infocity IT Park Main Gate', 'Gate 2: DA-IICT Campus & Indroda Nature Park feeder'],
    landmarks: 'Infocity IT Park (TCS/Tech Hubs), DA-IICT, Indroda Nature Park, GH-0 Circle',
  },
  sector_1: {
    gates: ['Gate 1: Sector-1 Gandhinagar Residential', 'Gate 2: KH Road Approach'],
    landmarks: 'Sector 1, Sector 2, Sector 3 Gandhinagar',
  },
  sector_10a: {
    gates: ['Gate 1: Sector-10 Government Offices', 'Gate 2: Sector-11 Commercial Complex'],
    landmarks: 'Sector 10A, Udyog Bhavan, Sector 11 Gandhinagar',
  },
  sachivalaya: {
    gates: ['Gate 1: New Sachivalaya (Swarnim Sankul 1 & 2)', 'Gate 2: Gujarat Vidhan Sabha'],
    landmarks: 'New Sachivalaya, Gujarat Vidhan Sabha, Swarnim Park, Central Vista',
  },
  akshardham: {
    gates: ['Gate 1: BAPS Akshardham Temple Gandhinagar', 'Gate 2: Sector-20 / Swarnim Park East'],
    landmarks: 'BAPS Swaminarayan Akshardham Temple, Sector 20, Ch-3 Circle',
  },
  juna_sachivalaya: {
    gates: ['Gate 1: Old Sachivalaya Complex (Sector 10B)', 'Gate 2: Sector-11 Pathikashram Bus Depot'],
    landmarks: 'Juna Sachivalaya, Pathikashram GSRTC Bus Stand, Sector 11',
  },
  sector_16: {
    gates: ['Gate 1: Sector-16 Market & GH Road', 'Gate 2: Gandhinagar Civil Hospital'],
    landmarks: 'Sector 16 Shopping Centre, Civil Hospital Gandhinagar, Sector 17',
  },
  sector_24: {
    gates: ['Gate 1: Sector-24 GIDC Industrial Area', 'Gate 2: Sector-25 Electronic Estate'],
    landmarks: 'GIDC Sector 24/25, Sector 21 Market feeder',
  },
  mahatma_mandir: {
    gates: ['Gate 1: Mahatma Mandir Convention & Exhibition Centre', 'Gate 2: Gandhinagar Capital Railway Station (GNC)'],
    landmarks: 'Mahatma Mandir Convention Centre, Dandi Kutir Museum, Helipad Ground, Gandhinagar Capital Station',
  },
  pdpu: {
    gates: ['Gate 1: Pandit Deendayal Energy University (PDEU / PDPU) Gate', 'Gate 2: Knowledge Corridor Road'],
    landmarks: 'PDEU Campus, IIT Gandhinagar feeder (Palaj), Gujarat Maritime University',
  },
  gift_city: {
    gates: ['Gate 1: GIFT One & GIFT Two IFSC Towers', 'Gate 2: GIFT City Club & World Trade Center'],
    landmarks: 'GIFT City IFSC, NSE IX, GIFT One/Two Towers, Grand Mercure, WTC GIFT City',
  },
};
