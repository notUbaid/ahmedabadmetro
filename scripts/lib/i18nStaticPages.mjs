import { stations } from '../../src/data/metroData.ts';
import { STATION_FACTS } from '../../src/data/stationFacts.ts';
import { stationToSlug, routeToSlug, METRO_LINES } from '../../src/lib/seoRoutes.ts';
import { minsToTime, computeRouteDetails } from './routeMetrics.mjs';

const BASE_URL = 'https://www.ahmedabadmetro.site';

const UI = {
  gu: {
    brand: 'AhmMetro ગુજરાત',
    home: 'હોમ',
    routes: 'રૂટ પ્લાનર',
    map: 'મેટ્રો મેપ',
    stations: 'સ્ટેશનો',
    fare: 'ભાડું કેલ્ક્યુલેટર',
    timings: 'સમયપત્રક',
    airport: 'એરપોર્ટ',
    stadium: 'સ્ટેડિયમ',
    giftCity: 'GIFT સિટી',
    parking: 'પાર્કિંગ',
    interchange: 'ઇન્ટરચેન્જ',
    openApp: 'લાઇવ મેપ ખોલો',
    firstTrain: 'પહેલી મેટ્રો (સોમ–શનિ)',
    lastTrain: 'છેલ્લી મેટ્રો (સોમ–શનિ)',
    sunday: 'રવિવાર',
    peakFreq: 'પીક અવર',
    fareRange: 'ટિકિટ ભાડું',
    smartCardDiscount: 'સ્માર્ટ કાર્ડ પર 10% છૂટ',
    tokenFare: 'પેપર ટોકન ભાડું',
    smartCardFare: 'સ્માર્ટ કાર્ડ ભાડું (10% છૂટ)',
    travelTime: 'મુસાફરી સમય અને અંતર',
    interchangeReq: 'ઇન્ટરચેન્જ',
    directTrain: 'સીધી ટ્રેન (બદલવાની જરૂર નથી)',
    gatesTitle: 'સ્ટેશન ગેટ્સ અને નજીકના મુખ્ય સ્થળો',
    popularRoutesFrom: 'થી મુખ્ય મેટ્રો રૂટ્સ અને ભાડું',
    routeTimelineTitle: 'આ રૂટના તમામ સ્ટેશનો',
    boardingTitle: 'પ્લેટફોર્મ અને બોર્ડિંગ માહિતી',
    faqTitle: 'વારંવાર પૂછાતા પ્રશ્નો',
    viewRoute: 'રૂટ જુઓ →',
    viewTimings: 'સમય જુઓ →',
    stopsUnit: 'સ્ટોપ',
    minsUnit: 'મિનિટ',
    langSwitcher: 'ભાષા:',
    otherHubs: 'અન્ય મુખ્ય માર્ગદર્શિકાઓ',
    disclaimer: 'GMRC (ગુજરાત મેટ્રો) ના સત્તાવાર ડેટા પર આધારિત સ્વતંત્ર કોમ્યુનિટી એપ.',
    heroPlanBtn: 'લાઇવ રૂટ પ્લાન કરો',
    lineNames: {
      blue: METRO_LINES.blue.nameGu,
      red: METRO_LINES.red.nameGu,
      green: METRO_LINES.green.nameGu,
      purple: METRO_LINES.purple.nameGu,
    },
  },
  hi: {
    brand: 'AhmMetro हिंदी',
    home: 'होम',
    routes: 'रूट प्लानर',
    map: 'मेट्रो मैप',
    stations: 'स्टेशन',
    fare: 'किराया कैलकुलेटर',
    timings: 'समय-सारणी',
    airport: 'एयरपोर्ट',
    stadium: 'स्टेडियम',
    giftCity: 'GIFT सिटी',
    parking: 'पार्किंग',
    interchange: 'इंटरचेंज',
    openApp: 'लाइव मैप खोलें',
    firstTrain: 'पहली मेट्रो (सोम–शनि)',
    lastTrain: 'आखिरी मेट्रो (सोम–शनि)',
    sunday: 'रविवार',
    peakFreq: 'पीक आवर',
    fareRange: 'टिकट किराया',
    smartCardDiscount: 'स्मार्ट कार्ड पर 10% छूट',
    tokenFare: 'पेपर टोकन किराया',
    smartCardFare: 'स्मार्ट कार्ड किराया (10% छूट)',
    travelTime: 'यात्रा समय और दूरी',
    interchangeReq: 'इंटरचेंज',
    directTrain: 'सीधी ट्रेन (कोई बदलाव नहीं)',
    gatesTitle: 'स्टेशन गेट और नजदीकी प्रमुख स्थान',
    popularRoutesFrom: 'से प्रमुख मेट्रो रूट और किराया',
    routeTimelineTitle: 'इस रूट के सभी स्टेशन',
    boardingTitle: 'प्लेटफ़ॉर्म और बोर्डिंग निर्देश',
    faqTitle: 'अक्सर पूछे जाने वाले प्रश्न',
    viewRoute: 'रूट देखें →',
    viewTimings: 'समय देखें →',
    stopsUnit: 'स्टॉप',
    minsUnit: 'मिनट',
    langSwitcher: 'भाषा:',
    otherHubs: 'अन्य प्रमुख गाइड',
    disclaimer: 'GMRC (गुजरात मेट्रो) के आधिकारिक डेटा पर आधारित स्वतंत्र कम्युनिटी गाइड।',
    heroPlanBtn: 'लाइव रूट प्लान करें',
    lineNames: {
      blue: METRO_LINES.blue.nameHi,
      red: METRO_LINES.red.nameHi,
      green: METRO_LINES.green.nameHi,
      purple: METRO_LINES.purple.nameHi,
    },
  },
};

function getLocalizedStationName(st, lang) {
  if (!st) return '';
  if (lang === 'gu') return st.nameGu || st.name;
  if (lang === 'hi') return st.nameHi || st.name;
  return st.name;
}

function buildHreflangs(cleanPath, includeLocalized) {
  const enUrl = `${BASE_URL}${cleanPath || '/'}`;
  const guUrl = `${BASE_URL}/gu${cleanPath === '/' ? '' : cleanPath}`;
  const hiUrl = `${BASE_URL}/hi${cleanPath === '/' ? '' : cleanPath}`;

  if (!includeLocalized) {
    return `
    <link rel="alternate" hreflang="en-IN" href="${enUrl}" />
    <link rel="alternate" hreflang="x-default" href="${enUrl}" />`;
  }

  return `
    <link rel="alternate" hreflang="en-IN" href="${enUrl}" />
    <link rel="alternate" hreflang="gu-IN" href="${guUrl}" />
    <link rel="alternate" hreflang="hi-IN" href="${hiUrl}" />
    <link rel="alternate" hreflang="x-default" href="${enUrl}" />`;
}

