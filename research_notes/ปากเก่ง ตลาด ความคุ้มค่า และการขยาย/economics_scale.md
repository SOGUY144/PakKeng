# PakKeng (ปากเก่ง): unit economics, funding options and scale for a low-cost home cleft-speech practice kit (Thailand first, then Southeast Asia and global)

Research date: 28 November 2026. "Fetched" means the page was opened and read on that date. "Search snippet" means the figure came from a search-result summary and the page itself was not opened, so treat it as lower confidence. Everything labelled **Estimate**, **Assumption** or **Inference** is my own arithmetic or reasoning, not a sourced fact.

Updates to the items you said were already known:
- **INMP441 at US$2–5 abroad:** a Thai shop sells it for 45 THB (details in Q1).
- **Nasometer II at about 1,002,400 INR in India:** I found no newer price.
- **3.4% speech sound disorder in Australian 4-year-olds:** outside this scope, so I did not look for an update.
- **Cleft in about 1 in 700 births:** pooled studies give 0.45 to 1.38 per 1,000 births worldwide, and Thai studies give 1.0 to 2.7 per 1,000 (details in Q5).

---

## Q1. Thai retail prices (THB) for a kit bill of materials: ESP32 dev board, INMP441 module, plastic or 3D-printed parts, cable and USB power

### Takeaway
Thai maker shops sell everything the kit needs for about 400–580 THB at single-unit retail prices (Nov 2026). That covers one ESP32 board (170 THB), two INMP441 modules (45 THB each), a 5 V USB adapter and cable (about 140 THB), and printed plastic (roughly 75–175 THB of PLA). Distributors such as RS and Newegg charge 4 to 11 times more for the same boards, so the choice of supplier matters more than the choice of parts.

