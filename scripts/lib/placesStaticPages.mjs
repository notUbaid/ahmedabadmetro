import { stations } from '../../src/data/metroData.ts';
import { STATION_FACTS } from '../../src/data/stationFacts.ts';
import { getPlaceLabel } from '../../src/data/popularPlaces.ts';
import {
  getAllEnrichedLandmarks,
  buildLandmarkSeoMeta,
  getLandmarksNearStation,
} from '../../src/lib/landmarkUtils.ts';
import { METRO_LINES, routeToSlug, stationToSlug } from '../../src/lib/seoRoutes.ts';
import { minsToTime, computeRouteDetails } from './routeMetrics.mjs';

const BASE_URL = 'https://www.ahmedabadmetro.site';
const HUB_ORIGINS = [
  'kalupur',
  'old_high_court',
  'thaltej',
  'paldi',
  'apmc',
  'motera_stadium',
  'sabarmati',
  'sector_1',
];

function wrapHtml({
  lang = 'en',
  cleanPath,
  title,
  description,
  canonicalUrl,
  jsonLdArray,
  headerHtml,
  bodyContent,
  footerHtml,
  headAssets,
  staticCss,
  includeLocalizedAlternates = false,
}) {
  const jsonLdScripts = jsonLdArray
    .map((obj) => `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n</script>`)
    .join('\n    ');

  const hreflangs = includeLocalizedAlternates
    ? `<link rel="alternate" hreflang="en-IN" href="${BASE_URL}${cleanPath}" />
    <link rel="alternate" hreflang="gu-IN" href="${BASE_URL}/gu${cleanPath}" />
    <link rel="alternate" hreflang="hi-IN" href="${BASE_URL}/hi${cleanPath}" />
    <link rel="alternate" hreflang="x-default" href="${BASE_URL}${cleanPath}" />`
    : `<link rel="alternate" hreflang="en-IN" href="${canonicalUrl}" />
    <link rel="alternate" hreflang="x-default" href="${canonicalUrl}" />`;

  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <script>
      try {
        var savedTheme = localStorage.getItem('theme');
        if (savedTheme === 'dark' || (!savedTheme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
          document.documentElement.classList.add('dark');
        }
      } catch (e) {}
    </script>
    <title>${title}</title>
    <meta name="title" content="${title}" />
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${canonicalUrl}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="google-play-app" content="app-id=ahmedabadmetro.site" />
    <link rel="alternate" href="android-app://ahmedabadmetro.site/https/www.ahmedabadmetro.site/" />
    ${hreflangs}
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${BASE_URL}/og-image.png" />
    <meta property="og:site_name" content="AhmMetro" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${canonicalUrl}" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${BASE_URL}/og-image.png" />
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
 * Generates /places, /gu/places, /hi/places directory pages and 94 /near/<place-slug> landmark pages
 * covering nearest operational metro stations, walk/auto last-mile time, exit gates, and hub fares.
 */
export function generatePlacesAndLandmarkPages({
  currentYear,
  stationStats,
  directPairs,
  headAssets,
  staticCss,
  writeDistOnly,
  writePublicAndDist,
}) {
  const landmarks = getAllEnrichedLandmarks();
  let nearCount = 0;

  // 1. /places Directory (EN -> public & dist; GU/HI -> dist)
  const dirTitleEn = `Places Near Ahmedabad Metro (${landmarks.length}+ Landmarks & Nearest Stations) | AhmMetro`;
  const dirDescEn = `Find the closest Ahmedabad & Gandhinagar Metro station to ${landmarks.length}+ famous malls, hospitals, colleges, temples, lakes, and transport hubs with live fares and distance.`;

  const itemListSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Places Near Ahmedabad Metro Stations',
    numberOfItems: landmarks.length,
    itemListElement: landmarks.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: `${item.place.n} (Nearest Metro: ${item.primary.station.name}, ${item.primary.distanceKm} km)`,
      url: `${BASE_URL}/near/${item.slug}`,
    })),
  };

  const enDirCards = landmarks
    .map(
      (item) => `<a href="/near/${item.slug}" class="route-card">
        <div class="route-card-header">
          <span class="route-dest">${item.place.n}</span>
          <span class="route-fare">${item.primary.distanceKm} km</span>
        </div>
        <div class="route-details">
          <span>${item.categoryLabel}</span>
          <span>•</span>
          <span style="color:#38BDF8;">${item.primary.station.name} →</span>
        </div>
      </a>`
    )
    .join('\n');

  const enDirBody = `<main class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>›</span> <span style="color:#F8FAFC;">Places Near Metro</span>
    </nav>
    <section class="hero-card">
      <div class="badge-list">
        <span class="badge" style="background:#0066CC20;color:#38BDF8;border:1px solid #0066CC50;">${landmarks.length} Iconic Landmarks</span>
        <span class="badge badge-gray">Ahmedabad &amp; Gandhinagar</span>
      </div>
      <h1>Places Near Ahmedabad &amp; Gandhinagar Metro (${currentYear})</h1>
      <p class="hero-desc">${dirDescEn}</p>
      <div class="hero-actions">
        <a href="/routes" class="cta-btn"><span>Plan Any Metro Route</span><span>→</span></a>
      </div>
    </section>
    <h2 class="section-title">All Landmarks, Colleges, Hospitals &amp; Transport Hubs</h2>
    <div class="route-cards-grid">${enDirCards}</div>
  </main>`;

  writePublicAndDist(
    'places/index.html',
    wrapHtml({
      lang: 'en',
      cleanPath: '/places',
      title: dirTitleEn,
      description: dirDescEn,
      canonicalUrl: `${BASE_URL}/places`,
      jsonLdArray: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Places Near Metro', item: `${BASE_URL}/places` },
          ],
        },
        itemListSchema,
      ],
      headerHtml: headAssets.renderEnHeader(),
      bodyContent: enDirBody,
      footerHtml: headAssets.renderEnFooter(),
      headAssets,
      staticCss,
      includeLocalizedAlternates: true,
    })
  );

  for (const lang of ['gu', 'hi']) {
    const isGu = lang === 'gu';
    const prefix = `/${lang}`;
    const title = isGu
      ? `અમદાવાદ અને ગાંધીનગર મેટ્રો નજીકના સ્થળો — નજીકનું સ્ટેશન અને ભાડું | AhmMetro`
      : `अहमदाबाद और गांधीनगर मेट्रो के नजदीकी प्रमुख स्थान — स्टेशन और किराया | AhmMetro`;
    const desc = isGu
      ? `અમદાવાદ અને ગાંધીનગરના ${landmarks.length}+ મંદિર, મોલ, હોસ્પિટલ, કોલેજ અને પરિવહન કેન્દ્રો માટે નજીકનું મેટ્રો સ્ટેશન અને ભાડું.`
      : `अहमदाबाद और गांधीनगर के ${landmarks.length}+ मंदिर, मॉल, अस्पताल, कॉलेज और बस/रेलवे हब के लिए सबसे नजदीकी मेट्रो स्टेशन और किराया।`;
    const h1 = isGu ? 'મેટ્રો નજીકના મુખ્ય સ્થળો' : 'मेट्रो के नजदीकी प्रमुख स्थान';

    const cards = landmarks
      .map(
        (item) => `<a href="${prefix}/near/${item.slug}" class="route-card">
          <div class="route-card-header">
            <span class="route-dest">${item.place.n}</span>
            <span class="route-fare">${item.primary.distanceKm} km</span>
          </div>
          <div class="route-details">
            <span>${getPlaceLabel(item.place.t, lang)}</span>
            <span>•</span>
            <span style="color:#38BDF8;">${isGu ? item.primary.station.nameGu || item.primary.station.name : item.primary.station.nameHi || item.primary.station.name} →</span>
          </div>
        </a>`
      )
      .join('\n');

    writeDistOnly(
      `${lang}/places/index.html`,
      wrapHtml({
        lang,
        cleanPath: '/places',
        title,
        description: desc,
        canonicalUrl: `${BASE_URL}${prefix}/places`,
        jsonLdArray: [
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: isGu ? 'હોમ' : 'होम', item: `${BASE_URL}${prefix}` },
              { '@type': 'ListItem', position: 2, name: h1, item: `${BASE_URL}${prefix}/places` },
            ],
          },
        ],
        headerHtml: headAssets.renderEnHeader(),
        bodyContent: `<main class="container">
          <section class="hero-card">
            <h1>${h1}</h1>
            <p class="hero-desc">${desc}</p>
          </section>
          <div class="route-cards-grid">${cards}</div>
        </main>`,
        footerHtml: headAssets.renderEnFooter(),
        headAssets,
        staticCss,
        includeLocalizedAlternates: true,
      })
    );
  }

  // 2. All /near/<place-slug>/index.html pages -> dist/
  for (const lm of landmarks) {
    const seoMeta = buildLandmarkSeoMeta(lm);
    const canonicalUrl = `${BASE_URL}/near/${lm.slug}`;
    const st = lm.primary.station;
    const stStat = stationStats[st.id];
    const facts = STATION_FACTS[st.id];
    const modeSummary =
      lm.primary.lastMileMode === 'walk'
        ? `~${lm.primary.lastMileMins} min walk`
        : `~${lm.primary.lastMileMins} min by auto/cab`;

    const hubRows = HUB_ORIGINS.filter((origId) => origId !== st.id)
      .map((origId) => {
        const r = computeRouteDetails(origId, st.id, stationStats, directPairs);
        return `<tr>
          <td><a href="/route/${r.routeSlug}"><strong>${r.fromName} → ${st.name}</strong></a></td>
          <td>~${r.travelTimeMins} mins (${r.stopsCount} stops)</td>
          <td>${r.interchange || 'Direct'}</td>
          <td><strong>₹${r.fare}</strong> (₹${r.discountFare} Card)</td>
          <td><a href="/route/${r.routeSlug}">View Route →</a></td>
        </tr>`;
      })
      .join('\n');

    const siblings = getLandmarksNearStation(st.id, 6).filter((item) => item.slug !== lm.slug);
    const siblingsHtml = siblings
      .map(
        (item) => `<a href="/near/${item.slug}" class="route-card" style="padding:0.9rem 1.1rem;">
          <div class="route-card-header" style="margin-bottom:0;"><span class="route-dest" style="font-size:0.95rem;">${item.place.n}</span><span style="color:#38BDF8;font-size:0.85rem;">${item.primary.distanceKm} km →</span></div>
        </a>`
      )
      .join('\n');

    const firstWk = stStat ? minsToTime(stStat.firstTrainWeekday || 380) : '06:20 AM';
    const lastWk = stStat ? minsToTime(stStat.lastTrainWeekday || 1320) : '10:00 PM';
    const firstSun = stStat ? minsToTime(stStat.firstTrainSunday || 420) : '07:00 AM';
    const lastSun = stStat ? minsToTime(stStat.lastTrainSunday || 1300) : '10:00 PM';

    const placeSchema = {
      '@context': 'https://schema.org',
      '@type': 'Place',
      name: lm.place.n,
      geo: {
        '@type': 'GeoCoordinates',
        latitude: lm.place.c[0],
        longitude: lm.place.c[1],
      },
    };

    const faqSchema = {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: `Which is the nearest metro station to ${lm.place.n}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `The closest operational metro station to ${lm.place.n} is ${st.name} Metro Station (${lm.primary.distanceKm} km away, ${modeSummary}). Check live routes and fares on AhmMetro (${canonicalUrl}).`,
          },
        },
        {
          '@type': 'Question',
          name: `What are the first and last metro timings at ${st.name} for visiting ${lm.place.n}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `Trains from ${st.name} operate from ${firstWk} to ${lastWk} on weekdays (Mon–Sat) and ${firstSun} to ${lastSun} on Sundays.`,
          },
        },
        ...(lm.secondary
          ? [
              {
                '@type': 'Question',
                name: `What is the alternative nearby metro station for ${lm.place.n}?`,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: `${lm.secondary.station.name} Metro Station is also nearby at ${lm.secondary.distanceKm} km (~${lm.secondary.lastMileMins} min travel time).`,
                },
              },
            ]
          : []),
      ],
    };

    const breadcrumbSchema = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Places Near Metro', item: `${BASE_URL}/places` },
        { '@type': 'ListItem', position: 3, name: lm.place.n, item: canonicalUrl },
      ],
    };

    const lineNamesStr = st.lines
      .map((k) => METRO_LINES[k]?.name.split('(')[0].trim() || k)
      .join(' & ');

    const bodyContent = `<main class="container">
      <nav class="breadcrumbs" aria-label="Breadcrumb">
        <a href="/">Home</a> <span>›</span>
        <a href="/places">Places Near Metro</a> <span>›</span>
        <span style="color:#F8FAFC;">${lm.place.n}</span>
      </nav>

      <section class="hero-card">
        <div class="badge-list">
          <span class="badge" style="background:#0066CC20;color:#38BDF8;border:1px solid #0066CC50;">${lm.categoryLabel}</span>
          <span class="badge" style="background:#14532D;color:#86EFAC;border:1px solid #22C55E;">${lineNamesStr}</span>
          <span class="badge badge-gray">${lm.primary.distanceKm} km · ${modeSummary}</span>
        </div>
        <h1>${seoMeta.h1}</h1>
        <p class="hero-desc" data-speakable="true">
          The nearest metro station to <strong>${lm.place.n}</strong> is <a href="/station/${stationToSlug(st.id)}"><strong>${st.name} Metro Station</strong></a> (${lm.primary.distanceKm} km away, ${modeSummary}).
          ${lm.secondary ? `Alternative station nearby: <a href="/station/${stationToSlug(lm.secondary.station.id)}">${lm.secondary.station.name}</a> (${lm.secondary.distanceKm} km).` : ''}
          Mon–Sat trains run ${firstWk} to ${lastWk} (Sunday: ${firstSun} – ${lastSun}).
        </p>
        <div class="hero-actions">
          <a href="/?station=${st.id}" class="cta-btn"><span>Open ${st.name} on Live Map</span><span>→</span></a>
          <a href="/station/${stationToSlug(st.id)}" class="cta-btn" style="background:#1E293B;color:#F8FAFC;"><span>${st.name} Timings &amp; Gates</span></a>
        </div>
      </section>

      <section class="stats-grid">
        <div class="stat-card">
          <div class="stat-label">Closest Metro Station</div>
          <div class="stat-val" style="font-size:1.25rem;"><a href="/station/${stationToSlug(st.id)}">${st.name}</a></div>
          <div class="stat-sub">${lm.primary.distanceKm} km (${modeSummary})</div>
        </div>
        ${
          lm.secondary
            ? `<div class="stat-card">
          <div class="stat-label">2nd Closest Station</div>
          <div class="stat-val" style="font-size:1.25rem;"><a href="/station/${stationToSlug(lm.secondary.station.id)}">${lm.secondary.station.name}</a></div>
          <div class="stat-sub">${lm.secondary.distanceKm} km (~${lm.secondary.lastMileMins} min)</div>
        </div>`
            : ''
        }
        <div class="stat-card">
          <div class="stat-label">First &amp; Last Train</div>
          <div class="stat-val" style="font-size:1.15rem;">${firstWk} – ${lastWk}</div>
          <div class="stat-sub">Sunday: ${firstSun} – ${lastSun}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Smart Card Fare</div>
          <div class="stat-val">₹5 – ₹40</div>
          <div class="stat-sub">10% discount on every ride</div>
        </div>
      </section>

      ${
        facts
          ? `<div style="background: rgba(30, 41, 59, 0.5); border: 1px solid var(--border-color); border-radius: 12px; padding: 1.25rem 1.5rem; margin-bottom: 2rem;">
        <h2 style="font-weight:700;color:#38BDF8;font-size:1.05rem;margin-bottom:0.5rem;">${st.name} Gates, Parking &amp; Last-Mile Access</h2>
        <p style="color:#E2E8F0;font-size:0.92rem;line-height:1.6;">${facts.gates.join(' · ')}</p>
        <p style="color:#94A3B8;font-size:0.86rem;margin-top:0.4rem;"><strong>Landmarks:</strong> ${facts.landmarks}${facts.parking ? ` · <strong>Parking:</strong> ${facts.parking}` : ''}</p>
      </div>`
          : ''
      }

      <h2 class="section-title">How to Reach ${lm.place.n} From Key Hubs</h2>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Origin → ${st.name}</th>
              <th>Metro Duration</th>
              <th>Transfer</th>
              <th>Official Fare</th>
              <th>Live Route</th>
            </tr>
          </thead>
          <tbody>${hubRows}</tbody>
        </table>
      </div>

      ${
        siblingsHtml
          ? `<h2 class="section-title">More Places Near ${st.name}</h2>
      <div class="route-cards-grid">${siblingsHtml}</div>`
          : ''
      }

      <h2 class="section-title">Frequently Asked Questions</h2>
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

    writeDistOnly(
      `near/${lm.slug}/index.html`,
      wrapHtml({
        lang: 'en',
        cleanPath: `/near/${lm.slug}`,
        title: seoMeta.title,
        description: seoMeta.description,
        canonicalUrl,
        jsonLdArray: [placeSchema, breadcrumbSchema, faqSchema],
        headerHtml: headAssets.renderEnHeader(),
        bodyContent,
        footerHtml: headAssets.renderEnFooter(),
        headAssets,
        staticCss,
        includeLocalizedAlternates: false,
      })
    );
    nearCount++;
  }

  console.log(`Generated /places (EN/GU/HI) and ${nearCount} /near/<landmark> SEO pages successfully.`);
}