function buildLocalizedHtml({
  lang,
  cleanPath,
  title,
  description,
  canonicalUrl,
  jsonLdArray,
  bodyContent,
  headAssets,
  staticCss,
  includeLocalizedAlternates = true,
}) {
  const prefix = lang === 'en' ? '' : `/${lang}`;
  const copy = lang === 'en' ? null : UI[lang];
  const jsonLdScripts = jsonLdArray
    .map((obj) => `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2).replace(/</g, '\\u003c')}\n</script>`)
    .join('\n    ');

  const enLink = `${cleanPath || '/'}`;
  const guLink = `/gu${cleanPath === '/' ? '' : cleanPath}`;
  const hiLink = `/hi${cleanPath === '/' ? '' : cleanPath}`;

  const headerHtml = copy
    ? `<header class="header">
      <div class="header-inner">
        <a href="${prefix || '/'}" class="brand-logo">
          <div class="brand-icon">🚇</div>
          <span>AhmMetro</span>
        </a>
        <nav class="nav-links">
          <a href="${prefix}/routes">${copy.routes}</a>
          <a href="${prefix}/places">${lang === 'gu' ? 'સ્થળો' : 'स्थान'}</a>
          <a href="${prefix}/map">${copy.map}</a>
          <a href="${prefix}/stations">${copy.stations}</a>
          <a href="${prefix}/fare">${copy.fare}</a>
          <a href="${prefix}/timings">${copy.timings}</a>
          <a href="${prefix}/airport">${copy.airport}</a>
          <a href="${prefix}/stadium">${copy.stadium}</a>
          <a href="${prefix}/gift-city">${copy.giftCity}</a>
        </nav>
        <a href="${prefix || '/'}" class="cta-btn">
          <span>${copy.openApp}</span>
          <span>→</span>
        </a>
      </div>
    </header>`
    : headAssets.renderEnHeader();

  const footerLangRow = includeLocalizedAlternates
    ? `<div style="margin-bottom:0.75rem;font-size:0.85rem;color:var(--text-secondary);">
        <a href="${enLink}">English</a> · <a href="${guLink}">ગુજરાતી</a> · <a href="${hiLink}">हिन्दी</a>
      </div>`
    : '';

  const footerHtml = copy
    ? `<footer class="footer">
      <div class="footer-inner">
        <div class="footer-col">
          <h2>AhmMetro</h2>
          <ul>
            <li><a href="${prefix}/map">${copy.map}</a></li>
            <li><a href="${prefix}/stations">${copy.stations}</a></li>
            <li><a href="${prefix}/places">${lang === 'gu' ? 'મેટ્રો નજીકના સ્થળો' : 'मेट्रो के पास स्थान'}</a></li>
            <li><a href="${prefix}/line/blue-line">${copy.lineNames.blue}</a></li>
            <li><a href="${prefix}/line/red-line">${copy.lineNames.red}</a></li>
            <li><a href="${prefix}/line/yellow-line">${copy.lineNames.green}</a></li>
            <li><a href="${prefix}/line/purple-line">${copy.lineNames.purple}</a></li>
          </ul>
        </div>
        <div class="footer-col">
          <h2>${copy.otherHubs}</h2>
          <ul>
            <li><a href="${prefix}/fare">${copy.fare}</a></li>
            <li><a href="${prefix}/timings">${copy.timings}</a></li>
            <li><a href="${prefix}/airport">${copy.airport}</a></li>
            <li><a href="${prefix}/stadium">${copy.stadium}</a></li>
            <li><a href="${prefix}/gift-city">${copy.giftCity}</a></li>
            <li><a href="${prefix}/parking">${copy.parking}</a></li>
            <li><a href="${prefix}/interchange">${copy.interchange}</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <div>${footerLangRow}${copy.disclaimer}</div>
        <div>
          <a href="/privacy.html" style="margin-right:1rem;">Privacy Policy</a>
          <a href="/sitemap.xml">Sitemap</a>
        </div>
      </div>
    </footer>`
    : headAssets.renderEnFooter(footerLangRow);

  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <script>try{var savedTheme=localStorage.getItem('theme');if(savedTheme==='dark'||(!savedTheme&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');}}catch(e){}</script>
    <title>${title}</title>
    <meta name="title" content="${title}" />
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${canonicalUrl}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="google-play-app" content="app-id=ahmedabadmetro.site" />
    <link rel="alternate" href="android-app://ahmedabadmetro.site/https/www.ahmedabadmetro.site/" />
    ${buildHreflangs(cleanPath, includeLocalizedAlternates)}
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="https://www.ahmedabadmetro.site/og-image.png" />
    <meta property="og:site_name" content="AhmMetro" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${canonicalUrl}" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="https://www.ahmedabadmetro.site/og-image.png" />
    <link rel="icon" type="image/x-icon" href="/favicon.ico?v=2" />
    <link rel="apple-touch-icon" href="/pwa-192x192.png" />
    <meta name="theme-color" content="#0066CC" />
    ${headAssets.fontLinks}
    ${headAssets.stylesheetLinks}
    <style>${staticCss}</style>
    ${jsonLdScripts}
  </head>
  <body>
    <div id="root">
      ${headerHtml}
      ${bodyContent}
      ${footerHtml}
    </div>
    ${headAssets.scriptTags}
    ${headAssets.pwaScript}
  </body>
</html>`;
}

/**
 * Generates English + Gujarati + Hindi static pages for /stadium and /gift-city,
 * plus full Gujarati (/gu/*) & Hindi (/hi/*) localized portals, guides, lines, stations, and top routes.
 */
export function generateGrowthAndLocalizedPages({
  currentYear,
  stationStats,
  directPairs,
  routeList,
  headAssets,
  staticCss,
  writeDistOnly,
  writePublicAndDist,
}) {
  const highDemandOriginList = ['kalupur', 'old_high_court', 'thaltej', 'apmc', 'sabarmati_railway_station', 'sabarmati', 'koteshwar_road', 'gnlu', 'mahatma_mandir'];

  // ------------------------------------------
  // A. NEW ENGLISH HIGH-INTENT GUIDES: /stadium & /gift-city
  // ------------------------------------------
  {
    const canonicalUrl = `${BASE_URL}/stadium`;
    const stadiumOrigins = highDemandOriginList.filter((id) => id !== 'motera_stadium');
    const stadiumRows = stadiumOrigins
      .map((id) => {
        const r = computeRouteDetails(id, 'motera_stadium', stationStats, directPairs);
        return `<tr>
          <td><a href="/route/${r.routeSlug}"><strong>${r.fromName} → Motera Stadium</strong></a></td>
          <td>~${r.travelTimeMins} mins (${r.stopsCount} stops)</td>
          <td>${r.interchange || 'Direct (No transfer)'}</td>
          <td><strong>₹${r.fare}</strong> (₹${r.discountFare} Card)</td>
          <td><a href="/route/${r.routeSlug}">View Route →</a></td>
        </tr>`;
      })
      .join('\n');

    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Which metro station is nearest to Narendra Modi Stadium (Motera)?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Motera Stadium Metro Station on the Red Line sits immediately adjacent to Narendra Modi Stadium Gates 1 & 2 within short walking distance.',
          },
        },
        {
          '@type': 'Question',
          name: 'How to go from Kalupur Railway Station to Narendra Modi Stadium by metro?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Board the Blue Line at Kalupur towards Thaltej Gam, transfer at Old High Court (single ticket) to the northbound Red Line towards Motera Stadium. Official fare is ₹20 (₹18 with Smart Card).',
          },
        },
        {
          '@type': 'Question',
          name: 'Are Ahmedabad Metro trains extended on IPL & India match days?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. For major IPL, international cricket fixtures, and stadium concerts, GMRC runs special late-night metro services past midnight at 3–5 minute post-match headways.',
          },
        },
      ],
    };

    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Narendra Modi Stadium Metro Guide', item: canonicalUrl },
      ],
    };

    const stadiumBody = `<main class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>›</span> <span style="color:#F8FAFC;">Narendra Modi Stadium</span>
      </nav>
      <section class="hero-card">
        <div class="badge-list">
          <span class="badge" style="background:#DC262620;color:#FCA5A5;border:1px solid #DC262650;">Red Line</span>
          <span class="badge" style="background:#14532D;color:#86EFAC;border:1px solid #22C55E;">Match-Day Transit Guide</span>
        </div>
        <h1>Narendra Modi Stadium Metro Guide (${currentYear}) — Motera Timings, Gates &amp; Routes</h1>
        <p class="hero-desc">
          Direct metro guide to <strong>Motera Stadium Metro Station</strong> for IPL matches, India cricket fixtures, and major concerts at Narendra Modi Stadium. Check step-by-step routes from Kalupur, Airport, Old High Court, and Gandhinagar.
        </p>
        <div class="hero-actions">
          <a href="/?station=motera_stadium" class="cta-btn"><span>Open Motera Stadium on Live Map</span><span>→</span></a>
          <a href="/?to=motera_stadium" class="cta-btn" style="background:#1E293B;color:#F8FAFC;"><span>Plan Route to Stadium</span></a>
        </div>
      </section>
      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">Dedicated Station</div>
          <div class="stat-val" style="font-size:1.25rem;">Motera Stadium</div>
          <div class="stat-sub">Red Line (Gate 1 VIP Concourse &amp; Gate 2 BRTS side)</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">From Kalupur Railway</div>
          <div class="stat-val">₹20</div>
          <div class="stat-sub">Transfer at Old High Court (₹18.00 Smart Card)</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Match-Day Late Service</div>
          <div class="stat-val" style="font-size:1.15rem;">Extended ~12:00 AM+</div>
          <div class="stat-sub">3–5 min special post-match headway announced on match days</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">From Sabarmati HSR / Rail</div>
          <div class="stat-val">1 Stop</div>
          <div class="stat-sub">Just ~3 mins northbound on Red Line (₹5)</div>
        </div>
      </section>
      <h2 class="section-title">Popular Metro Routes to Narendra Modi Stadium</h2>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Route</th>
              <th>Estimated Time</th>
              <th>Transfer</th>
              <th>Official Fare</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>${stadiumRows}</tbody>
        </table>
      </div>
      <h2 class="section-title">Stadium Match-Day Frequently Asked Questions</h2>
      <div class="faq-list">
        ${faqSchema.mainEntity
          .map(
            (q, idx) => `<details class="faq-card"${idx === 0 ? ' open' : ''}>
          <summary>${q.name}</summary>
          <div class="faq-body">${q.acceptedAnswer.text}</div>
        </details>`
          )
          .join('\n')}
      </div>
    </main>`;

    const stadiumHtml = buildLocalizedHtml({
      lang: 'en',
      cleanPath: '/stadium',
      title: `Narendra Modi Stadium Metro Guide (${currentYear}) — Motera Timings & Routes | AhmMetro`,
      description: 'Plan your Ahmedabad Metro trip to Narendra Modi Stadium (Motera Stadium Station). View routes from Kalupur, Airport & Thaltej, match-day extended timings, and ticket fares.',
      canonicalUrl,
      jsonLdArray: [breadcrumbSchema, faqSchema],
      bodyContent: stadiumBody,
      headAssets,
      staticCss,
      includeLocalizedAlternates: true,
    });
    writePublicAndDist('stadium/index.html', stadiumHtml);
  }

  // /gift-city guide
  {
    const canonicalUrl = `${BASE_URL}/gift-city`;
    const giftOrigins = highDemandOriginList.filter((id) => id !== 'gift_city');
    const giftRows = giftOrigins
      .map((id) => {
        const r = computeRouteDetails(id, 'gift_city', stationStats, directPairs);
        return `<tr>
          <td><a href="/route/${r.routeSlug}"><strong>${r.fromName} → GIFT City</strong></a></td>
          <td>~${r.travelTimeMins} mins (${r.stopsCount} stops)</td>
          <td>${r.interchange || 'GNLU Shuttle'}</td>
          <td><strong>₹${r.fare}</strong> (₹${r.discountFare} Card)</td>
          <td><a href="/route/${r.routeSlug}">View Route →</a></td>
        </tr>`;
      })
      .join('\n');

    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'What are the GIFT City (Purple Line) metro timings and midday break?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'The Purple Line shuttle connecting GNLU, PDEU (PDPU), and GIFT City runs in two shifts: Morning (07:36 AM – 10:18 AM) and Evening (04:06 PM – 07:15 PM), with a midday pause between 10:18 AM and 04:06 PM.',
          },
        },
        {
          '@type': 'Question',
          name: 'How do I travel from Kalupur or Old High Court to GIFT City by metro?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Ride Blue Line from Kalupur to Old High Court, transfer to northbound Red/Yellow Line up to GNLU Interchange, and take the Purple Line shuttle to GIFT City. Total fare is ₹30 (₹27.00 with Smart Card).',
          },
        },
      ],
    };

    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'GIFT City Metro Guide', item: canonicalUrl },
      ],
    };

    const giftBody = `<main class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>›</span> <span style="color:#F8FAFC;">GIFT City Metro</span>
      </nav>
      <section class="hero-card">
        <div class="badge-list">
          <span class="badge" style="background:#9333EA20;color:#C084FC;border:1px solid #9333EA50;">Purple Line Branch</span>
          <span class="badge" style="background:#78350F40;color:#FCD34D;border:1px solid #F59E0B50;">Morning &amp; Evening Shifts Only</span>
        </div>
        <h1>GIFT City &amp; PDEU Metro Guide (${currentYear}) — Timings, Midday Gap &amp; Fare</h1>
        <p class="hero-desc">
          Complete transit guide to <strong>GIFT City</strong> and <strong>PDPU (PDEU)</strong> via GNLU Interchange. Note the official Purple Line midday break (10:18 AM – 04:06 PM) and check connecting shuttle routes.
        </p>
        <div class="hero-actions">
          <a href="/?to=gift_city" class="cta-btn"><span>Plan Route to GIFT City</span><span>→</span></a>
          <a href="/line/purple-line" class="cta-btn" style="background:#1E293B;color:#F8FAFC;"><span>Purple Line Stations</span></a>
        </div>
      </section>
      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">Morning Shift</div>
          <div class="stat-val" style="font-size:1.15rem;">07:36 AM – 10:18 AM</div>
          <div class="stat-sub">GNLU ↔ PDEU ↔ GIFT City</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Evening Shift</div>
          <div class="stat-val" style="font-size:1.15rem;">04:06 PM – 07:15 PM</div>
          <div class="stat-sub">Midday break: 10:18 AM – 04:06 PM</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Transfer Junction</div>
          <div class="stat-val" style="font-size:1.25rem;">GNLU</div>
          <div class="stat-sub">6 min shuttle to GIFT City IFSC</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">From Kalupur / OHC</div>
          <div class="stat-val">₹30</div>
          <div class="stat-sub">₹27.00 with Smart Card / NCMC</div>
        </div>
      </section>
      <h2 class="section-title">Metro Routes &amp; Fares to GIFT City</h2>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Origin → GIFT City</th>
              <th>Estimated Time</th>
              <th>Interchange</th>
              <th>Official Fare</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>${giftRows}</tbody>
        </table>
      </div>
      <h2 class="section-title">GIFT City Metro FAQs</h2>
      <div class="faq-list">
        ${faqSchema.mainEntity
          .map(
            (q, idx) => `<details class="faq-card"${idx === 0 ? ' open' : ''}>
          <summary>${q.name}</summary>
          <div class="faq-body">${q.acceptedAnswer.text}</div>
        </details>`
          )
          .join('\n')}
      </div>
    </main>`;

    const giftHtml = buildLocalizedHtml({
      lang: 'en',
      cleanPath: '/gift-city',
      title: `GIFT City & PDEU Metro Guide (${currentYear}) — Timings, Midday Gap & Routes | AhmMetro`,
      description: 'Ahmedabad & Gandhinagar Metro guide to GIFT City and PDEU via GNLU. View Purple Line morning/evening timings, midday break alert, and ticket fares.',
      canonicalUrl,
      jsonLdArray: [breadcrumbSchema, faqSchema],
      bodyContent: giftBody,
      headAssets,
      staticCss,
      includeLocalizedAlternates: true,
    });
    writePublicAndDist('gift-city/index.html', giftHtml);
  }

  // /live — English Live Metro Tracking & Running Status Landing Page
  {
    const canonicalUrl = `${BASE_URL}/live`;
    const liveFaq = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How does Ahmedabad Metro live train tracking work on AhmMetro?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'AhmMetro interpolates active train positions along all 4 Ahmedabad & Gandhinagar Metro corridors (Blue, Red, Yellow, Purple) using official GMRC Monday–Saturday and Sunday departure timetables and verified inter-station segment durations.',
          },
        },
        {
          '@type': 'Question',
          name: 'What are today’s live Ahmedabad Metro operating hours?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Blue Line and Red Line start at ~06:16–06:20 AM with terminal departures until 10:00 PM (mid-route trains running up to ~11:00 PM). Yellow Line (Gandhinagar) runs ~06:40 AM to ~10:03 PM; Purple Line (GIFT City) operates 07:36–10:18 AM and 04:06–07:15 PM.',
          },
        },
      ],
    };

    const liveBody = `<main class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>›</span> <span style="color:#F8FAFC;">Live Metro Tracking</span>
      </nav>
      <section class="hero-card">
        <div class="badge-list">
          <span class="badge" style="background:#14532D;color:#86EFAC;border:1px solid #22C55E;">Live Timetable Tracking</span>
          <span class="badge badge-gray">Blue · Red · Yellow · Purple Lines</span>
        </div>
        <h1>Ahmedabad Metro Live Tracking, Running Status &amp; Where Is My Train (${currentYear})</h1>
        <p class="hero-desc" data-speakable="true">
          Track active Ahmedabad &amp; Gandhinagar Metro trains live along every corridor, check platform next-departure countdowns across all 54 stations, and verify weekday or Sunday running status in real time.
        </p>
        <div class="hero-actions">
          <a href="/" class="cta-btn"><span>Open Live Metro Map</span><span>→</span></a>
          <a href="/routes" class="cta-btn" style="background:#1E293B;color:#F8FAFC;"><span>Plan Route &amp; Transfers</span></a>
        </div>
      </section>
      <section class="stats-grid">
        <div class="stat-card"><div class="stat-label">Blue &amp; Red Lines</div><div class="stat-val" style="font-size:1.15rem;">06:16 AM – 10:00 PM</div><div class="stat-sub">Mid-route trains up to ~11:00 PM</div></div>
        <div class="stat-card"><div class="stat-label">Yellow Line (Gandhinagar)</div><div class="stat-val" style="font-size:1.15rem;">06:40 AM – 10:03 PM</div><div class="stat-sub">Every 15–25 min · Through-trains on Red Line</div></div>
        <div class="stat-card"><div class="stat-label">Purple Line (GIFT City)</div><div class="stat-val" style="font-size:1.15rem;">Morning &amp; Evening Shifts</div><div class="stat-sub">07:36–10:18 AM · 04:06–07:15 PM</div></div>
        <div class="stat-card"><div class="stat-label">Stations Tracked</div><div class="stat-val">54 Stations</div><div class="stat-sub">4 underground · 3 interchanges</div></div>
      </section>
      <h2 class="section-title">Live Tracking FAQs</h2>
      <div class="faq-list">
        ${liveFaq.mainEntity
          .map(
            (q, idx) => `<details class="faq-card"${idx === 0 ? ' open' : ''}>
          <summary>${q.name}</summary>
          <div class="faq-body">${q.acceptedAnswer.text}</div>
        </details>`
          )
          .join('\n')}
      </div>
    </main>`;

    writePublicAndDist(
      'live/index.html',
      buildLocalizedHtml({
        lang: 'en',
        cleanPath: '/live',
        title: `Ahmedabad Metro Live Tracking, Running Status & Where is My Train (${currentYear}) | AhmMetro`,
        description:
          'Track live Ahmedabad & Gandhinagar Metro train positions, check metro running status today, see upcoming departures across all 54 stations, and check interchange delays on Blue, Red, Yellow & Purple lines.',
        canonicalUrl,
        jsonLdArray: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Live Tracking', item: canonicalUrl },
            ],
          },
          liveFaq,
        ],
        bodyContent: liveBody,
        headAssets,
        staticCss,
        includeLocalizedAlternates: true,
      })
    );
  }

  // /gandhinagar — English Ahmedabad to Gandhinagar Corridor Guide
  {
    const canonicalUrl = `${BASE_URL}/gandhinagar`;
    const gnrTargets = ['sector_1', 'infocity', 'gnlu', 'sachivalaya', 'akshardham', 'mahatma_mandir', 'gift_city'];
    const gnrRows = gnrTargets
      .map((toId) => {
        const r = computeRouteDetails('kalupur', toId, stationStats, directPairs);
        return `<tr>
          <td><a href="/route/${r.routeSlug}"><strong>Kalupur → ${r.toName}</strong></a></td>
          <td>~${r.travelTimeMins} mins (${r.stopsCount} stops)</td>
          <td>${r.interchange || 'Through / Transfer'}</td>
          <td><strong>₹${r.fare}</strong> (₹${r.discountFare} Card)</td>
          <td><a href="/route/${r.routeSlug}">View Route →</a></td>
        </tr>`;
      })
      .join('\n');

    const gnrFaq = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How much time does Ahmedabad to Gandhinagar Metro take?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'From Old High Court or Kalupur, Sector 1 and Infocity take roughly 50–65 minutes and Mahatma Mandir takes roughly 70–82 minutes depending on Red-to-Yellow line through-train vs transfer wait.',
          },
        },
        {
          '@type': 'Question',
          name: 'Do passengers have to change trains at Motera or Koteshwar Road for Gandhinagar?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Scheduled through-trains run continuously between APMC (Red Line) and Sector-1 / Sachivalaya / Mahatma Mandir (Yellow Line). Check live departure chips in AhmMetro to see which trains run direct vs transfer.',
          },
        },
      ],
    };

    const gnrBody = `<main class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>›</span> <span style="color:#F8FAFC;">Ahmedabad to Gandhinagar Metro</span>
      </nav>
      <section class="hero-card">
        <div class="badge-list">
          <span class="badge" style="background:#EAB30820;color:#FDE047;border:1px solid #EAB30850;">Yellow Line</span>
          <span class="badge" style="background:#9333EA20;color:#C084FC;border:1px solid #9333EA50;">Purple Line (GIFT City)</span>
        </div>
        <h1>Ahmedabad to Gandhinagar Metro Route, Timings &amp; Fare (${currentYear})</h1>
        <p class="hero-desc" data-speakable="true">
          Direct Ahmedabad to Gandhinagar Metro guide covering all 20 Yellow Line and Purple Line stations including GNLU, PDEU, GIFT City, Infocity, Sector 1, Sector 10A, Sachivalaya, Akshardham, and Mahatma Mandir.
        </p>
        <div class="hero-actions">
          <a href="/?line=green" class="cta-btn"><span>Explore Gandhinagar Line on Map</span><span>→</span></a>
          <a href="/line/yellow-line" class="cta-btn" style="background:#1E293B;color:#F8FAFC;"><span>All 20 Yellow Line Stations</span></a>
        </div>
      </section>
      <h2 class="section-title">Fares &amp; Travel Times to Gandhinagar (From Kalupur)</h2>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Route</th>
              <th>Estimated Time</th>
              <th>Transfer</th>
              <th>Official Fare</th>
              <th>Schedule</th>
            </tr>
          </thead>
          <tbody>${gnrRows}</tbody>
        </table>
      </div>
      <h2 class="section-title">Gandhinagar Metro FAQs</h2>
      <div class="faq-list">
        ${gnrFaq.mainEntity
          .map(
            (q, idx) => `<details class="faq-card"${idx === 0 ? ' open' : ''}>
          <summary>${q.name}</summary>
          <div class="faq-body">${q.acceptedAnswer.text}</div>
        </details>`
          )
          .join('\n')}
      </div>
    </main>`;

    writePublicAndDist(
      'gandhinagar/index.html',
      buildLocalizedHtml({
        lang: 'en',
        cleanPath: '/gandhinagar',
        title: `Ahmedabad to Gandhinagar Metro Route, Timings & Fare (${currentYear}) | AhmMetro`,
        description:
          'Direct Ahmedabad to Gandhinagar Metro guide (Yellow & Purple Lines): fares, timings and through-trains to Sector 1, Infocity, GNLU, Sachivalaya, Akshardham, Mahatma Mandir & GIFT City.',
        canonicalUrl,
        jsonLdArray: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Gandhinagar Metro', item: canonicalUrl },
            ],
          },
          gnrFaq,
        ],
        bodyContent: gnrBody,
        headAssets,
        staticCss,
        includeLocalizedAlternates: true,
      })
    );
  }

  // ------------------------------------------
  // B. FULL GUJARATI (gu) & HINDI (hi) STATIC PAGES -> dist/gu/* & dist/hi/*
  // ------------------------------------------
  let localizedCount = 0;

  for (const lang of ['gu', 'hi']) {
    const u = UI[lang];
    const prefix = `/${lang}`;
    const isGu = lang === 'gu';

    // 1) Root landing (/gu and /hi) + 12 guide pages
    const guides = [
      {
        cleanPath: '/',
        outPath: `${lang}/index.html`,
        title: isGu
          ? `અમદાવાદ મેટ્રો રૂટ પ્લાનર, સમય અને ભાડું (${currentYear}) | AhmMetro`
          : `अहमदाबाद मेट्रो रूट प्लानर, समय और किराया (${currentYear}) | AhmMetro`,
        desc: isGu
          ? 'અમદાવાદ અને ગાંધીનગર મેટ્રોના 54 સ્ટેશન, લાઇવ ટ્રેન ટ્રેકિંગ, સમયપત્રક, ટિકિટ ભાડું અને રૂટ પ્લાનર.'
          : 'अहमदाबाद और गांधीनगर मेट्रो के 54 स्टेशन, लाइव ट्रेन ट्रैकिंग, समय-सारणी, टिकट किराया और रूट प्लानर।',
        h1: isGu ? 'અમદાવાદ મેટ્રો — રૂટ, સમય અને ભાડું પ્લાનર' : 'अहमदाबाद मेट्रो — रूट, समय और किराया प्लानर',
      },
      {
        cleanPath: '/routes',
        outPath: `${lang}/routes/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો રૂટ પ્લાનર ${currentYear} | AhmMetro` : `अहमदाबाद मेट्रो रूट प्लानर ${currentYear} | AhmMetro`,
        desc: isGu ? 'અમદાવાદ અને ગાંધીનગર મેટ્રોના તમામ રૂટ, ઇન્ટરચેન્જ અને ટિકિટ ભાડું જુઓ.' : 'अहमदाबाद और गांधीनगर मेट्रो के सभी रूट, इंटरचेंज और किराया देखें।',
        h1: u.routes,
      },
      {
        cleanPath: '/route',
        outPath: `${lang}/route/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો રૂટ ફાઇન્ડર ${currentYear} | AhmMetro` : `अहमदाबाद मेट्रो रूट फाइंडर ${currentYear} | AhmMetro`,
        desc: isGu ? 'અમદાવાદ મેટ્રો રૂટ, મુસાફરીનો સમય અને ભાડું ગણતરી કરો.' : 'अहमदाबाद मेट्रो रूट, यात्रा समय और किराया कैलकुलेट करें।',
        h1: u.routes,
      },
      {
        cleanPath: '/map',
        outPath: `${lang}/map/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો મેપ ${currentYear} — બધી 4 લાઇન | AhmMetro` : `अहमदाबाद मेट्रो मैप ${currentYear} — सभी 4 लाइनें | AhmMetro`,
        desc: isGu ? 'બ્લૂ, રેડ, યેલો અને પર્પલ લાઇનનો સંપૂર્ણ અમદાવાદ મેટ્રો મેપ.' : 'ब्लू, रेड, येलो और पर्पल लाइन का पूरा अहमदाबाद मेट्रो मैप।',
        h1: u.map,
      },
      {
        cleanPath: '/stations',
        outPath: `${lang}/stations/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રોના તમામ 54 સ્ટેશનની યાદી | AhmMetro` : `अहमदाबाद मेट्रो के सभी 54 स्टेशनों की सूची | AhmMetro`,
        desc: isGu ? 'અમદાવાદ અને ગાંધીનગર મેટ્રોના તમામ 54 સ્ટેશન, સમય અને ગેટ માહિતી.' : 'अहमदाबाद और गांधीनगर मेट्रो के सभी 54 स्टेशन, समय और गेट जानकारी।',
        h1: u.stations,
      },
      {
        cleanPath: '/fare',
        outPath: `${lang}/fare/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો ટિકિટ ભાડું અને સ્માર્ટ કાર્ડ ચાર્ટ | AhmMetro` : `अहमदाबाद मेट्रो टिकट किराया और स्मार्ट कार्ड चार्ट | AhmMetro`,
        desc: isGu ? 'અમદાવાદ મેટ્રો ટિકિટ ભાડું ₹5 થી ₹40, સ્માર્ટ કાર્ડ પર 10% છૂટ.' : 'अहमदाबाद मेट्रो टिकट किराया ₹5 से ₹40, स्मार्ट कार्ड पर 10% छूट।',
        h1: u.fare,
      },
      {
        cleanPath: '/fare-chart',
        outPath: `${lang}/fare-chart/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો ભાડા ચાર્ટ ${currentYear} | AhmMetro` : `अहमदाबाद मेट्रो किराया चार्ट ${currentYear} | AhmMetro`,
        desc: isGu ? 'GMRC સત્તાવાર ટિકિટ ભાડું અને સ્માર્ટ કાર્ડ દરો.' : 'GMRC आधिकारिक टिकट किराया और स्मार्ट कार्ड दरें।',
        h1: u.fare,
      },
      {
        cleanPath: '/timings',
        outPath: `${lang}/timings/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો સમયપત્રક — પહેલી અને છેલ્લી ટ્રેન | AhmMetro` : `अहमदाबाद मेट्रो समय-सारणी — पहली और आखिरी ट्रेन | AhmMetro`,
        desc: isGu ? 'બ્લૂ, રેડ, યેલો અને પર્પલ લાઇનના પહેલી અને છેલ્લી મેટ્રોના સમય.' : 'ब्लू, रेड, येलो और पर्पल लाइन की पहली और आखिरी मेट्रो का समय।',
        h1: u.timings,
      },
      {
        cleanPath: '/airport',
        outPath: `${lang}/airport/index.html`,
        title: isGu ? `અમદાવાદ એરપોર્ટ મેટ્રો માર્ગદર્શિકા | AhmMetro` : `अहमदाबाद एयरपोर्ट मेट्रो गाइड | AhmMetro`,
        desc: isGu ? 'અમદાવાદ એરપોર્ટ (SVPIA) જવા માટે નજીકનું મેટ્રો સ્ટેશન કોટેશ્વર રોડ અને મોટેરા.' : 'अहमदाबाद एयरपोर्ट (SVPIA) जाने के लिए नजदीकी मेट्रो स्टेशन कोटेश्वर रोड और मोटेरा।',
        h1: u.airport,
      },
      {
        cleanPath: '/stadium',
        outPath: `${lang}/stadium/index.html`,
        title: isGu ? `નરેન્દ્ર મોદી સ્ટેડિયમ (મોટેરા) મેટ્રો માર્ગદર્શિકા | AhmMetro` : `नरेंद्र मोदी स्टेडियम (मोटेरा) मेट्रो गाइड | AhmMetro`,
        desc: isGu ? 'IPL અને ક્રિકેટ મેચ માટે મોટેરા સ્ટેડિયમ મેટ્રો રૂટ, ભાડું અને રાત્રિ સમય.' : 'IPL और क्रिकेट मैच के लिए मोटेरा स्टेडियम मेट्रो रूट, किराया और देर रात का समय।',
        h1: u.stadium,
      },
      {
        cleanPath: '/gift-city',
        outPath: `${lang}/gift-city/index.html`,
        title: isGu ? `GIFT સિટી અને PDEU મેટ્રો સમયપત્રક | AhmMetro` : `GIFT सिटी और PDEU मेट्रो समय-सारणी | AhmMetro`,
        desc: isGu ? 'GNLU થી GIFT સિટી પર્પલ લાઇન સવાર-સાંજ શિફ્ટ અને ભાડાની વિગત.' : 'GNLU से GIFT सिटी पर्पल लाइन सुबह-शाम शिफ्ट और किराया जानकारी।',
        h1: u.giftCity,
      },
      {
        cleanPath: '/parking',
        outPath: `${lang}/parking/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો પાર્કિંગ સુવિધા અને નિયમો | AhmMetro` : `अहमदाबाद मेट्रो पार्किंग सुविधा और नियम | AhmMetro`,
        desc: isGu ? 'વસ્ત્રાલ ગામ, થલતેજ ગામ, APMC, સાબરમતી અને રાણીપ ખાતે મેટ્રો પાર્કિંગ.' : 'वस्त्राल गाम, थलतेज गाम, APMC, साबरमती और राणिप में मेट्रो पार्किंग।',
        h1: u.parking,
      },
      {
        cleanPath: '/interchange',
        outPath: `${lang}/interchange/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો ઇન્ટરચેન્જ — જૂની હાઇ કોર્ટ, કોટેશ્વર, GNLU | AhmMetro` : `अहमदाबाद मेट्रो इंटरचेंज — ओल्ड हाई कोर्ट, कोटेश्वर, GNLU | AhmMetro`,
        desc: isGu ? 'ઓલ્ડ હાઇ કોર્ટ, કોટેશ્વર રોડ અને GNLU ખાતે મેટ્રો લાઇન કેવી રીતે બદલવી.' : 'ओल्ड हाई कोर्ट, कोटेश्वर रोड और GNLU पर मेट्रो लाइन कैसे बदलें।',
        h1: u.interchange,
      },
      {
        cleanPath: '/live',
        outPath: `${lang}/live/index.html`,
        title: isGu ? `અમદાવાદ મેટ્રો લાઇવ ટ્રેકિંગ અને રનિંગ સ્ટેટસ | AhmMetro` : `अहमदाबाद मेट्रो लाइव ट्रैकिंग और रनिंग स्टेटस | AhmMetro`,
        desc: isGu ? 'અમદાવાદ અને ગાંધીનગર મેટ્રો ટ્રેનની લાઇવ સ્થિતિ, આગામી ટ્રેન અને સમય.' : 'अहमदाबाद और गांधीनगर मेट्रो ट्रेन की लाइव स्थिति, अगली ट्रेन और समय।',
        h1: isGu ? 'અમદાવાદ મેટ્રો લાઇવ ટ્રેકિંગ' : 'अहमदाबाद मेट्रो लाइव ट्रैकिंग',
      },
      {
        cleanPath: '/gandhinagar',
        outPath: `${lang}/gandhinagar/index.html`,
        title: isGu ? `અમદાવાદ થી ગાંધીનગર મેટ્રો રૂટ, સમય અને ભાડું | AhmMetro` : `अहमदाबाद से गांधीनगर मेट्रो रूट, समय और किराया | AhmMetro`,
        desc: isGu ? 'સેક્ટર-1, ઇન્ફોસિટી, સચિવાલય, મહાત્મા મંદિર અને GIFT સિટી મેટ્રો માહિતી.' : 'सेक्टर-1, इंफोसिस, सचिवालय, महात्मा मंदिर और GIFT सिटी मेट्रो गाइड।',
        h1: isGu ? 'અમદાવાદ થી ગાંધીનગર મેટ્રો' : 'अहमदाबाद से गांधीनगर मेट्रो',
      },
    ];

    const stationCardsHtml = Object.values(stationStats)
      .slice(0, 12)
      .map(
        (st) => `<a href="${prefix}/station/${st.slug}" class="route-card">
          <div class="route-card-header">
            <span class="route-dest">${getLocalizedStationName(st, lang)}</span>
            <span class="route-fare">${minsToTime(st.firstTrainWeekday)}</span>
          </div>
          <div class="route-details">
            <span>${st.name}</span>
            <span>•</span>
            <span style="color:#38BDF8;">${u.viewTimings}</span>
          </div>
        </a>`
      )
      .join('\n');

    for (const g of guides) {
      const canonicalUrl = `${BASE_URL}${g.cleanPath === '/' ? `/${lang}` : `${prefix}${g.cleanPath}`}`;
      const bodyContent = `<main class="container">
        <nav class="breadcrumbs" aria-label="Breadcrumb">
          <a href="${prefix || '/'}">${u.home}</a> <span>›</span> <span style="color:#F8FAFC;">${g.h1}</span>
        </nav>
        <section class="hero-card">
          <h1>${g.h1}</h1>
          <p class="hero-desc">${g.desc}</p>
          <div class="hero-actions">
            <a href="${prefix || '/'}${g.cleanPath === '/' ? '' : g.cleanPath}" class="cta-btn"><span>${u.heroPlanBtn}</span><span>→</span></a>
          </div>
        </section>
        <section class="stats-grid">
          <div class="stat-card">
            <div class="stat-label">${u.stations}</div>
            <div class="stat-val">54</div>
            <div class="stat-sub">Blue · Red · Yellow · Purple</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${u.fareRange}</div>
            <div class="stat-val">₹5 – ₹40</div>
            <div class="stat-sub">${u.smartCardDiscount}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">${u.peakFreq}</div>
            <div class="stat-val">5–7 ${u.minsUnit}</div>
            <div class="stat-sub">08:00–11:00 AM · 05:00–08:00 PM</div>
          </div>
        </section>
        <h2 class="section-title">${u.stations}</h2>
        <div class="route-cards-grid">${stationCardsHtml}</div>
      </main>`;

      writeDistOnly(
        g.outPath,
        buildLocalizedHtml({
          lang,
          cleanPath: g.cleanPath,
          title: g.title,
          description: g.desc,
          canonicalUrl,
          jsonLdArray: [
            {
              '@context': 'https://schema.org',
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: u.home, item: `${BASE_URL}/${lang}` },
                { '@type': 'ListItem', position: 2, name: g.h1, item: canonicalUrl },
              ],
            },
          ],
          bodyContent,
          headAssets,
          staticCss,
        })
      );
      localizedCount++;
    }

    // 2) Localized 4 Metro Line Pages
    for (const key of ['blue', 'red', 'green', 'purple']) {
      const line = METRO_LINES[key];
      const canonicalUrl = `${BASE_URL}${prefix}/line/${line.slug}`;
      const localizedLineName = u.lineNames[key];
      const lineStationsList = Object.values(stationStats).filter((st) => st.lines.includes(key));

      const bodyContent = `<main class="container">
        <nav class="breadcrumbs" aria-label="Breadcrumb">
          <a href="${prefix || '/'}">${u.home}</a> <span>›</span>
          <a href="${prefix}/map">${u.map}</a> <span>›</span>
          <span style="color:#F8FAFC;">${localizedLineName}</span>
        </nav>
        <section class="hero-card">
          <h1>${localizedLineName}</h1>
          <p class="hero-desc">${line.terminalA} ↔ ${line.terminalB} • ${line.stationCount} ${u.stations} • ${line.distanceKm} km • ${line.operatingHours}</p>
          <div class="hero-actions">
            <a href="${prefix}/?line=${line.key}" class="cta-btn" style="background:${line.color};"><span>${u.openApp}</span><span>→</span></a>
          </div>
        </section>
        <div class="table-wrapper">
          <table>
            <thead>
              <tr><th>#</th><th>${u.stations}</th><th>English</th><th>${u.timings}</th></tr>
            </thead>
            <tbody>
              ${lineStationsList
                .map(
                  (st, i) => `<tr>
                    <td>${i + 1}</td>
                    <td><a href="${prefix}/station/${st.slug}"><strong>${getLocalizedStationName(st, lang)}</strong></a></td>
                    <td>${st.name}</td>
                    <td><a href="${prefix}/station/${st.slug}">${u.viewTimings}</a></td>
                  </tr>`
                )
                .join('\n')}
            </tbody>
          </table>
        </div>
      </main>`;

      writeDistOnly(
        `${lang}/line/${line.slug}/index.html`,
        buildLocalizedHtml({
          lang,
          cleanPath: `/line/${line.slug}`,
          title: `${localizedLineName} — ${u.stations}, ${u.timings} | AhmMetro`,
          description: `${localizedLineName}: ${line.terminalA} ↔ ${line.terminalB} (${line.stationCount} ${u.stations}, ${line.distanceKm} km). ${line.operatingHours}.`,
          canonicalUrl,
          jsonLdArray: [
            {
              '@context': 'https://schema.org',
              '@type': 'TransitLine',
              name: localizedLineName,
              distance: `${line.distanceKm} km`,
              operatingHours: line.operatingHours,
            },
          ],
          bodyContent,
          headAssets,
          staticCss,
        })
      );
      localizedCount++;
    }

    // 3) All 54 Localized Station Pages
    for (const [id, st] of Object.entries(stationStats)) {
      const localName = getLocalizedStationName(st, lang);
      const canonicalUrl = `${BASE_URL}${prefix}/station/${st.slug}`;
      const facts = STATION_FACTS[id];
      const topTargets = routeList
        .filter((r) => r.fromId === id && (r.isHighDemand || highDemandOriginList.includes(r.toId)))
        .sort((a, b) => (a.priorityRank ?? 9999) - (b.priorityRank ?? 9999))
        .slice(0, 8);

      const title = isGu
        ? `${localName} (${st.name}) મેટ્રો સ્ટેશન સમય, પહેલી-છેલ્લી ટ્રેન અને ભાડું | અમદાવાદ મેટ્રો`
        : `${localName} (${st.name}) मेट्रो स्टेशन समय, पहली-आखिरी ट्रेन और किराया | अहमदाबाद मेट्रो`;
      const description = isGu
        ? `${localName} (${st.name}) મેટ્રો સ્ટેશનની માહિતી: પહેલી મેટ્રો ${minsToTime(st.firstTrainWeekday)}, છેલ્લી મેટ્રો ${minsToTime(st.lastTrainWeekday)}, ગેટ અને ટિકિટ ભાડું.`
        : `${localName} (${st.name}) मेट्रो स्टेशन की जानकारी: पहली ट्रेन ${minsToTime(st.firstTrainWeekday)}, आखिरी ट्रेन ${minsToTime(st.lastTrainWeekday)}, गेट और किराया।`;

      const faqQ1 = isGu ? `${localName} મેટ્રો સ્ટેશનથી પહેલી અને છેલ્લી ટ્રેન ક્યારે છે?` : `${localName} मेट्रो स्टेशन से पहली और आखिरी ट्रेन कब है?`;
      const faqA1 = isGu
        ? `સોમવાર થી શનિવાર પહેલી મેટ્રો ${minsToTime(st.firstTrainWeekday)} અને છેલ્લી મેટ્રો ${minsToTime(st.lastTrainWeekday)} વાગ્યે ઉપડે છે. રવિવારે સમય ${minsToTime(st.firstTrainSunday)} થી ${minsToTime(st.lastTrainSunday)} છે.`
        : `सोमवार से शनिवार पहली मेट्रो ${minsToTime(st.firstTrainWeekday)} और आखिरी मेट्रो ${minsToTime(st.lastTrainWeekday)} बजे चलती है। रविवार को समय ${minsToTime(st.firstTrainSunday)} से ${minsToTime(st.lastTrainSunday)} है।`;

      const bodyContent = `<main class="container">
        <nav class="breadcrumbs" aria-label="Breadcrumb">
          <a href="${prefix || '/'}">${u.home}</a> <span>›</span>
          <a href="${prefix}/stations">${u.stations}</a> <span>›</span>
          <span style="color:#F8FAFC;">${localName}</span>
        </nav>
        <section class="hero-card">
          <h1>${localName} (${st.name})</h1>
          <p class="hero-desc">${description}</p>
          <div class="hero-actions">
            <a href="${prefix}/?station=${id}" class="cta-btn"><span>${u.openApp}</span><span>→</span></a>
            <a href="${prefix}/fare" class="cta-btn" style="background:#1E293B;color:#F8FAFC;"><span>${u.fare}</span></a>
          </div>
        </section>
        <section class="stats-grid">
          <div class="stat-card"><div class="stat-label">${u.firstTrain}</div><div class="stat-val">${minsToTime(st.firstTrainWeekday)}</div><div class="stat-sub">${u.sunday}: ${minsToTime(st.firstTrainSunday)}</div></div>
          <div class="stat-card"><div class="stat-label">${u.lastTrain}</div><div class="stat-val">${minsToTime(st.lastTrainWeekday)}</div><div class="stat-sub">${u.sunday}: ${minsToTime(st.lastTrainSunday)}</div></div>
          <div class="stat-card"><div class="stat-label">${u.fareRange}</div><div class="stat-val">₹5 – ₹40</div><div class="stat-sub">${u.smartCardDiscount}</div></div>
        </section>
        ${facts ? `<div class="hero-card" style="padding:1.25rem 1.5rem;">
          <h2 class="section-title" style="margin-top:0;">${u.gatesTitle}</h2>
          <p style="color:#CBD5E1;font-size:0.95rem;margin-bottom:0.5rem;">${facts.gates.join(' · ')}</p>
          <p style="color:#94A3B8;font-size:0.88rem;">${facts.landmarks}${facts.parking ? ` · ${facts.parking}` : ''}</p>
        </div>` : ''}
        ${topTargets.length ? `<h2 class="section-title">${localName} ${u.popularRoutesFrom}</h2>
        <div class="route-cards-grid">
          ${topTargets
            .map((r) => {
              const destLocal = getLocalizedStationName(stations[r.toId], lang);
              return `<a href="${prefix}/route/${r.routeSlug}" class="route-card">
                <div class="route-card-header"><span class="route-dest">→ ${destLocal}</span><span class="route-fare">₹${r.fare}</span></div>
                <div class="route-details"><span>~${r.travelTimeMins} ${u.minsUnit}</span><span>•</span><span>${r.stopsCount} ${u.stopsUnit}</span><span>•</span><span style="color:#38BDF8;">${u.viewRoute}</span></div>
              </a>`;
            })
            .join('\n')}
        </div>` : ''}
        <h2 class="section-title">${u.faqTitle}</h2>
        <div class="faq-list">
          <details class="faq-card" open><summary>${faqQ1}</summary><div class="faq-body">${faqA1}</div></details>
        </div>
      </main>`;

      writeDistOnly(
        `${lang}/station/${st.slug}/index.html`,
        buildLocalizedHtml({
          lang,
          cleanPath: `/station/${st.slug}`,
          title,
          description,
          canonicalUrl,
          jsonLdArray: [
            {
              '@context': 'https://schema.org',
              '@type': 'TransitStop',
              name: `${localName} (${st.name}) Metro Station`,
              geo: { '@type': 'GeoCoordinates', latitude: st.coordinates[0], longitude: st.coordinates[1] },
            },
            {
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: [{ '@type': 'Question', name: faqQ1, acceptedAnswer: { '@type': 'Answer', text: faqA1 } }],
            },
          ],
          bodyContent,
          headAssets,
          staticCss,
        })
      );
      localizedCount++;
    }

    // 4) Localized High-Demand Commuter Routes (/gu/route/... & /hi/route/...)
    for (const r of routeList) {
      if (!r.isHighDemand) continue;
      const fromLocal = getLocalizedStationName(stations[r.fromId], lang);
      const toLocal = getLocalizedStationName(stations[r.toId], lang);
      const canonicalUrl = `${BASE_URL}${prefix}/route/${r.routeSlug}`;

      const title = isGu
        ? `${fromLocal} થી ${toLocal} મેટ્રો રૂટ, ભાડું અને સમય | અમદાવાદ મેટ્રો`
        : `${fromLocal} से ${toLocal} मेट्रो रूट, किराया और समय | अहमदाबाद मेट्रो`;
      const description = isGu
        ? `${fromLocal} (${r.fromName}) થી ${toLocal} (${r.toName}) અમદાવાદ મેટ્રો ભાડું ₹${r.fare} (સ્માર્ટ કાર્ડ ₹${r.discountFare}), સમય ~${r.travelTimeMins} મિનિટ, ${r.stopsCount} સ્ટોપ.`
        : `${fromLocal} (${r.fromName}) से ${toLocal} (${r.toName}) अहमदाबाद मेट्रो किराया ₹${r.fare} (स्मार्ट कार्ड ₹${r.discountFare}), समय ~${r.travelTimeMins} मिनट, ${r.stopsCount} स्टॉप।`;

      const timelineHtml = r.pathStationIds
        .map((stId, idx) => {
          const stObj = stations[stId];
          if (!stObj) return '';
          const nameLocal = getLocalizedStationName(stObj, lang);
          return `<div class="timeline-item ${idx === 0 ? 'origin active' : idx === r.pathStationIds.length - 1 ? 'dest' : 'active'}">
            <div class="timeline-dot">${idx + 1}</div>
            <div class="timeline-content">
              <div class="timeline-name"><a href="${prefix}/station/${stationToSlug(stId)}">${nameLocal}</a> <span style="color:#94A3B8;font-size:0.82rem;">(${stObj.name})</span></div>
            </div>
          </div>`;
        })
        .join('\n');

      const bodyContent = `<main class="container">
        <nav class="breadcrumbs" aria-label="Breadcrumb">
          <a href="${prefix || '/'}">${u.home}</a> <span>›</span>
          <a href="${prefix}/routes">${u.routes}</a> <span>›</span>
          <span style="color:#F8FAFC;">${fromLocal} → ${toLocal}</span>
        </nav>
        <section class="hero-card">
          <h1>${fromLocal} → ${toLocal}</h1>
          <p class="hero-desc">${description}</p>
          <div class="hero-actions">
            <a href="${prefix}/?from=${r.fromId}&to=${r.toId}" class="cta-btn"><span>${u.heroPlanBtn}</span><span>→</span></a>
            <a href="${prefix}/route/${routeToSlug(r.toId, r.fromId)}" class="cta-btn" style="background:#1E293B;color:#F8FAFC;"><span>${toLocal} → ${fromLocal}</span></a>
          </div>
        </section>
        <section class="stats-grid">
          <div class="stat-card"><div class="stat-label">${u.tokenFare}</div><div class="stat-val">₹${r.fare}</div></div>
          <div class="stat-card"><div class="stat-label">${u.smartCardFare}</div><div class="stat-val" style="color:#4ADE80;">₹${r.discountFare}</div></div>
          <div class="stat-card"><div class="stat-label">${u.travelTime}</div><div class="stat-val">~${r.travelTimeMins} ${u.minsUnit}</div><div class="stat-sub">${r.stopsCount} ${u.stopsUnit} • ~${r.distanceKm} km</div></div>
          <div class="stat-card"><div class="stat-label">${u.interchangeReq}</div><div class="stat-val" style="font-size:1.1rem;">${r.interchange || u.directTrain}</div></div>
        </section>
        <h2 class="section-title">${u.routeTimelineTitle} (${r.stopsCount} ${u.stopsUnit})</h2>
        <div class="stations-timeline">${timelineHtml}</div>
      </main>`;

      writeDistOnly(
        `${lang}/route/${r.routeSlug}/index.html`,
        buildLocalizedHtml({
          lang,
          cleanPath: `/route/${r.routeSlug}`,
          title,
          description,
          canonicalUrl,
          jsonLdArray: [
            {
              '@context': 'https://schema.org',
              '@type': 'WebPage',
              url: canonicalUrl,
              name: title,
              description,
              inLanguage: isGu ? 'gu-IN' : 'hi-IN',
              dateModified: new Date().toISOString(),
            },
            {
              '@context': 'https://schema.org',
              '@type': 'TrainTrip',
              name: `${fromLocal} to ${toLocal}`,
              departureStation: { '@type': 'TrainStation', name: `${fromLocal} (${r.fromName})` },
              arrivalStation: { '@type': 'TrainStation', name: `${toLocal} (${r.toName})` },
              offers: { '@type': 'Offer', price: r.fare, priceCurrency: 'INR' },
            },
          ],
          bodyContent,
          headAssets,
          staticCss,
        })
      );
      localizedCount++;
    }
  }

  console.log(`Generated /stadium, /gift-city, and ${localizedCount} Gujarati/Hindi localized pages successfully.`);
}