### Cited Findings
- **ESP32 board, Thai maker shop (fetched 28 Nov 2026):** ArduinoAll (allnewstep.com) lists the ESP32 DOIT DEVKIT V1 (ESP-WROOM-32, CP2102, 3.7–12 V input) at **170.00 THB**, in stock ("พร้อมส่ง"). Shipping is extra and the page shows no quantity discount. — [ArduinoAll ESP32 DOIT DEVKIT V1](https://www.allnewstep.com/product/3787/esp32-doit-esp32-devkit-v1-esp-32s-nodemcu-esp-wroom-32-wi-fi-and-bluetooth-dual-core-esp-32-esp-32s-2)
- **Other ArduinoAll ESP32 boards (search snippet, Nov 2026):** about 170–175 THB each; the USB-C and 38-pin variants are separate listings. — [ArduinoAll ESP32 tag page](https://www.allnewstep.com/product/tag/esp32)
- **INMP441, Thai maker shop (fetched 28 Nov 2026):** ArduinoAll lists the pre-soldered INMP441 (product code A4742) at **45.00 THB**, in stock, shipping extra. Orders go by EMS or Best Express, and EMS takes 1–2 days after dispatch. — [ArduinoAll INMP441 (pre-soldered)](https://www.allnewstep.com/product/4864/inmp441-%E0%B9%82%E0%B8%A1%E0%B8%94%E0%B8%B9%E0%B8%A5%E0%B9%84%E0%B8%A1%E0%B9%82%E0%B8%84%E0%B8%A3%E0%B9%82%E0%B8%9F%E0%B8%99%E0%B8%A3%E0%B8%AD%E0%B8%9A%E0%B8%97%E0%B8%B4%E0%B8%A8%E0%B8%97%E0%B8%B2%E0%B8%87-omnidirectional-microphone-module-i2s-interface-mems-%E0%B9%81%E0%B8%9A%E0%B8%9A%E0%B8%9A%E0%B8%B1%E0%B8%94%E0%B8%81%E0%B8%A3%E0%B8%B5%E0%B8%82%E0%B8%B2%E0%B9%81%E0%B8%A5%E0%B9%89%E0%B8%A7)
- **INMP441 at Cybertice (search snippet, not verified):** Cybertice also sells the module. A search summary put Thai storefront prices at roughly 45–95 THB, but the Cybertice page itself failed to load. — [Cybertice INMP441](https://www.cybertice.com/product/4718/inmp441-%E0%B9%82%E0%B8%A1%E0%B8%94%E0%B8%B9%E0%B8%A5%E0%B9%84%E0%B8%A1%E0%B9%82%E0%B8%84%E0%B8%A3%E0%B9%82%E0%B8%9F%E0%B8%99%E0%B8%A3%E0%B8%AD%E0%B8%9A%E0%B8%97%E0%B8%B4%E0%B8%A8%E0%B8%97%E0%B8%B2%E0%B8%87-omnidirectional-microphone-module-i2s-interface-mems)
- **INMP441, imported (search snippet, Nov 2026):** Newegg Thailand lists it at about **507 THB** including VAT, shipped from Hong Kong in 7–9 days. — [Newegg TH INMP441](https://www.newegg.com/global/th-en/p/2S7-09HN-015C5)
- **ESP32 board at a distributor (search snippet, Nov 2026):** RS Thailand lists the Seeit ESP32-DEV-30P (ESP32-WROOM-32) at **THB 702.98 before VAT (about 752 THB with VAT)**, and stock information was unavailable. — [RS Thailand ESP32-DEV-30P](https://th.rs-online.com/web/p/microcontroller-development-tools/2863990)
- **ESP32 boards on Newegg Thailand (search snippet, Nov 2026):** an ESP-WROOM-32 micro-USB board was listed at about **923 THB** with VAT, shipped from Hong Kong in 10–17 days. Other ESP32 variants were listed at about 1,572–1,780 THB. — [Newegg TH ESP32 listing](https://www.newegg.com/global/th-en/p/2S7-08SH-00DV0)
- **USB power adapters at Cybertice (search snippet, Nov 2026):**
  - 5 V 2 A adapter with a USB output: **95 THB**
  - 5 V 2 A with micro-USB plug: **140 THB**
  - 5 V 2 A with mini-USB plug: 155 THB
  - 5 V 2 A with 5.5×2.5 mm jack: 130 THB
  — [Cybertice 5V 2A USB adapter](https://www.cybertice.com/product/2444/power-adapter-5v-2a-%E0%B8%AD%E0%B8%B0%E0%B9%81%E0%B8%94%E0%B8%9B%E0%B9%80%E0%B8%95%E0%B8%AD%E0%B8%A3%E0%B9%8C-5v-%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B9%81%E0%B8%AA-2a-usb); [Cybertice micro-USB adapter](https://www.cybertice.com/product/1592/power-adapter-micro-usb-5v-2a-%E0%B8%AD%E0%B8%B0%E0%B9%81%E0%B8%94%E0%B8%9B%E0%B9%80%E0%B8%95%E0%B8%AD%E0%B8%A3%E0%B9%8C-5v-%E0%B8%81%E0%B8%A3%E0%B8%B0%E0%B9%81%E0%B8%AA-2a)
- **Cables and connectors at ArduinoAll (search snippet, Nov 2026):**
  - 1 m USB power cable with micro-USB plug and switch: **45 THB** (black) or 50 THB (white)
  - USB-C female waterproof DC jack for a 5 V supply: 15 THB
  — [ArduinoAll USB power cable](https://www.allnewstep.com/product/2928/%E0%B8%AA%E0%B8%B2%E0%B8%A2%E0%B9%84%E0%B8%9F%E0%B9%81%E0%B8%9A%E0%B8%9A-power-usb-5v-2a-%E0%B8%AB%E0%B8%B1%E0%B8%A7%E0%B8%95%E0%B9%88%E0%B8%AD-micro-usb-%E0%B8%9E%E0%B8%A3%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%AA%E0%B8%A7%E0%B8%B4%E0%B8%95%E0%B8%8A%E0%B9%8C-%E0%B8%AA%E0%B8%B2%E0%B8%A2-usb-%E0%B8%A2%E0%B8%B2%E0%B8%A7-1-%E0%B9%80%E0%B8%A1%E0%B8%95%E0%B8%A3-%E0%B8%AA%E0%B8%B5%E0%B8%94%E0%B8%B3); [ArduinoAll USB-C DC jack](https://www.allnewstep.com/product/5543/%E0%B8%AB%E0%B8%B1%E0%B8%A7-dc-jack-%E0%B8%81%E0%B8%B1%E0%B8%99%E0%B8%99%E0%B9%89%E0%B8%B3-%E0%B9%81%E0%B8%9A%E0%B8%9A-usb-type-c-%E0%B8%95%E0%B8%B1%E0%B8%A7%E0%B9%80%E0%B8%A1%E0%B8%B5%E0%B8%A2-%E0%B8%AA%E0%B8%B2%E0%B8%A2%E0%B9%81%E0%B8%AB%E0%B8%A5%E0%B9%88%E0%B8%87%E0%B8%88%E0%B9%88%E0%B8%B2%E0%B8%A2%E0%B9%84%E0%B8%9F-5v-usb-type-c-%E0%B8%AA%E0%B8%B3%E0%B8%AB%E0%B8%A3%E0%B8%B1%E0%B8%9A-arduino-esp8266-esp32-2)
- **PLA filament at RS Thailand (search snippet, Nov 2026; RS is a premium distributor):**
  - RS PRO 1 kg blue (2.85 mm): THB 1,759.63 before VAT, about 1.76 THB/g
  - RS PRO 2.3 kg silver (1.75 mm): THB 3,361.84 before VAT, about 1.46 THB/g
  — [RS PLA 1 kg](https://th.rs-online.com/web/p/3d-printing-materials/8320276); [RS PLA 2.3 kg](https://th.rs-online.com/web/p/3d-printing-materials/1254343)

### Inferences
- **Estimate, parts cost per kit at Thai single-unit retail (Nov 2026):**

  | Item | THB |
  |---|---|
  | ESP32 DOIT board | 170 |
  | 2 × INMP441 (45 each) | 90 |
  | 5 V 2 A USB adapter | 95 |
  | USB power cable | 45 |
  | Printed plate and enclosure, PLA material only (**assumption:** 50–100 g at 1.46–1.76 THB/g) | about 75–175 |
  | **Total** | **about 475–575** |

  If families use their own phone charger, the total falls to about 380–480 THB. These figures leave out jumper wires, headers and screws, labour, test and QA, packaging, delivery and spare units.
- **Compared with the "abroad" price:** 45 THB for an INMP441 is about US$1.3–1.4 at an **assumed** 32–35 THB per USD, which is below the US$2–5 seen abroad. Thai maker shops are already competitive for small batches.
- **Supplier choice:** distributors charge about 4–5 times the maker-shop price for the board (RS about 752 THB, Newegg about 923 THB, against 170 THB) and about 11 times for the microphone (Newegg 507 THB against 45 THB). Hospitals that need formal tax invoices or vendor registration could push procurement toward the expensive channels unless PakKeng buys the parts and invoices for them. This procurement point is an inference.
- **Against the fee hypothesis:** if the kit fee is 1,500–2,500 THB per year, about 475–575 THB of parts is roughly 19–38% of one year's fee. Hardware cost is unlikely to break the model. Support, replacements and logistics are the larger unknowns.

### Gaps
- I could not open Shopee or Lazada listings, which are dynamic pages the search tool does not index. Marketplace prices from Chinese sellers may be lower than the maker-shop prices above.
- I found no Thai 3D-printing service rates (per gram or per hour) and no laser-cut acrylic prices. Only raw filament prices are cited above.
- I did not find bulk or wholesale prices (100 units or more) from Thai shops, or costs for jumper wires, headers, enclosure screws or a USB data cable with OTG.
- I found no Thai prices for a custom PCB that would replace dev boards at scale.

---

## Q2. Thai salary benchmarks: web developer, embedded developer, speech-language pathologist (public and private)

### Takeaway
At a 2026 base-salary midpoint, a Thai web or software developer earns about 33,000–67,000 THB a month from early to mid career. Embedded-engineer benchmarks are thin and higher, about 59,000–93,000 THB a month, and should be treated with caution. A new public-sector SLP is likely paid on the civil-service bachelor's scale of 18,150–19,970 THB a month (FY2568). Reliable private-hospital SLP pay data was not found. SLPs are scarce in Thailand: only about 7–8 graduate each year.

### Cited Findings
- **Payscale 2026, base salary in Thailand:**
  - Software engineer/developer/programmer: average and median about **฿390,000 a year**, 10th–90th percentile about ฿24k–฿1m
  - Entry-level software engineer: about ฿467,692 a year
  - Early-career software developer: about ฿489,796 a year
  - Mid-career software engineer: about **฿806,990 a year**

  — [Payscale SE/Dev/Programmer](https://www.payscale.com/research/TH/Job=Software_Engineer_%2F_Developer_%2F_Programmer/Salary); [Payscale entry-level SE](https://www.payscale.com/research/TH/Job=Software_Engineer/Salary/e0733ddf/Entry-Level); [Payscale early-career developer](https://www.payscale.com/research/TH/Job=Software_Developer/Salary/cd1242bf/Early-Career); [Payscale mid-career SE](https://www.payscale.com/research/TH/Job=Software_Engineer/Salary/eef8d618/Mid-Career)
- **Payscale 2026, full-stack developer:** average base salary about **฿412,596 a year**, range about ฿31k–฿824k. — [Payscale Full Stack Developer](https://www.payscale.com/research/TH/Job=Full_Stack_Software_Developer/Salary)
- **Levels.fyi, total compensation including bonus and stock:** median for software engineers is THB 1,025,440 in Thailand and THB 1,096,228 in Bangkok, with a 25th–75th percentile of THB 598K–2.04M. The sample likely skews toward large tech employers. — [Levels.fyi Thailand](https://www.levels.fyi/t/software-engineer/locations/thailand)
- **Adecco Thailand Salary Guide 2025:** junior full-stack developers with 0–3 years' experience command "up to THB 100,000 per month". This is a ceiling, not a typical salary. The 2026 guide came out on 14 January 2026, but its role-level numbers sit behind a download. — [Adecco 2025 press release](https://prd.adecco.co.th/en/news/detail/press-releases/salary-guide-press-release-2025); [Adecco 2026 press release](https://www.adecco.com/en-th/news-events/salaryguide-2026-press-release)
- **Embedded engineers:**
  - SalaryExpert (Pranburi, Thailand) gives an average of **฿1,003,378 a year** for an embedded software engineer, ฿707,234 at entry level (1–3 years) and ฿1,156,084 at senior level (8+ years). — [SalaryExpert embedded software engineer](https://www.salaryexpert.com/salary/job/embedded-software-engineer/thailand/pranburi)
  - Talentup gives a Bangkok base of 1,120,300 THB a year for an embedded engineer, with no year stated. — [Talentup Embedded Engineer Bangkok](https://talentup.io/why-you-need-benchmarking-guidelines/salary/Embedded%20Engineer/bangkok)
  - Payscale gives ฿411,000 a year in 2026 for an early-career automation engineer, as a lower comparison. — [Payscale automation engineer](https://www.payscale.com/research/TH/Job=Automation_Engineer/Salary/34db353a/Early-Career)
- **Public sector: civil-service starting pay by qualification (Thansettakij, 3 Oct 2024; fetched):**

  | Qualification | FY2567 (THB/month) | FY2568 (THB/month) |
  |---|---|---|
  | Bachelor's | 16,500–18,150 | **18,150–19,970** |
  | Master's | 19,250–21,180 | 21,180–23,300 |
  | ปวส. (higher vocational diploma) | 12,650–13,920 | 13,920–15,320 |

  The FY2568 rates apply "from 1 May 2568" (2025). — [Thansettakij civil-service pay table](https://www.thansettakij.com/business/economy/608427)
- **Speech therapists in Thailand (search snippet):** Paylab says 80% earn between **182 and 533 USD a month gross** nationwide. The page itself returned blank when fetched, and the range looks low against the civil-service scale. — [Paylab Thailand speech therapist](https://www.paylab.com/th/salaryinfo/medicine-social-care/speech-therapist)
- **Private and international postings, Bangkok (search snippets):**
  - St Andrews International School Bangkok advertised a speech and language therapist post at **฿95,022–฿126,231 a month**. This is an international-school, expat-level outlier, not hospital pay. — [TES posting](https://www.tes.com/jobs/vacancy/2303367)
  - Sunny Start Children's Center (Bangkok) advertised a full-time SLP role without a salary; benefits include up to 2,500 THB a year for approved training. — [Sunny Start SLP hiring (PDF)](https://speechtherapy.org.hk/wp-content/uploads/2026/05/Sunny-Start-SLP-hiring.pdf)
- **SLP supply:**
  - A Medpark Hospital speech therapist says Thailand produces about **15 communication-disorders graduates a year, split roughly equally between audiologists and SLPs**, so about 7–8 new SLPs a year. This is an interview statement, not an official statistic. — [Medpark Hospital story](https://www.medparkhospital.com/en-US/medpark-stories/speech-therapist-improving-life-beyond-speaking)
  - An HSRI (สวรส.) study reports a severe shortage of communication-disorder specialists (audiologists and speech therapists), a low ratio to population and poor distribution. The repository page could not be opened. — [HSRI knowledge bank record (search snippet)](https://kb.hsri.or.th/dspace/handle/11228/4847)

### Inferences
- **Estimate, lean core team:**

  | Role | THB a year | Basis |
  |---|---|---|
  | Early-career web developer | about 490,000 | Payscale |
  | Entry-level embedded engineer | about 707,000 | SalaryExpert |
  | 0.5 FTE SLP | about 120,000 | top of the FY2568 bachelor's civil-service range |
  | **Total** | **about 1.32 million (about 110,000 a month)** | |

- **Estimate, mid-level team:**

  | Role | THB a year | Basis |
  |---|---|---|
  | Mid-career software engineer | about 807,000 | Payscale |
  | Embedded engineer, average | about 1,003,000 | SalaryExpert |
  | 1 FTE SLP | about 240,000 | civil-service scale |
  | **Total** | **about 2.05 million** | |

  Both estimates leave out employer social security, benefits, office, cloud, legal and regulatory costs.
- **Break-even, inference using the team's unvalidated pricing:** the fee hypothesis gives 2,500–3,500 THB per active child per year if one kit serves one child. The team would then need about 380–820 active child-years a year just to cover salaries. That is about 4–20% of the 4,000–10,000-child Thai estimate.
- **Clinical oversight is the bottleneck:** only about 7–8 SLPs graduate in Thailand each year, so the scarce input is SLP time, not engineering. The product's value proposition (each SLP supervising more children through home practice) matches this constraint. The salary line for an SLP will be small, but hiring one may be hard.

### Gaps
- I found no reliable monthly salary data for SLPs in Thai private hospitals (for example Bumrungrad, Bangkok Hospital or Samitivej) or for SLPs employed under MOPH as พนักงานราชการ or พนักงานกระทรวงสาธารณสุข. I also found no professional allowances (เงินประจำตำแหน่ง or พ.ต.ส.) for SLPs.
- I found no JobsDB or JobThai salary data: the JobsDB salary page returned 403, and no Thai-language SLP job listings with salaries came up. Embedded-engineer figures come from survey and estimation sites, not a Thai salary guide.
- I did not research employer social-security costs, freelance rates or university research-assistant rates, which could be cheaper for a grant-funded team.

---

## Q3. Thai funding sources for children's health-tech and social innovation: NIA, TCELS, HSRI, ThaiHealth, NRCT, depa, university incubators and competitions

### Takeaway
The best-documented non-dilutive Thai grants are NIA's:
- **Open Innovation:** up to 1.5 million THB, NIA pays 75%.
- **Thematic Innovation:** up to 5 million THB, healthcare and medical devices are eligible.
- **Market Expansion:** up to 2 million THB with 100% funding when the buyers are government agencies such as public hospitals (2 July 2026).

depa offers 200,000–5 million THB in grants and convertible notes for digital startups, health-tech included. TED Fund gives up to 2 million THB for business expansion. ThaiHealth's open grant is small (90,000 THB or less). I could not find current per-project amounts for TCELS, HSRI or NRCT.

### Cited Findings
- **NIA Open Innovation:** up to **1.5 million THB per project, with NIA funding 75%**. It is for SMEs and startups at the design, engineering, prototype or pilot stage in the bio, manufacturing or service economies. The source article is dated 17 February 2021. — [SCB article on NIA funding](https://www.scb.co.th/th/personal-banking/stories/business-maker/nia-innovation-funding.html)
- **NIA Regional Open Innovation (Startup Thailand page, about Aug–Sep 2025):** "up to 1.5 million baht". — [Startup Thailand: Government Support](https://startupthailand.nia.or.th/?p=11505)
- **NIA Thematic Innovation:**
  - Up to **5 million THB per project, NIA funds 75%**. Healthcare is eligible, including medical devices, health products, medical services and service platforms.
  - Eligible costs include materials, outsourced development (not in-house salaries), testing and technology licensing.

  — [SCB article (2021)](https://www.scb.co.th/th/personal-banking/stories/business-maker/nia-innovation-funding.html); also "up to 5 million baht per project" with Medical listed as a sector — [Startup Thailand page (2025)](https://startupthailand.nia.or.th/?p=11505)
- **NIA Market Expansion (announced 2 July 2026):**
  - Up to **2 million THB per project** for at most one year, for startups with commercially ready products.
  - Sectors include medical, health and well-being.
  - **100% funding for expansion into government agencies; 50% co-funding for expansion into the private sector.**
  - Apply through mis.nia.or.th.

  — [Thairath English, 2 July 2026](https://en.thairath.co.th/news/politic/2943483)
- **NIA soft loans:** NIA subsidises interest on loans of up to 5 million THB for up to 5 years, for innovations that already have customers (2021 source). — [SCB article](https://www.scb.co.th/th/personal-banking/stories/business-maker/nia-innovation-funding.html)
- **NIA can now invest (search snippet):** under a new Royal Decree (No. 3), published 29 June 2026, NIA may hold shares, co-invest directly and invest through venture-capital trusts. This suggests a shift from grants toward investment. — [The Standard: NIA new role](https://thestandard.co/nia-new-role-startup-investment/)
- **NIA Startup Thailand League:** a nationwide NIA competition for university students pitching ideas and building prototypes. The page states no per-team amount. — [Startup Thailand page](https://startupthailand.nia.or.th/?p=11505)
- **depa:**
  - The depa Digital Startup Fund (January 2024) offered up to **1 million THB** each to 15 early-stage startups in sectors including healthcare and education, for companies registered no more than three years. — [Nation Thailand, Jan 2024](https://www.nationthailand.com/thailand/general/40034460); [The Star, 7 Jan 2024](https://www.thestar.com.my/aseanplus/aseanplus-news/2024/01/07/thai-govt-sets-up-angel-fund-for-new-startups-and-help-their-international-growth)
  - depa Growth Lab / Global Launchpad (2025 page) offers **grants and convertible notes from 200,000 to 5 million THB**, with HealthTech eligible, plus tax benefits. — [Startup Thailand page](https://startupthailand.nia.or.th/?p=11505)
- **TED Fund (MHESI):** IDEA (proof-of-concept) and POC grants, which require supervision by a certified incubator or a TED Fellow. Its Business Expansion Grant is **up to 2 million THB per project over up to 24 months**, open to students, recent graduates and companies. — [Startup Thailand page](https://startupthailand.nia.or.th/?p=11505)
- **BOI Matching Fund:** 20–50 million THB co-investment for post-VC startups. It requires at least 15 million THB of VC or CVC investment and founders holding at least 60%. This is not relevant at the pilot stage. — [Startup Thailand page](https://startupthailand.nia.or.th/?p=11505)
- **ThaiHealth (สสส.) general health-promotion open grant (search snippet; guideline version 21122568, i.e. 21 Dec 2025):** proposals accepted all year, budget **no more than 90,000 THB**, contact opengrant@thaihealth.or.th. The document copy is hosted on an ONEP platform. — [ThaiHealth open-grant guideline (PDF copy)](https://eqmplatform.onep.go.th/Uploads/Tool/beac8689-78f7-4264-9187-b8fd783b4e5f.pdf)
- **TCELS (ศลช.) (search snippet):** a public organisation under MHESI that runs Research Utilization (RU) projects for medical and health innovation. Its FY2569 calls named ATMPs, biologics, genomics, drug production and a plan (F2) for advanced medical products and high-innovation medical devices. Mahidol-hosted call PDFs returned 403, so I have no amounts. — [TCELS 2568 manual (Mahidol copy)](https://op.mahidol.ac.th/ra/contents/research_news/TCELS-2568_MANUAL.pdf)
- **HSRI (สวรส.):** the FY2569 research call is dated 30 April 2025 and is linked to the national science, research and innovation (ววน.) plans. An FY2570 call has reportedly been announced. The PDF returned 403, so I have no amounts. — [HSRI FY2569 call (Mahidol copy)](https://op.mahidol.ac.th/ra/contents/research_news/20250430_HSRI-2569_ANNOUNCE.pdf)
- **NRCT (วช.):** an FY2569 call for research proposals exists. I could not open it, so I have no amounts. — [NRCT FY2569 call (PSU copy)](https://research.pharmacy.psu.ac.th/images/2569/วช._2569/ประกาศเปิดรับข้อเสนอการวิจัย_ประจำปี_2569.pdf)

### Inferences
- **Market Expansion fits best.** Selling or lending kits to public cleft centres counts as expansion into government agencies, which the program funds at 100% (up to 2 million THB for a year). That is about one year of the lean-team cost in Q2, and it pays for the commercial pilot that would validate the B2B2C price.
- **Open and Thematic Innovation need co-funding.** At a 75% NIA share, the team must fund about 25%: about 0.5 million THB on a 2 million THB project at the Open Innovation cap. Thematic Innovation does not pay in-house salaries, which hurts a team whose main cost is its own developers.
- **Tiny grants are not a runway.** ThaiHealth's 90,000 THB cap and student competitions can pay for small parent-education or community pilots, but not the team.
- **Dilution may become more common.** NIA's new equity-investment powers (June 2026) mean founders may increasingly be offered investment rather than grants.

### Gaps
- I found no current per-project amounts for TCELS, HSRI (สวรส.) or NRCT (วช.); all the call PDFs on university mirrors returned 403.
- **NHSO (สปสช.):** I found no payment rate for speech therapy for cleft patients (ฝึกพูดเด็กปากแหว่งเพดานโหว่). This is the most important unknown for recurring Thai revenue.
- **Unverified search snippets** (I could not tie them to a specific article):
  - NIA supported more than 171 social-innovation projects in FY2568, with about 135.8 million THB of combined investment.
  - The DE Fund approved an open-grant budget capped at 1,000 million THB for 2569, with proposals open 1–31 July 2569.
  - NIA offers a repayable grant of up to 5 million THB at seed to Series A, repaid with interest if the project succeeds commercially.
- I found no specific university-incubator programmes (for example CU Innovation Hub, Mahidol, Khon Kaen University) or prize amounts for Thai health hackathons.

---

## Q4. International cleft and speech funders: Smile Train, Operation Smile and others; do they fund devices or apps?

### Takeaway
- **Size:** Smile Train (US$97.5M expenses in FY2025) and Operation Smile (US$108.1M) are the two big cleft funders.
- **Speech volume:** Smile Train supported 80,214 speech interventions in 2025 and says its speech programming grew by more than 200% over five years.
- **Funding shape:** Smile Train's speech funding is one-off support that cannot pay salaries. At least 75% must go to patient treatment, with per-visit rates. It explicitly requires at-home practice materials and allows virtual delivery and equipment in the budget.
- **Its own app:** Smile Train already gives away a cleft speech app, in English and Spanish only, with a separate Filipino app. It is therefore both a likely partner and a free competitor.

### Cited Findings
- **Smile Train finances (IRS Form 990, ProPublica):**

  | Fiscal year to June | Revenue | Expenses | Net assets | Contributions |
  |---|---|---|---|---|
  | FY2025 | **$121,687,237** | **$97,518,703** | **$418,028,098** | $103,529,834 |
  | FY2024 | $99,619,387 | $108,766,380 | | |
  | FY2023 | $99,402,851 | $116,010,503 | | |

  — [ProPublica Smile Train](https://projects.propublica.org/nonprofits/organizations/133661416)
- **Smile Train FY2024 audit (search snippet):** consolidated program services of $174,390,513, made up of treatment $131.8M, training $9.0M and public education $33.6M, within about $205.5M of consolidated totals. These consolidated figures exceed the US Form 990 figures. — [Smile Train FY24 audit report](https://www.smiletrain.org/sites/default/files/2025-05/smile-train-audit-report-fy24.pdf)
- **Smile Train impact, calendar 2025 (Spring FY26 impact report; PDF text extracted):**
  - **94,461 cleft surgeries in 77 countries**, of which **Asia 70,607**, Africa 15,285 and Latin America 8,321.
  - 131,886 non-surgical interventions, including **80,214 speech interventions**, 25,903 orthodontic and 25,769 nutrition.
  - About 200 speech providers trained (183 in the training table, 2,780 hours).
  - "Our speech programming has grown by more than 200% over the past five years", and speech therapy is delivered "in 96 languages".
  - It states that "between 50% and 75% of children born with a cleft palate will need speech therapy".
  - Average cost is $400 per surgery.

  — [Smile Train Impact Report Spring FY26](https://www.smiletrain.org/sites/default/files/2026-06/impact-report-spring-fy26.pdf)
- **Smile Train speech funding rules (2025 document; text extracted):**
  - Speech funding is "intended as a one-off support" and is "not intended to support salaries".
  - "At least 75% of the requested funds must be allocated to patient treatment costs."
  - Applicants state a requested amount "PER VISIT" for evaluations and treatment sessions.
  - Funds may be used "only for equipment and/or activities described in the application and budget".
  - "All service delivery models may be provided in-person or virtually", and telehealth is an option on the application form.
  - At-home practice: "patients with clefts demonstrate improved speech outcomes when supplementing speech therapy with an at-home practice program", and at-home resources "should be provided to all families".
  - Required infrastructure includes a "Microphone or headset" and "At-home practice resources"; nasometry is optional, and required only for centres approved for velopharyngeal dysfunction (VPD).
  - Language therapy is not funded.
  - Partners must log visits in the Smile Train Express (STX) database, complete a speech treatment report every 3 months and record video every 3 months.
  - Practitioners must go through an approval process.

  — [Smile Train Speech Funding Requirements & Application (docx)](https://www.smiletrain.org/sites/default/files/2025-04/speech-funding-requirements-app-english.docx)
- **Smile Train grant categories:** comprehensive treatment (speech therapy included), education and training, **equipment and supplies** (for example cleft sets and pulse oximeters), patient logistics, outreach, awareness, and treatment partnerships. Priority goes to low- and middle-income countries. Smile Train does not pay for treatment that governments or insurers subsidise, and partners must share costs. — [Smile Train Grant Programs](https://www.smiletrain.org/medical-professionals/grants)
- **Smile Train's own apps:** a free, interactive cleft-palate speech app for iOS and Android with stories, games and songs, available only in English ("Smile Train Speech Games and Practice") and Spanish ("Smile Train Habla y Lenguaje"). The apps page mentions no Thai, Vietnamese, Lao, Khmer, Burmese or Indonesian version. — [Smile Train Mobile Applications](https://smiletrain.org/apps)
- **Smile Train in the Philippines (search snippets):** it launched an all-Filipino speech therapy app in 2021. Its Philippine telehealth programme reportedly treated more than 200 patients and delivered more than 1,000 cleft care sessions during the pandemic. — [Inquirer Technology](https://technology.inquirer.net/?p=109296); [Rappler brand profile](https://www.rappler.com/brandprofile/smile-train)
- **Smile Train in Thailand (blog, about May 2025):** "Smile Train partner Tawanchai Center is one of the premier cleft care providers in Southeast Asia". Staff say "If we didn't have Smile Train, we wouldn't have Tawanchai Center now" and "Smile Train is the only organization that gives support to us". Support covers training, feeding equipment, home visits and patient travel. — [Smile Train blog: Nurses Yupin and Suteera](https://www.smiletrain.org/blog/nurses-yupin-and-suteera-beating-heart-cleft-care-thailand)
- **Operation Smile finances (Form 990, ProPublica):**

  | Fiscal year to June | Revenue | Expenses | Net assets |
  |---|---|---|---|
  | FY2025 | **$100,175,924** | **$108,108,279** | $109,970,192 |
  | FY2024 | $100,350,855 | $97,320,485 | |

  — [ProPublica Operation Smile](https://projects.propublica.org/nonprofits/organizations/541460147)
- **Operation Smile digital speech programmes:**
  - HablemOS is a virtual speech-therapy programme in Latin America, funded with support from Operation Smile Sweden and the Swedish Postcode Lottery. — [Operation Smile HablemOS](https://www.operationsmile.org/hablemos)
  - Operation Smile Philippines runs a teletherapy programme. — [Operation Smile Philippines Teletherapy](https://operationsmile.org.ph/?p=7590)
- **Operation Smile in Thailand (search snippet):** its first surgical programme there was in 1997, and its site lists more than 45,000 patients treated in Thailand. — [Operation Smile where we work](https://operationsmile.org/global-health-equity/where-we-work)

### Inferences
- **Fit with Smile Train's rules.** Required at-home practice, allowed virtual delivery, budgeted equipment and a microphone requirement all make a home-practice kit an eligible line item for Smile Train partner centres (an inference from the rules). But the funding is one-off, so an annual subscription does not fit. A one-time kit-plus-training package sized per centre fits better.
- **The 25% ceiling.** Non-treatment costs, which may include kits, must fit within the 25% of a speech grant that is not patient treatment. Whether a home-practice device counts as a treatment cost is not stated.
- **Free competition, and an opening.** Smile Train already gives away a speech app, so a software-only PakKeng competes with free. Its differentiators are the Thai and Lao language content and the objective nasal-versus-oral feedback, which the free app does not claim. Neither app exists in Thai, which is an opening for a localisation partnership.
- **Thai centres are reachable through Smile Train.** Tawanchai Center (Khon Kaen) depends on Smile Train, which makes it a natural first B2B2C partner. The same hospital trained Lao speech assistants (Q5).
- **The money is big but scattered.** Smile Train spent about $97.5M in FY2025 across 77 countries and 80,214 speech interventions. Any single country's speech budget is likely small.

### Gaps
- I could not find Smile Train's per-visit speech reimbursement rates, total speech spending, Thailand or Southeast Asia speech-grant amounts, or a list of Thai partner hospitals.
- I found no evidence on whether Smile Train or Operation Smile pay for third-party apps or device subscriptions, as opposed to their own apps.
- **Unverified search snippet:** a Smile Train blog said the Thai government funds cleft surgery and comprehensive care for citizens, with less funding for speech therapy and orthodontics, and that immigrant children are not covered. The fetched Tawanchai article did not contain this, so the claim is unconfirmed.
- I did not research Transforming Faces, ReSurge, the Global Smile Foundation, Thai foundations (for example มูลนิธิตะวันฉาย) or Rotary/Lions grants, nor Operation Smile's Thailand speech programme budget.

---

## Q5. Scale: cleft births in Southeast Asia and globally, and SLP availability in Laos, Cambodia, Myanmar, Vietnam, the Philippines and Indonesia

### Takeaway
Thailand had about 416,600 births in 2025, down about 10% from 2024. At Thai cleft rates of 1.5–2.1 per 1,000 that is only about 630–890 cleft births a year, so the home market is small and shrinking. Southeast Asia has about 10.1 million births a year, giving roughly 10,000–20,000 cleft births a year. The world has about 132 million births, giving roughly 60,000–190,000 depending on the estimate. SLPs are almost absent in Laos and Cambodia, rare in Vietnam and Myanmar, and scarce in Indonesia and the Philippines. That favours an SLP-supervised, caregiver-delivered home model.

### Cited Findings
- **Global cleft prevalence:**
  - Salari et al. 2022 meta-analysis (search snippet; PubMed page blocked): cleft lip and palate at **0.45 per 1,000 live births** (95% CI 0.38–0.52) and cleft lip alone at 0.3 per 1,000, from about 55–57 studies covering about 17.9 million people. — [PubMed 34033944](https://pubmed.ncbi.nlm.nih.gov/34033944)
  - Kadir et al. 2017 (low- and middle-income countries; search snippet): **1.38 per 1,000 births** (95% CI 1.20–1.56) from 28 studies covering about 31.5 million births. A subset of four secondary-analysis studies gave 0.75 per 1,000. — [Dundee repository record](https://discovery.dundee.ac.uk/en/publications/systematic-review-and-meta-analysis-of-the-birth-prevalence-of-or/)
  - Frontiers in Pediatrics 2025 (search snippet): an earlier review put Asia at about **1.57 per 1,000 live births**, and GBD 2021 gives an all-ages prevalence of 53.42 per 100,000. — [Frontiers in Pediatrics 2025](https://frontiersin.org/articles/10.3389/fped.2025.1502877/full)
- **Thai cleft prevalence:**
  - Registry 2012–2015: population-weighted pooled CL/P of **2.14 per 1,000 live births** (95% CI 2.08–2.20). — [Mahidol repository](https://repository.li.mahidol.ac.th/handle/123456789/76778)
  - Multi-province study: **1.51 per 1,000**, from Phitsanulok 2.01 to Songkhla 1.06. — [PMC4727692](https://pmc.ncbi.nlm.nih.gov/articles/PMC4727692)
  - Review of Thai studies: 1.01–2.68 per 1,000. — [Thai Orthodontic Journal review](https://he01.tci-thaijo.org/index.php/THAIORTHO/article/view/249485/179295)
- **Thai births:**
  - 2024: **462,240** births against 571,646 deaths. — [Khaosod English, 17 Jan 2025](https://www.khaosodenglish.com/news/2025/01/17/thailands-population-drops-below-66-million-as-births-hit-75-year-low/)
  - 2025: **about 416,574** births. Some outlets report 416,514, and one source gives 416,000. — [Chiang Rai Times](https://www.chiangraitimes.com/health/thailand-birth-rate-plunges/); [VietnamPlus](https://en.vietnamplus.vn/thailands-births-fall-below-500000-for-first-time-in-nearly-80-years-post308707.vnp)
- **Philippine births, 2024:** 1,358,989 live births. — [The Star / PSA, Dec 2025](https://www.thestar.com.my/aseanplus/aseanplus-news/2025/12/28/philippine-live-births-fall-to-around-136-million-in-2024)
- **Southeast Asia births (secondary site citing UN WPP 2024):** about **10.1–10.2 million a year**. — [IndexMundi South-Eastern Asia births](https://www.indexmundi.com/clocks/indicator/births/south-eastern-asia)
- **World births (citing WPP 2024):** about **132.4 million a year**; Our World in Data gives about 132 million. — [IndexMundi world births](https://www.indexmundi.com/clocks/indicator/births/world); [Our World in Data](https://ourworldindata.org/births-and-deaths)
- **Smile Train's Asian volume:** 70,607 of its 94,461 surgeries in 2025 were in Asia. — [Smile Train Impact Report Spring FY26](https://www.smiletrain.org/sites/default/files/2026-06/impact-report-spring-fy26.pdf)
- **Laos (Prathanee et al., Int J Pediatr Otorhinolaryngol 2020;138:110366; PDF text extracted):**
  - "children in the LPDR had no access to speech services due to a lack of a speech and language pathologist (SLP)".
  - The model, adapted from Khon Kaen University's community-based model, had Thai SLPs train **10 Laotian nurses as speech assistants** and train caregivers, who "practiced assigned exercises at home" with daily home records. It "significantly reduced" articulation errors.
  - Lao and Northeast Thai share 21 initial consonants and 6 final sounds.
  - The paper cites Lao cleft prevalence of "around 0.02/1000", which looks like under-ascertainment.

  — [Prathanee et al. 2020 (Mahidol-hosted PDF)](https://www.rama.mahidol.ac.th/commdis/sites/default/files/public/pdf/Speech%20Therapy%20Model%20for%20Patients%20with%20Cleft%20Palate%20in%20Lao%20People%E2%80%99s%20Democratic%20Republic%20Lack%20of%20Speech%20Services.pdf)
- **Laos (search snippet):** a USAID-funded project sent a hospital nurse to a one-month speech therapy course at Khon Kaen University. — [World Education Laos](https://laos.worlded.org/?p=1050)
- **Cambodia (search snippets):**
  - "Fewer than a dozen fully trained Cambodian speech-language pathologists" work in the country.
  - A 2020 discussion paper says there are no Cambodian university-qualified speech therapists, and Cambodia does not yet offer a full SLP degree.

  — [OIC Cambodia situational review](https://oic-website-2024.squarespace.com/news/situationalreview); [OIC discussion paper](https://oic-website-2024.squarespace.com/news/2895); [Charles Sturt University partnership, 2023](https://www.csu.edu.au/sustainability/sustainable-development-goals/success-stories/2023/co-operating-in-cambodia-to-develop-a-speech-language-pathology-workforce)
- **Vietnam (search snippets):**
  - There was no formal speech-therapy training until about 2010. The first cohort, 18 speech therapists trained by Trinh Foundation Australia with Pham Ngoc Thach University, graduated in 2012. A University of Newcastle article mentions "32 speech therapists we have now trained" (undated).
  - A USAID project (2018–2022) run by MCNV set up a Master's course at UMP HCMC and a Bachelor's course in Da Nang, with most trainers from overseas.

  — [University of Newcastle](https://www.newcastle.edu.au/highlights/research/h/bringing-speech-therapy-to-vietnam); [MCNV](https://mcnv.org/a-flashback-on-vietnams-first-cohort-of-master-in-speech-and-language-therapy/)
- **Philippines (Nov 2026):**
  - Only **845 people passed the SLP licensure exam in 2023–2025**.
  - **61 of 77 speech-therapist posts in DOH hospitals (79%) were vacant** as of September 2026.
  - Entry pay is salary grade 10, and EDCOM 2 proposes grade 15 (+57%).

  — [Daily Tribune, 3 Nov 2026](https://tribune.net.ph/2026/11/03/79-of-speech-therapist-posts-in-doh-hospitals-vacant-edcom-2); [Asia News Network](https://asianews.network/?p=312486)
- **Indonesia (search snippets):**
  - The IKATWI chair puts the national total at **about 1,300 speech therapists**, concentrated in Java: DKI Jakarta 300, West Java 280, Central Java 225, East Java 45, Yogyakarta 32. The page date shows 22 July 2026.
  - An older 2022 figure was 264.

  — [Suara Surabaya](https://www.suarasurabaya.net/?p=85009); [SWA 2022](https://swa.co.id/swa/trends/ikatwi-gandeng-generos-adakan-webinar-internasional-terapis-wicara)

### Inferences
- **Estimate, Thai cleft births:** 416,574 × 1.51–2.14 per 1,000 gives **about 630–890 a year (2025)**; the same rates gave about 700–990 in 2024. CL/P includes cleft lip only, and Smile Train says 50–75% of children with cleft palate need speech therapy. New Thai children needing speech therapy are therefore likely in the **low hundreds a year**.
- **The Thai cohort is shrinking.** Births fell about 9.9% from 2024 to 2025. The 4,000–10,000-child (ages 3–12) estimate rests on older, larger birth cohorts and will shrink each year.
- **Estimate, Southeast Asia:** about 10.1 million births × 1.0–2.0 per 1,000 gives **about 10,000–20,000 cleft births a year**, or about 16,000 at the Asia rate of 1.57 per 1,000.
- **Estimate, world:** 132.4 million × 1/700 gives **about 189,000 a year**. Using 0.45–1.38 per 1,000 gives about 60,000–183,000, but Salari's 0.45 covers CL+P only, not all orofacial clefts.
- **Laos is the most natural second market.** Lao is close to Northeast Thai and the Khon Kaen speech-assistant model was proven there, so Thai content could transfer with relatively little localisation. Vietnam, Indonesia and the Philippines need full language localisation, but their large birth cohorts are where the volume is.
- **Each SLP has to cover more children.** The Philippines produces about 280 SLP exam passers a year (845 over three years), and Indonesia has about 1,300 speech therapists. A home-practice tool that extends supervision fits the workforce constraint, but buyers (public hospitals) may lack staff to run it.

### Gaps
- I found no credible SLP headcount for **Myanmar**, a current national count for **Vietnam**, an official count for **Thailand**, or any Lao figure beyond "no SLP".
- I found no per-country UN WPP 2024 births for Vietnam, Indonesia, Myanmar, Cambodia or Laos; Indonesia's figure of about 4.8 million a year was a 2023 statement I could not tie to a URL.
- Salari 2022 and Kadir 2017 figures are search snippets; the full texts were not opened.
- I found no Southeast Asia-specific cleft-prevalence meta-analysis or GBD figure for the region.

---

## Q6. Comparable speech-therapy technology businesses: consumer apps, US teletherapy, therapist platforms, Germany's DiGA; prices, funding, and lessons

### Takeaway
- **Consumer apps** (Speech Blubs US$59.99 a year; Otsimo free with in-app purchases) reach millions of downloads, but their revenue is opaque and Otsimo stayed seed-scale.
- **The biggest venture-backed winner is payer-paid teletherapy.** Expressable raised about US$45–48M and sells through insurers, including Medicaid, with a caregiver-centred home-practice model.
- **Germany's DiGA shows reimbursement can create a market** (about €400M spent through 2025), but launch prices are negotiated down by about 58%, and only one speech-therapy app (for adult aphasia) has permanent listing.
- **Lesson for PakKeng:** sustainable models put a payer (insurer, government or NGO) and clinician supervision behind the home practice.

### Cited Findings
- **Speech Blubs:**
  - Official prices are **$14.99 a month or $59.99 a year**, with a 7-day free trial; prices vary by store, for example €15.99 a month or €59.99 a year in Greece. — [Speech Blubs FAQ](https://www.speechblubs.com/faq)
  - AppBrain estimates 5.6 million Android downloads. — [AppBrain](https://www.appbrain.com/app/speech-blubs-language-therapy/org.blubblub.app.speechblubs)
  - Third-party revenue estimates conflict by orders of magnitude: about $450K a month from ScreensDesign against about $6.66K for the Mac listing from Softwar.io. — [ScreensDesign](https://screensdesign.com/discover/apps/speech-blubs-language-therapy/)
- **Otsimo:**
  - The app is free with in-app purchases and uses voice recognition and video modelling.
  - Reported funding is small and inconsistent: a $260K angel round (2018) and a $345K seed (Feb 2020) per Bouncewatch, $260K total per Wellfound, and about €614K total per Spain's startup directory.
  - Its own pledge page claims "over 200,000 children" using it; other figures claim 1M+ users or 2M families.

  — [Bouncewatch](https://www.bouncewatch.com/explore/startup/otsimo); [Wellfound](https://wellfound.com/company/otsimo/funding); [ENISA startups directory](https://startups.one.gob.es/companies/otsimo); [Otsimo pledge](https://otsimo.com/en/pledge-ngos-community/)
- **Expressable (US):**
  - Funding rounds:

    | Round | Amount | Date | Lead or source |
    |---|---|---|---|
    | Seed | $4.5M | May 2021 | TechCrunch |
    | Series A | $15M | 2022 | F-Prime Capital |
    | Series B | $26M (one outlet reports $28.2M) | May 2024 | HarbourVest |

    Total about **$45.5M** (CB Insights) or $47.7M (Crunchbase via BHB). After the Series B the company said it had $50M in the bank.
  - Payers are insurance including **Medicaid**, plus private pay and HSA/FSA accounts.
  - SLPs are W2 employees, and caregivers are "at the center of care", with home programming, weekly practice activities and SMS support.

  — [TechCrunch seed, 2021](https://techcrunch.com/2021/05/06/expressable-seed/); [PR Newswire Series A](https://prnewswire.com/news-releases/expressable-closes-15m-series-a-to-expand-industry-leading-speech-therapy-solution-301478254.html); [MobiHealthNews Series B](https://mobihealthnews.com/news/virtual-speech-therapy-platform-expressable-secures-26m); [BHB, $28.2M](https://bhbusiness.com/2024/05/21/virtual-speech-therapy-company-lands-28m-funding-round-led-by-harbourvest/); [TechCrunch, 23 May 2024](https://techcrunch.com/2024/05/23/expressable-brings-speech-therapy-into-the-home); [CB Insights](https://www.cbinsights.com/company/expressable/financials)
- **Better Speech (US online therapy; the company's own pages are inconsistent):**
  - Monthly plan of **$279.80 or $319.80 for four 30-minute sessions**.
  - "Silver" plan at **$99 a month**: one live session plus three sessions with an "AI Speech Helper".
  - The FAQ says therapy "starts at $79 per 30-minute session".

  — [Better Speech pricing](https://www.betterspeech.com/pricing-direct); [Better Speech payment options post](https://www.betterspeech.com/post/what-are-your-payment-options-for-speech-therapy); [Silver plan post](https://www.betterspeech.com/post/making-speech-therapy-even-more-affordable-and-accessible-introducing-the-silver-plan); [Better Speech FAQ](https://www.betterspeech.com/faq)
- **Germany's DiGA (GKV-Spitzenverband DiGA report 2025, covering Sept 2020 to end-2025; search snippet):**
  - About **1.6 million DiGA dispensed, with about €400M spent**; 2025 alone accounted for about 690,000 dispensed and more than €170M.
  - **Average manufacturer price €544 against an average negotiated price of €227**, with a range of €119–2,077.
  - First-year manufacturer pricing caused €56M of extra cost.
  - Manufacturer groups (BVMed) criticise the report as one-sided.

  — [GKV DiGA-Bericht 2025 (PDF)](https://www.gkv-spitzenverband.de/media/dokumente/krankenversicherung_1/telematik/digitales/2025_DiGA_Bericht_GKV_SV.pdf); [GKV press release, 8 Apr 2026](https://www.gkv-spitzenverband.de/gkv_spitzenverband/presse/pressemitteilungen_und_statements/pressemitteilung_2239872.jsp)
- **neolexon Aphasie:** BfArM permanently listed it in the DiGA directory after an efficacy study (Feb 2024), making it "the only speech-therapy app" with permanent listing. All statutory insurers reimburse it. Its price was not found. — [Munich Startup](https://www.munich-startup.de/en/news/neolexon-speech-therapy-app-permanently-available-on-prescription); [dbl press release (PDF)](https://www.dbl-ev.de/wp-content/uploads/2025/03/20240205_DiGA_neolexon_Aphasie_Logopa__die_PM.pdf)
- **Failures in adjacent voice and digital-therapy companies:**
  - Kintsugi, a voice-biomarker company for mental health, shut down (Feb 2026) after raising more than $100M and released its technology and research publicly. — [Behavioral Health Business, 11 Feb 2026](https://bhbusiness.com/2026/02/11/mental-health-voice-biomarker-kintsugi-closes-makes-all-technology-and-research-public/)
  - Woebot shut down its therapy chatbot on 30 June 2025, citing the regulatory environment. — [Telehealth.org](https://telehealth.org/news/ai-psychotherapy-shutdown-what-woebots-exit-signals-for-clinicians/)
  - Search found no speech-therapy-specific shutdowns.

### Inferences
- **Price context.** A Speech Blubs year costs $59.99. The proposed PakKeng fee of 1,000 THB per child per year is about US$29–31 at an **assumed** 32–35 THB per USD, about half a US consumer app's price. A US teletherapy month costs $280–320, several times the full PakKeng annual hypothesis.
- **Payers make the money.** The companies with significant capital (Expressable) or reimbursement revenue (DiGA) are paid by insurers or government, not parents. PakKeng's Thailand equivalents would be NHSO or hospital budgets, Smile Train partner grants and foundations. Consumer sales are a weak primary channel in low-income households.
- **Reimbursement needs evidence and is cut back.** Negotiated DiGA prices are about 42% of launch prices (€227 against €544), and only one speech app passed the efficacy bar for permanent listing. Any payer pathway for PakKeng will need outcome data. Smile Train's STX three-monthly speech records and videos could generate it.
- **The caregiver-plus-SLP model has commercial precedent.** Expressable's design (home programming, weekly practice, therapist messaging) is the same model as PakKeng's.

### Gaps
- I found no Expressable cash prices, patient or SLP counts, revenue, or a profitability statement.
- I found no Otsimo or Speech Blubs revenue from a primary source, and I did not research Little Bee Speech (Articulation Station), Constant Therapy, Lingraphica or PresenceLearning.
- I found no neolexon list price and no paediatric speech DiGA, and I did not check DiGA-like schemes in Asia (Japan, Korea, Thailand).
- I found no case studies of speech-therapy device startups that failed, nor of any Asian cleft-speech technology business.

---

## Q7. Credible market-size estimates for speech therapy and digital speech therapy (global, Asia-Pacific, Thailand), with method noted

### Takeaway
Vendor estimates of the global speech-therapy services market vary tenfold, from about US$4.2B (2024) to US$45B (2025), with growth rates of about 5–9%. Digital or virtual segments are put at about US$1–5B, growing at 15–17% a year. None of these publishers disclose their methods on public pages, and none gives a Thai figure. For PakKeng, a bottom-up count of Thai and regional cleft cohorts multiplied by price is more defensible than any top-down figure.

### Cited Findings (all are vendor estimates; methods are not disclosed on the public pages)
- **Grand View Research:**
  - Global speech-therapy services reach **US$83.4B by 2033, at 9.3% a year (2026–2033)**.
  - The paediatric segment has the largest share (2025), and the "speech and language disorder" indication is 38.8% of revenue (2025).
  - Thailand is listed only as a sub-market, with no figure, and the page does not describe its methodology.
  - A reseller listing of an earlier Grand View report says US$63.8B by 2030 at 9.21% a year, with no base value shown.

  — [Grand View Research press release](https://www.grandviewresearch.com/press-release/global-speech-therapy-services-market); [MarketResearch.com reseller listing](https://marketresearch.com/Grand-View-Research-v4060/Speech-Therapy-Services-Size-Share-36632116)
- **Global Industry Analysts (via Research and Markets / GII):** **US$36.6B in 2024, rising to US$61.8B by 2030 at 9.1% a year.** — [Research and Markets](https://www.researchandmarkets.com/report/speech-therapy); [GII](https://www.giiresearch.com/report/go1773911-speech-therapy-services.html)
- **Fortune Business Insights:** **US$45.21B in 2025, rising to US$77.50B by 2034 at 6.1% a year**; the US market alone was US$4.91B in 2024, growing 7.0% a year. — [FBI global](https://www.fortunebusinessinsights.com/speech-therapy-market-119380); [FBI US](https://www.fortunebusinessinsights.com/press-release/u-s-speech-therapy-market-10752)
- **Market Research Future:** **US$4.18B in 2024, growing 5.46% a year (2025–2035)**, of which the teletherapy segment is **US$1.1B in 2024, rising to US$2.0B by 2035**. — [MRFR](https://marketresearchfuture.com/reports/speech-therapy-service-market-43431)
- **Allied Market Research:** US$9.9B in 2021, rising to US$17B by 2031. — [Allied Market Research](https://www.alliedmarketresearch.com/speech-therapy-market-A31451)
- **Stratistics MRC, digital speech-language therapy:** **US$4.8B in 2026, rising to US$17.2B by 2034 at 17.3% a year**, with North America the largest region. — [GII / Stratistics MRC](https://www.giiresearch.com/report/smrc2111106-digital-speech-language-therapy-market-forecasts.html)
- **Virtual speech therapy ("industry estimates" cited in a Medium post):** US$3.4B in 2024, rising to US$9.2B by 2030 at 15.2% a year. This has the weakest sourcing. — [Medium](https://medium.com/innovation-startups/expressable-brings-speech-therapy-into-the-home-66a12c7d974b)

### Inferences
- **The figures do not agree.** The spread runs from US$4.18B (MRFR) to US$45.2B (FBI). These are definitional differences (services against software, and whether school or hospital therapy is counted), not a measured market, so they should not anchor PakKeng's fundraising.
- **Bottom-up estimate for Thailand.** About 4,000–10,000 children aged 3–12 at 2,500–3,500 THB per child-year (the team's unvalidated pricing) gives a theoretical maximum of **about 10–35 million THB a year**. That is consistent with the team's 8–20 million THB estimate at partial adoption. Falling births (about −10% a year) shrink it over time.
- **Bottom-up estimate for Southeast Asia.** About 10,000–20,000 new cleft births a year, with perhaps half to three-quarters of the cleft-palate cases needing speech therapy (Smile Train's 50–75% claim), and a multi-year treatment window. The regional pool of children who could use the product is likely in the tens of thousands at any time. Revenue per child will be lower outside Thailand, and NGOs such as Smile Train will be the main payer.
- **The global figures are irrelevant to PakKeng's niche.** The cleft-speech niche is a tiny slice of a speech-therapy market dominated by US services. The global numbers mainly show that investors favour payer-reimbursed models.

### Gaps
- I found no Thai or Asia-Pacific speech-therapy market figure from any publisher, and no publisher's methodology document was accessible.
- I found no figures on Thai household spending on private speech therapy or on Thai private speech-therapy session prices (THB per session), which would anchor willingness to pay.
- I found no NHSO (สปสช.) or Thai hospital budget lines for speech therapy for cleft patients.
