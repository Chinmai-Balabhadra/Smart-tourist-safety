# Step 7.4 — Authoritative Knowledge Base Collection

Collected **10 verified, text-extractable English PDFs** from official Indian public institutions:

1. `ndma-earthquake-guidelines` — *Simplified Guidelines on Earthquake Safety* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/Simplified_Guidelines_for_earthquake.pdf`, 128 pages)
2. `ndma-flood-guidelines` — *National Disaster Management Guidelines: Management of Floods* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/flood.pdf`, 168 pages)
3. `ndma-landslide-avalanche-guidelines` — *National Disaster Management Guidelines: Management of Landslides and Snow Avalanches* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/landslidessnowavalanches.pdf`, 190 pages)
4. `ndma-cooling-centre-heatwave` — *Guidelines on Cooling Centres and Heatwave Preparedness* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/Cooling_Centre_Guidelines.pdf`, 42 pages)
5. `ndma-cold-wave-frost-guidelines` — *National Guidelines on Cold Wave and Frost* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/Guidelines-on-Cold-Wave-and-Frost.pdf`, 72 pages)
6. `ndma-thunderstorm-lightning-guidelines` — *Guidelines on Thunderstorm, Lightning, Squall, Dust/Hailstorm and Strong Winds* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/Guidelines-on-TSL-HSW.pdf`, 58 pages)
7. `ndma-boat-safety-guidelines` — *National Guidelines on Boat Safety (Water Transport & Tourism)* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/boatsafetyguidelines17.pdf`, 100 pages)
8. `ndma-glof-himalayan-hazards` — *Summary for Policy Makers: Management of Glacial Lake Outburst Floods (GLOFs)* (NDMA, `https://ndma.gov.in/sites/default/files/PDF/Guidelines/Summary-for-Policy-Makers-on-Guidelines-on-Management-of-GLOFs.pdf`, 27 pages)
9. `ircs-indian-first-aid-manual` — *Indian First Aid Manual (IFAM)* (Indian Red Cross Society, `https://ircsstoragedev.blob.core.windows.net/wordpresswebsite/2024/03/FA-manual.pdf`, 346 pages)
10. `imd-weather-health-advisory` — *Climate and Health / Extreme Weather Advisory* (IMD Pune, `https://imdpune.gov.in/caui/health.pdf`, 7 pages)

**Retrieval Limitations Recorded:**
- `https://112.gov.in/` failed TLS verification (`CERTIFICATE_VERIFY_FAILED: self-signed certificate`); SSL verification was not disabled, and verified `112` helpline guidance is enforced via safety guardrails.
- `https://www.tourism.gov.in/` returned HTTP `403 Forbidden`; access restrictions were respected.
- `ndma.gov.in/sites/default/files/PDF/Guidelines/heatwaveguidelines.pdf` (62 pages, 62 extracted chars) was confirmed image-only/scanned; `Cooling_Centre_Guidelines.pdf` and IMD `health.pdf` were used instead.
