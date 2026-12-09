export type SscCglSecKey = 'quant' | 'reason' | 'gk' | 'eng'

export type SscCglSpec = {
  code: string
  subjectId: string
  secKey: SscCglSecKey
  en: string
  hi: string
  options: Array<[string, string]>
  correct: number
  expEn: string
  expHi: string
}

type GkOrEngTuple = readonly [
  en: string,
  hi: string,
  opts: readonly [readonly [string, string], readonly [string, string], readonly [string, string], readonly [string, string]],
  correct: number,
  expEn: string,
  expHi: string,
]

function buildQuant50(subjectId: string): SscCglSpec[] {
  const out: SscCglSpec[] = []
  let num = 1
  const code = () => `SSC200-Q${String(num++).padStart(3, '0')}`

  // 1–10: Algebra x + 1/x = k -> x^2 + 1/x^2
  for (let i = 0; i < 10; i++) {
    const k = 4 + i
    const ans = k * k - 2
    out.push({
      code: code(),
      subjectId,
      secKey: 'quant',
      en: `If x + 1/x = ${k}, find the value of x² + 1/x².`,
      hi: `यदि x + 1/x = ${k} है, तो x² + 1/x² का मान ज्ञात कीजिए।`,
      options: [
        [String(ans - 2), String(ans - 2)],
        [String(ans), String(ans)],
        [String(ans + 2), String(ans + 2)],
        [String(k * k), String(k * k)],
      ],
      correct: 1,
      expEn: `x² + 1/x² = k² - 2 = ${k}² - 2 = ${ans}.`,
      expHi: `x² + 1/x² = k² - 2 = ${k}² - 2 = ${ans}।`,
    })
  }

  // 11–20: Profit & Loss
  const profitPcts = [10, 15, 20, 25, 30, 12, 18, 22, 40, 50] as const
  for (let i = 0; i < 10; i++) {
    const cp = 500 + i * 100
    const pct = profitPcts[i] ?? 20
    const sp = Math.round(cp * (1 + pct / 100))
    out.push({
      code: code(),
      subjectId,
      secKey: 'quant',
      en: `A shopkeeper buys an article for ₹${cp} and sells it at a ${pct}% profit. Find the selling price.`,
      hi: `एक दुकानदार ₹${cp} में एक वस्तु खरीदता है और इसे ${pct}% के लाभ पर बेचता है। विक्रय मूल्य ज्ञात कीजिए।`,
      options: [
        [`₹${sp - 40}`, `₹${sp - 40}`],
        [`₹${sp + 50}`, `₹${sp + 50}`],
        [`₹${sp}`, `₹${sp}`],
        [`₹${sp - 20}`, `₹${sp - 20}`],
      ],
      correct: 2,
      expEn: `Selling Price = ${cp} × (100 + ${pct}) / 100 = ₹${sp}.`,
      expHi: `विक्रय मूल्य = ${cp} × (100 + ${pct}) / 100 = ₹${sp}।`,
    })
  }

  // 21–30: Simple Interest
  const rates = [5, 6, 8, 10, 12, 7, 9, 4, 15, 11] as const
  for (let i = 0; i < 10; i++) {
    const p = 2000 + i * 500
    const r = rates[i] ?? 8
    const t = (i % 3) + 2
    const si = (p * r * t) / 100
    out.push({
      code: code(),
      subjectId,
      secKey: 'quant',
      en: `Find the simple interest on ₹${p} at ${r}% per annum for ${t} years.`,
      hi: `₹${p} पर ${r}% वार्षिक दर से ${t} वर्षों का साधारण ब्याज ज्ञात कीजिए।`,
      options: [
        [`₹${si}`, `₹${si}`],
        [`₹${si + 120}`, `₹${si + 120}`],
        [`₹${si - 80}`, `₹${si - 80}`],
        [`₹${si + 200}`, `₹${si + 200}`],
      ],
      correct: 0,
      expEn: `SI = (${p} × ${r} × ${t}) / 100 = ₹${si}.`,
      expHi: `साधारण ब्याज = (${p} × ${r} × ${t}) / 100 = ₹${si}।`,
    })
  }

  // 31–40: Train Speed (exact integer km/h)
  const trainSpecs: ReadonlyArray<readonly [number, number, number]> = [
    [150, 10, 54],
    [180, 9, 72],
    [200, 8, 90],
    [240, 12, 72],
    [250, 10, 90],
    [300, 15, 72],
    [120, 8, 54],
    [225, 15, 54],
    [270, 9, 108],
    [350, 14, 90],
  ]
  for (const [len, sec, kmh] of trainSpecs) {
    out.push({
      code: code(),
      subjectId,
      secKey: 'quant',
      en: `A train ${len} m long crosses a pole in ${sec} seconds. Find its speed in km/h.`,
      hi: `${len} मीटर लंबी एक ट्रेन एक खंभे को ${sec} सेकंड में पार करती है। इसकी गति किमी/घंटा में ज्ञात कीजिए।`,
      options: [
        [`${kmh - 12} km/h`, `${kmh - 12} किमी/घंटा`],
        [`${kmh} km/h`, `${kmh} किमी/घंटा`],
        [`${kmh + 9} km/h`, `${kmh + 9} किमी/घंटा`],
        [`${kmh + 18} km/h`, `${kmh + 18} किमी/घंटा`],
      ],
      correct: 1,
      expEn: `Speed = (${len}/${sec}) × (18/5) = ${kmh} km/h.`,
      expHi: `गति = (${len}/${sec}) × (18/5) = ${kmh} किमी/घंटा।`,
    })
  }

  // 41–50: Mixed Mensuration, Ratio, Average & Work
  for (let i = 0; i < 5; i++) {
    const side = 11 + i * 3
    const perim = 4 * side
    const area = side * side
    out.push({
      code: code(),
      subjectId,
      secKey: 'quant',
      en: `The perimeter of a square is ${perim} cm. Find its area.`,
      hi: `एक वर्ग का परिमाप ${perim} सेमी है। इसका क्षेत्रफल ज्ञात कीजिए।`,
      options: [
        [`${area - 20} cm²`, `${area - 20} वर्ग सेमी`],
        [`${area + 24} cm²`, `${area + 24} वर्ग सेमी`],
        [`${area} cm²`, `${area} वर्ग सेमी`],
        [`${perim * 2} cm²`, `${perim * 2} वर्ग सेमी`],
      ],
      correct: 2,
      expEn: `Side = ${perim}/4 = ${side} cm ⇒ Area = ${side}² = ${area} cm².`,
      expHi: `भुजा = ${perim}/4 = ${side} सेमी ⇒ क्षेत्रफल = ${area} वर्ग सेमी।`,
    })
  }
  for (let i = 0; i < 5; i++) {
    const mid = 21 + i * 4
    const smallest = mid - 4
    out.push({
      code: code(),
      subjectId,
      secKey: 'quant',
      en: `The average of 5 consecutive odd numbers is ${mid}. What is the smallest number?`,
      hi: `5 क्रमागत विषम संख्याओं का औसत ${mid} है। सबसे छोटी संख्या क्या है?`,
      options: [
        [String(smallest - 2), String(smallest - 2)],
        [String(smallest), String(smallest)],
        [String(smallest + 2), String(smallest + 2)],
        [String(mid), String(mid)],
      ],
      correct: 1,
      expEn: `The middle number equals the average (${mid}), so the numbers are ${smallest}..${mid + 4}. Smallest = ${smallest}.`,
      expHi: `मध्य संख्या औसत (${mid}) होती है, अतः सबसे छोटी संख्या = ${smallest}।`,
    })
  }

  return out
}

function buildReasoning50(subjectId: string): SscCglSpec[] {
  const out: SscCglSpec[] = []
  let num = 51
  const code = () => `SSC200-Q${String(num++).padStart(3, '0')}`

  // 51–60: ×2 + k Number Series
  for (let i = 0; i < 10; i++) {
    const start = 3 + i
    const add = (i % 3) + 1
    const t1 = start
    const t2 = t1 * 2 + add
    const t3 = t2 * 2 + add
    const t4 = t3 * 2 + add
    const ans = t4 * 2 + add
    out.push({
      code: code(),
      subjectId,
      secKey: 'reason',
      en: `Find the next number in the series: ${t1}, ${t2}, ${t3}, ${t4}, ?`,
      hi: `श्रृंखला में अगली संख्या ज्ञात कीजिए: ${t1}, ${t2}, ${t3}, ${t4}, ?`,
      options: [
        [String(ans - 2), String(ans - 2)],
        [String(ans + 1), String(ans + 1)],
        [String(ans), String(ans)],
        [String(ans + 3), String(ans + 3)],
      ],
      correct: 2,
      expEn: `Pattern is ×2 + ${add} at each step ⇒ ${t4} × 2 + ${add} = ${ans}.`,
      expHi: `प्रत्येक चरण में ×2 + ${add} है ⇒ ${t4} × 2 + ${add} = ${ans}।`,
    })
  }

  // 61–70: Word Letter Sum Coding (A=1..Z=26)
  const words = ['CAT', 'BAT', 'DOG', 'PEN', 'SUN', 'CAR', 'BUS', 'TOP', 'RED', 'MAT'] as const
  const wordVal = (w: string) => [...w].reduce((s, ch) => s + (ch.charCodeAt(0) - 64), 0)
  for (let i = 0; i < words.length; i++) {
    const w = words[i] ?? 'CAT'
    const refWord = words[(i + 1) % words.length] ?? 'BAT'
    const ans = wordVal(w)
    out.push({
      code: code(),
      subjectId,
      secKey: 'reason',
      en: `If ${refWord} is coded as ${wordVal(refWord)} (using A=1, B=2…), how is ${w} coded?`,
      hi: `यदि ${refWord} को ${wordVal(refWord)} लिखा जाता है (A=1, B=2…), तो ${w} को कैसे लिखा जाएगा?`,
      options: [
        [String(ans), String(ans)],
        [String(ans + 2), String(ans + 2)],
        [String(ans - 3), String(ans - 3)],
        [String(ans + 4), String(ans + 4)],
      ],
      correct: 0,
      expEn: `Sum of alphabetical positions in "${w}" = ${ans}.`,
      expHi: `"${w}" के अक्षरों के स्थानीय मानों का योग = ${ans}।`,
    })
  }

  // 71–80: Row Ranking Problems
  for (let i = 0; i < 10; i++) {
    const left = 9 + i * 2
    const right = 14 + i
    const total = left + right - 1
    out.push({
      code: code(),
      subjectId,
      secKey: 'reason',
      en: `In a row of students, Aman is ${left}th from the left and ${right}th from the right. Total students in the row:`,
      hi: `छात्रों की एक पंक्ति में अमन बाएँ से ${left}वें और दाएँ से ${right}वें स्थान पर है। पंक्ति में कुल छात्र कितने हैं?`,
      options: [
        [String(total + 1), String(total + 1)],
        [String(total), String(total)],
        [String(total - 1), String(total - 1)],
        [String(total + 2), String(total + 2)],
      ],
      correct: 1,
      expEn: `Total = ${left} + ${right} - 1 = ${total}.`,
      expHi: `कुल छात्र = ${left} + ${right} - 1 = ${total}।`,
    })
  }

  // 81–90: Direction Distance (Pythagorean triples)
  const triples: ReadonlyArray<readonly [number, number, number]> = [
    [3, 4, 5],
    [5, 12, 13],
    [6, 8, 10],
    [8, 15, 17],
    [7, 24, 25],
    [9, 12, 15],
    [12, 16, 20],
    [15, 20, 25],
    [10, 24, 26],
    [12, 35, 37],
  ]
  for (const [a, b, c] of triples) {
    out.push({
      code: code(),
      subjectId,
      secKey: 'reason',
      en: `Ravi walks ${a} km North, then turns right and walks ${b} km East. How far is he from the starting point?`,
      hi: `रवि ${a} किमी उत्तर चलता है, फिर दाएँ मुड़कर ${b} किमी पूर्व चलता है। वह प्रारंभिक बिंदु से कितनी दूर है?`,
      options: [
        [`${a + b} km`, `${a + b} किमी`],
        [`${c - 2} km`, `${c - 2} किमी`],
        [`${c + 2} km`, `${c + 2} किमी`],
        [`${c} km`, `${c} किमी`],
      ],
      correct: 3,
      expEn: `Shortest distance = √(${a}² + ${b}²) = ${c} km.`,
      expHi: `न्यूनतम दूरी = √(${a}² + ${b}²) = ${c} किमी।`,
    })
  }

  // 91–100: Analogies, Odd-One-Out & Logical Sequence
  const miscReasoning: readonly GkOrEngTuple[] = [
    ['Doctor : Hospital :: Teacher : ?', 'डॉक्टर : अस्पताल :: शिक्षक : ?', [['Court', 'न्यायालय'], ['School', 'विद्यालय'], ['Bank', 'बैंक'], ['Factory', 'कारखाना']], 1, 'A Teacher works at a School.', 'शिक्षक विद्यालय में कार्य करता है।'],
    ['Book : Pages :: Tree : ?', 'किताब : पन्ने :: पेड़ : ?', [['Forest', 'जंगल'], ['Leaves', 'पत्तियाँ'], ['Soil', 'मिट्टी'], ['Cloud', 'बादल']], 1, 'Leaves are integral parts of a tree.', 'पेड़ में पत्तियाँ होती हैं।'],
    ['Select the odd one out: 121, 144, 169, 195', 'विषम चुनें: 121, 144, 169, 195', [['121', '121'], ['144', '144'], ['169', '169'], ['195', '195']], 3, '195 is not a perfect square.', '195 पूर्ण वर्ग नहीं है।'],
    ['Select the odd word: Copper, Iron, Aluminum, Diamond', 'असंगत चुनें: तांबा, लोहा, एल्यूमीनियम, हीरा', [['Copper', 'तांबा'], ['Iron', 'लोहा'], ['Aluminum', 'एल्यूमीनियम'], ['Diamond', 'हीरा']], 3, 'Diamond is a non-metal; others are metals.', 'हीरा अधातु है।'],
    ['Complete letter pair series: AZ, BY, CX, DW, ?', 'श्रृंखला पूरी करें: AZ, BY, CX, DW, ?', [['EU', 'EU'], ['EV', 'EV'], ['FU', 'FU'], ['EW', 'EW']], 1, 'Opposite letter pairs ⇒ EV.', 'विपरीत अक्षर युग्म ⇒ EV।'],
    ['If "+" means "×" and "−" means "÷", evaluate: 16 − 4 + 3', 'यदि "+" का अर्थ "×" व "−" का "÷" है: 16 − 4 + 3 = ?', [['12', '12'], ['15', '15'], ['9', '9'], ['16', '16']], 0, '16 ÷ 4 × 3 = 12.', '16 ÷ 4 × 3 = 12।'],
    ['Find the missing number: 3, 9, 27, 81, ?', 'लुप्त संख्या: 3, 9, 27, 81, ?', [['162', '162'], ['216', '216'], ['243', '243'], ['324', '324']], 2, '3⁵ = 243.', '3⁵ = 243।'],
    ['If 1st March is Monday, what day is 22nd March of the same year?', 'यदि 1 मार्च को सोमवार है, तो 22 मार्च को कौन-सा दिन होगा?', [['Sunday', 'रविवार'], ['Monday', 'सोमवार'], ['Tuesday', 'मंगलवार'], ['Friday', 'शुक्रवार']], 1, '21 days later (3 weeks) = Monday.', '21 दिन बाद पुनः सोमवार।'],
    ['Logical order: 1. Plant 2. Seed 3. Fruit 4. Flower', 'तार्किक क्रम: 1. पौधा 2. बीज 3. फल 4. फूल', [['2, 1, 4, 3', '2, 1, 4, 3'], ['2, 4, 1, 3', '2, 4, 1, 3'], ['1, 2, 4, 3', '1, 2, 4, 3'], ['2, 1, 3, 4', '2, 1, 3, 4']], 0, 'Seed → Plant → Flower → Fruit.', 'बीज → पौधा → फूल → फल।'],
    ['If PEN is coded QFO, how is INK coded?', 'यदि PEN = QFO है, तो INK का कूट क्या होगा?', [['JOL', 'JOL'], ['JOM', 'JOM'], ['HML', 'HML'], ['KOL', 'KOL']], 0, 'Shift +1 per letter ⇒ JOL.', '+1 अक्षर बढ़ाने पर JOL।'],
  ]
  for (const [en, hi, opts, correct, expEn, expHi] of miscReasoning) {
    out.push({ code: code(), subjectId, secKey: 'reason', en, hi, options: opts.map(([a, b]) => [a, b]), correct, expEn, expHi })
  }

  return out
}

const GK_50_TUPLES: readonly GkOrEngTuple[] = [
  ['Which Article abolishes Untouchability?', 'कौन-सा अनुच्छेद अस्पृश्यता समाप्त करता है?', [['Article 14', 'अनुच्छेद 14'], ['Article 17', 'अनुच्छेद 17'], ['Article 19', 'अनुच्छेद 19'], ['Article 21', 'अनुच्छेद 21']], 1, 'Article 17 abolishes untouchability.', 'अनुच्छेद 17 अस्पृश्यता समाप्त करता है।'],
  ['Which river is called "Dakshin Ganga"?', 'किस नदी को "दक्षिण गंगा" कहा जाता है?', [['Krishna', 'कृष्णा'], ['Kaveri', 'कावेरी'], ['Godavari', 'गोदावरी'], ['Narmada', 'नर्मदा']], 2, 'Godavari is known as Dakshin Ganga.', 'गोदावरी को दक्षिण गंगा कहा जाता है।'],
  ['Who chaired the Constitution Drafting Committee?', 'संविधान की प्रारूप समिति के अध्यक्ष कौन थे?', [['Rajendra Prasad', 'राजेंद्र प्रसाद'], ['B. R. Ambedkar', 'बी. आर. अंबेडकर'], ['J. Nehru', 'जवाहरलाल नेहरू'], ['Sardar Patel', 'सरदार पटेल']], 1, 'Dr. B. R. Ambedkar.', 'डॉ. बी. आर. अंबेडकर।'],
  ['SI unit of Electric Current:', 'विद्युत धारा का SI मात्रक:', [['Volt', 'वोल्ट'], ['Ohm', 'ओम'], ['Ampere', 'एम्पीयर'], ['Watt', 'वाट']], 2, 'Measured in Amperes (A).', 'एम्पीयर (A)।'],
  ['Scurvy is caused by deficiency of:', 'स्कर्वी रोग किसकी कमी से होता है?', [['Vitamin A', 'विटामिन A'], ['Vitamin B1', 'विटामिन B1'], ['Vitamin C', 'विटामिन C'], ['Vitamin D', 'विटामिन D']], 2, 'Vitamin C (Ascorbic Acid).', 'विटामिन C।'],
  ['Kaziranga National Park is famous for:', 'काजीरंगा राष्ट्रीय उद्यान किसके लिए प्रसिद्ध है?', [['Asiatic Lion', 'एशियाई शेर'], ['One-horned Rhino', 'एक सींग वाला गैंडा'], ['Snow Leopard', 'हिम तेंदुआ'], ['Tiger', 'बाघ']], 1, 'Great One-horned Rhinoceros.', 'एक सींग वाला गैंडा।'],
  ['Who regulates monetary policy in India?', 'भारत में मौद्रिक नीति कौन नियंत्रित करता है?', [['SEBI', 'सेबी'], ['NITI Aayog', 'नीति आयोग'], ['RBI', 'भारतीय रिज़र्व बैंक'], ['NABARD', 'नाबार्ड']], 2, 'Reserve Bank of India (RBI).', 'भारतीय रिज़र्व बैंक (RBI)।'],
  ['Which planet is called Morning & Evening Star?', 'किसे भोर और सांझ का तारा कहते हैं?', [['Mercury', 'बुध'], ['Venus', 'शुक्र'], ['Mars', 'मंगल'], ['Jupiter', 'बृहस्पति']], 1, 'Venus is the brightest planet.', 'शुक्र ग्रह।'],
  ['Year of Dandi March:', 'दांडी मार्च किस वर्ष हुआ?', [['1920', '1920'], ['1930', '1930'], ['1942', '1942'], ['1919', '1919']], 1, 'Salt Satyagraha took place in 1930.', '1930 में।'],
  ['Most abundant gas in Earth\'s atmosphere:', 'पृथ्वी के वायुमंडल में सर्वाधिक गैस:', [['Oxygen', 'ऑक्सीजन'], ['CO₂', 'कार्बन डाइऑक्साइड'], ['Nitrogen', 'नाइट्रोजन'], ['Argon', 'आर्गन']], 2, 'Nitrogen (~78%).', 'नाइट्रोजन (~78%)।'],
  ['Minimum age to become President of India:', 'भारत के राष्ट्रपति बनने की न्यूनतम आयु:', [['25 years', '25 वर्ष'], ['30 years', '30 वर्ष'], ['35 years', '35 वर्ष'], ['40 years', '40 वर्ष']], 2, 'Article 58 specifies 35 years.', '35 वर्ष।'],
  ['Fundamental Duties were added by which Amendment?', 'मौलिक कर्तव्य किस संविधान संशोधन से जोड़े गए?', [['42nd Amendment', '42वाँ संशोधन'], ['44th Amendment', '44वाँ संशोधन'], ['73rd Amendment', '73वाँ संशोधन'], ['86th Amendment', '86वाँ संशोधन']], 0, '42nd Amendment Act, 1976.', '42वाँ संशोधन 1976।'],
  ['Chemical symbol of Gold:', 'सोने (Gold) का रासायनिक प्रतीक:', [['Ag', 'Ag'], ['Au', 'Au'], ['Fe', 'Fe'], ['Gd', 'Gd']], 1, 'Au (Aurum).', 'Au।'],
  ['Hardest natural substance on Earth:', 'पृथ्वी पर सबसे कठोर प्राकृतिक पदार्थ:', [['Quartz', 'क्वार्ट्ज़'], ['Platinum', 'प्लैटिनम'], ['Diamond', 'हीरा'], ['Titanium', 'टाइटेनियम']], 2, 'Diamond.', 'हीरा।'],
  ['Instrument used to measure atmospheric pressure:', 'वायुमंडलीय दाब मापने का यंत्र:', [['Thermometer', 'थर्मामीटर'], ['Barometer', 'बैरोमीटर'], ['Anemometer', 'एनीमोमीटर'], ['Hygrometer', 'हाइग्रोमीटर']], 1, 'Barometer.', 'बैरोमीटर।'],
  ['Powerhouse of the cell:', 'कोशिका का ऊर्जा गृह (Powerhouse):', [['Nucleus', 'केंद्रक'], ['Ribosome', 'राइबोसोम'], ['Mitochondria', 'माइटोकॉन्ड्रिया'], ['Golgi Body', 'गॉल्जीकाय']], 2, 'Mitochondria.', 'माइटोकॉन्ड्रिया।'],
  ['Largest gland in human body:', 'मानव शरीर की सबसे बड़ी ग्रंथि:', [['Pancreas', 'अग्न्याशय'], ['Thyroid', 'थायरॉइड'], ['Liver', 'यकृत (Liver)'], ['Pituitary', 'पीयूष ग्रंथि']], 2, 'Liver.', 'यकृत।'],
  ['Vitamin D deficiency causes:', 'विटामिन D की कमी से कौन-सा रोग होता है?', [['Beriberi', 'बेरीबेरी'], ['Rickets', 'रिकेट्स (सूखा रोग)'], ['Goitre', 'घेंघा'], ['Anaemia', 'एनीमिया']], 1, 'Rickets in children.', 'रिकेट्स।'],
  ['Father of the Indian Constitution:', 'भारतीय संविधान के जनक:', [['B. N. Rau', 'बी. एन. राव'], ['B. R. Ambedkar', 'बी. आर. अंबेडकर'], ['M. Gandhi', 'महात्मा गांधी'], ['A. K. Ayyar', 'अल्लादि अय्यर']], 1, 'Dr. B. R. Ambedkar.', 'डॉ. बी. आर. अंबेडकर।'],
  ['Founder of Arya Samaj (1875):', 'आर्य समाज के संस्थापक कौन थे?', [['Raja Ram Mohan Roy', 'राजा राममोहन राय'], ['Swami Dayananda Saraswati', 'स्वामी दयानंद सरस्वती'], ['Swami Vivekananda', 'स्वामी विवेकानंद'], ['Jyotiba Phule', 'ज्योतिबा फुले']], 1, 'Swami Dayananda Saraswati in 1875.', 'स्वामी दयानंद सरस्वती।'],
  ['Battle of Plassey took place in:', 'प्लासी का युद्ध कब हुआ था?', [['1757', '1757'], ['1764', '1764'], ['1761', '1761'], ['1857', '1857']], 0, '23 June 1757.', '1757 में।'],
  ['Kuchipudi classical dance belongs to:', 'कुचिपुड़ी शास्त्रीय नृत्य किस राज्य से है?', [['Kerala', 'केरल'], ['Tamil Nadu', 'तमिलनाडु'], ['Andhra Pradesh', 'आंध्र प्रदेश'], ['Odisha', 'ओडिशा']], 2, 'Andhra Pradesh.', 'आंध्र प्रदेश।'],
  ['Kathakali dance form belongs to:', 'कथकली नृत्य किस राज्य से संबंधित है?', [['Kerala', 'केरल'], ['Karnataka', 'कर्नाटक'], ['Assam', 'असम'], ['Manipur', 'मणिपुर']], 0, 'Kerala.', 'केरल।'],
  ['Bharatanatyam originates from:', 'भरतनाट्यम की उत्पत्ति किस राज्य से हुई?', [['Odisha', 'ओडिशा'], ['Tamil Nadu', 'तमिलनाडु'], ['Kerala', 'केरल'], ['Gujarat', 'गुजरात']], 1, 'Tamil Nadu.', 'तमिलनाडु।'],
  ['Hirakud Dam is built across which river?', 'हीराकुंड बांध किस नदी पर बना है?', [['Godavari', 'गोदावरी'], ['Mahanadi', 'महानदी'], ['Sutlej', 'सतलुज'], ['Kaveri', 'कावेरी']], 1, 'Mahanadi in Odisha.', 'महानदी (ओडिशा)।'],
  ['Longest river flowing completely inside India:', 'भारत के भीतर पूर्णतः बहने वाली सबसे लंबी नदी:', [['Brahmaputra', 'ब्रह्मपुत्र'], ['Indus', 'सिंधु'], ['Godavari', 'गोदावरी'], ['Ganga', 'गंगा']], 3, 'Ganga (2,525 km).', 'गंगा नदी।'],
  ['Tropic of Cancer passes through how many Indian states?', 'कर्क रेखा भारत के कितने राज्यों से गुजरती है?', [['6', '6'], ['7', '7'], ['8', '8'], ['9', '9']], 2, '8 states.', '8 राज्यों से।'],
  ['Study of Fungi is called:', 'कवक (Fungi) के अध्ययन को क्या कहते हैं?', [['Phycology', 'फाइकोलॉजी'], ['Mycology', 'माइकोलॉजी'], ['Virology', 'वायरोलॉजी'], ['Entomology', 'एंटोमोलॉजी']], 1, 'Mycology.', 'माइकोलॉजी।'],
  ['Acid present in Vinegar:', 'सिरके (Vinegar) में कौन-सा अम्ल पाया जाता है?', [['Citric Acid', 'सिट्रिक अम्ल'], ['Acetic Acid', 'एसिटिक अम्ल'], ['Lactic Acid', 'लैक्टिक अम्ल'], ['Formic Acid', 'फॉर्मिक अम्ल']], 1, 'Acetic Acid.', 'एसिटिक अम्ल।'],
  ['pH value of pure water at 25°C:', 'शुद्ध जल का pH मान:', [['5', '5'], ['7', '7'], ['9', '9'], ['14', '14']], 1, 'Pure water is neutral (pH 7).', 'शुद्ध जल उदासीन (pH 7) होता है।'],
  ['Speed of light in vacuum:', 'निर्वात में प्रकाश की चाल:', [['3 × 10⁶ m/s', '3 × 10⁶ मी/से'], ['3 × 10⁸ m/s', '3 × 10⁸ मी/से'], ['3 × 10¹⁰ m/s', '3 × 10¹⁰ मी/से'], ['1.5 × 10⁸ m/s', '1.5 × 10⁸ मी/से']], 1, '3 × 10⁸ m/s.', '3 × 10⁸ मी/से।'],
  ['SI unit of Frequency:', 'आवृत्ति (Frequency) का SI मात्रक:', [['Joule', 'जूल'], ['Hertz', 'हर्ट्ज़'], ['Newton', 'न्यूटन'], ['Pascal', 'पास्कल']], 1, 'Hertz (Hz).', 'हर्ट्ज़।'],
  ['Universal Donor blood group:', 'सर्वदाता (Universal Donor) रक्त समूह:', [['AB+', 'AB+'], ['O−', 'O−'], ['A+', 'A+'], ['B−', 'B−']], 1, 'O negative.', 'O निगेटिव।'],
  ['Number of chambers in human heart:', 'मानव हृदय में कितने कोष्ठ होते हैं?', [['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']], 2, '4 chambers.', '4 कोष्ठ।'],
  ['Which article deals with Financial Emergency?', 'वित्तीय आपातकाल किस अनुच्छेद से संबंधित है?', [['Article 352', 'अनुच्छेद 352'], ['Article 356', 'अनुच्छेद 356'], ['Article 360', 'अनुच्छेद 360'], ['Article 368', 'अनुच्छेद 368']], 2, 'Article 360.', 'अनुच्छेद 360।'],
  ['Who elects the Vice-President of India?', 'उपराष्ट्रपति का चुनाव कौन करता है?', [['Lok Sabha only', 'केवल लोकसभा'], ['Members of both Houses of Parliament', 'संसद के दोनों सदनों के सदस्य'], ['State Assemblies', 'राज्य विधानसभाएँ'], ['Supreme Court', 'सर्वोच्च न्यायालय']], 1, 'Electoral college of Lok Sabha & Rajya Sabha.', 'संसद के दोनों सदनों के सदस्य।'],
  ['Quit India Movement began in:', 'भारत छोड़ो आंदोलन किस वर्ष शुरू हुआ?', [['1930', '1930'], ['1939', '1939'], ['1942', '1942'], ['1946', '1946']], 2, 'August 1942.', 'अगस्त 1942।'],
  ['First Governor-General of Independent India:', 'स्वतंत्र भारत के प्रथम गवर्नर जनरल:', [['C. Rajagopalachari', 'सी. राजगोपालाचारी'], ['Lord Mountbatten', 'लॉर्ड माउंटबेटन'], ['Dr. Rajendra Prasad', 'डॉ. राजेंद्र प्रसाद'], ['Lord Wavell', 'लॉर्ड वेवेल']], 1, 'Lord Mountbatten.', 'लॉर्ड माउंटबेटन।'],
  ['Author of "Discovery of India":', '"डिस्कवरी ऑफ इंडिया" के लेखक:', [['Rabindranath Tagore', 'रवींद्रनाथ टैगोर'], ['Jawaharlal Nehru', 'जवाहरलाल नेहरू'], ['Subhas Chandra Bose', 'सुभाष चंद्र बोस'], ['S. Radhakrishnan', 'एस. राधाकृष्णन']], 1, 'Jawaharlal Nehru.', 'जवाहरलाल नेहरू।'],
  ['Capital of Mizoram:', 'मिज़ोरम की राजधानी:', [['Kohima', 'कोहिमा'], ['Aizawl', 'आइज़ोल'], ['Imphal', 'इम्फाल'], ['Agartala', 'अगरतला']], 1, 'Aizawl.', 'आइज़ोल।'],
  ['Smallest planet in the Solar System:', 'सौरमंडल का सबसे छोटा ग्रह:', [['Mars', 'मंगल'], ['Mercury', 'बुध'], ['Venus', 'शुक्र'], ['Neptune', 'वरुण']], 1, 'Mercury.', 'बुध।'],
  ['Closest layer of atmosphere to Earth surface:', 'पृथ्वी की सतह के सबसे निकट वायुमंडलीय परत:', [['Stratosphere', 'समताप मंडल'], ['Troposphere', 'क्षोभ मंडल'], ['Mesosphere', 'मध्य मंडल'], ['Thermosphere', 'ताप मंडल']], 1, 'Troposphere.', 'क्षोभ मंडल।'],
  ['GST Council in India is chaired by:', 'GST परिषद की अध्यक्षता कौन करता है?', [['Prime Minister', 'प्रधानमंत्री'], ['Union Finance Minister', 'केंद्रीय वित्त मंत्री'], ['RBI Governor', 'RBI गवर्नर'], ['Cabinet Secretary', 'कैबिनेट सचिव']], 1, 'Union Finance Minister.', 'केंद्रीय वित्त मंत्री।'],
  ['NITI Aayog replaced Planning Commission in:', 'नीति आयोग की स्थापना किस वर्ष हुई?', [['2014', '2014'], ['2015', '2015'], ['2016', '2016'], ['2017', '2017']], 1, '1 January 2015.', '1 जनवरी 2015।'],
  ['Headquarters of UNESCO is located in:', 'यूनेस्को (UNESCO) का मुख्यालय कहाँ स्थित है?', [['Geneva', 'जिनेवा'], ['Paris', 'पेरिस'], ['Vienna', 'वियना'], ['New York', 'न्यूयॉर्क']], 1, 'Paris, France.', 'पेरिस, फ्रांस।'],
  ['Dronacharya Award is given for excellence in:', 'द्रोणाचार्य पुरस्कार किस क्षेत्र में दिया जाता है?', [['Literature', 'साहित्य'], ['Sports Coaching', 'खेल प्रशिक्षण'], ['Medicine', 'चिकित्सा'], ['Cinema', 'सिनेमा']], 1, 'Outstanding coaches in sports.', 'खेल प्रशिक्षण (कोच)।'],
  ['First Indian to win a Nobel Prize:', 'नोबेल पुरस्कार जीतने वाले प्रथम भारतीय:', [['C. V. Raman', 'सी. वी. रमन'], ['Rabindranath Tagore', 'रवींद्रनाथ टैगोर'], ['Amartya Sen', 'अमर्त्य सेन'], ['H. G. Khorana', 'हरगोबिंद खुराना']], 1, 'Rabindranath Tagore (1913, Literature).', 'रवींद्रनाथ टैगोर (1913)।'],
  ['Kailashnath Temple at Ellora was built by:', 'एलोरा का कैलाशनाथ मंदिर किसने बनवाया?', [['Cholas', 'चोल वंश'], ['Pallavas', 'पल्लव वंश'], ['Rashtrakutas (Krishna I)', 'राष्ट्रकूट (कृष्ण प्रथम)'], ['Guptas', 'गुप्त वंश']], 2, 'Rashtrakuta king Krishna I.', 'राष्ट्रकूट राजा कृष्ण प्रथम।'],
  ['Gas filled in electric bulbs normally:', 'बिजली के बल्बों में सामान्यतः भरी जाने वाली गैस:', [['Oxygen', 'ऑक्सीजन'], ['Argon', 'आर्गन'], ['Hydrogen', 'हाइड्रोजन'], ['Chlorine', 'क्लोरीन']], 1, 'Inert gas Argon (or Nitrogen).', 'अक्रिय गैस आर्गन।'],
  ['National Voters\' Day is celebrated on:', 'राष्ट्रीय मतदाता दिवस कब मनाया जाता है?', [['24 January', '24 जनवरी'], ['25 January', '25 जनवरी'], ['26 January', '26 जनवरी'], ['15 August', '15 अगस्त']], 1, '25 January every year.', '25 जनवरी।'],
]

const ENG_50_TUPLES: readonly GkOrEngTuple[] = [
  ['Synonym of "DILIGENT":', '"DILIGENT" का समानार्थी चुनें:', [['Lazy', 'Lazy'], ['Industrious', 'Industrious'], ['Careless', 'Careless'], ['Timid', 'Timid']], 1, '"Diligent" means hardworking/Industrious.', '"Diligent" का अर्थ परिश्रमी होता है।'],
  ['Antonym of "BENEVOLENT":', '"BENEVOLENT" का विलोम चुनें:', [['Kind', 'Kind'], ['Generous', 'Generous'], ['Malevolent', 'Malevolent'], ['Helpful', 'Helpful']], 2, '"Malevolent" means wishing harm.', 'विलोम Malevolent है।'],
  ['One-word: "One who speaks many languages":', 'एक शब्द: "कई भाषाएँ बोलने वाला":', [['Polyglot', 'Polyglot'], ['Pedant', 'Pedant'], ['Optimist', 'Optimist'], ['Stoic', 'Stoic']], 0, 'Polyglot.', 'Polyglot।'],
  ['Idiom: "To spill the beans":', 'मुहावरा: "To spill the beans":', [['To cook', 'खाना बनाना'], ['To reveal a secret', 'रहस्य उजागर करना'], ['To waste time', 'समय गँवाना'], ['To quarrel', 'झगड़ना']], 1, 'Means disclosing a secret.', 'गुप्त बात उजागर करना।'],
  ['Choose the correctly spelt word:', 'सही वर्तनी चुनें:', [['Accomodation', 'Accomodation'], ['Acommodation', 'Acommodation'], ['Accommodation', 'Accommodation'], ['Accommodetion', 'Accommodetion']], 2, 'Double c, double m: Accommodation.', 'Accommodation।'],
  ['Neither the manager nor the staff _____ ready.', 'Neither the manager nor the staff _____ ready.', [['is', 'is'], ['were', 'were'], ['has', 'has'], ['was', 'was']], 1, 'Plural sense/nearer subject → were.', 'were।'],
  ['Passive of "She writes a letter.":', '"She writes a letter." का Passive:', [['A letter was written by her.', 'A letter was written by her.'], ['A letter is written by her.', 'A letter is written by her.'], ['A letter is being written by her.', 'A letter is being written by her.'], ['A letter has written by her.', 'A letter has written by her.']], 1, '"is written by her".', 'is written by her।'],
  ['Synonym of "PRUDENT":', '"PRUDENT" का समानार्थी:', [['Reckless', 'Reckless'], ['Wise', 'Wise'], ['Greedy', 'Greedy'], ['Hasty', 'Hasty']], 1, 'Wise/Cautious.', 'Wise।'],
  ['One-word: "That which cannot be read":', '"जिसे पढ़ा न जा सके":', [['Inaudible', 'Inaudible'], ['Illegible', 'Illegible'], ['Invisible', 'Invisible'], ['Infallible', 'Infallible']], 1, 'Illegible.', 'Illegible।'],
  ['He is proficient _____ Mathematics.', 'He is proficient _____ Mathematics.', [['on', 'on'], ['in', 'in'], ['into', 'into'], ['by', 'by']], 1, '"proficient in".', 'in।'],
  ['Synonym of "ABUNDANT":', '"ABUNDANT" का समानार्थी:', [['Scarce', 'Scarce'], ['Plentiful', 'Plentiful'], ['Fragile', 'Fragile'], ['Trivial', 'Trivial']], 1, 'Plentiful.', 'Plentiful।'],
  ['Antonym of "OPTIMIST":', '"OPTIMIST" का विलोम:', [['Idealist', 'Idealist'], ['Pessimist', 'Pessimist'], ['Realist', 'Realist'], ['Fatalist', 'Fatalist']], 1, 'Pessimist.', 'Pessimist।'],
  ['One-word: "A life history written by oneself":', '"स्वयं लिखी गई जीवनी":', [['Biography', 'Biography'], ['Autobiography', 'Autobiography'], ['Memoir', 'Memoir'], ['Chronicle', 'Chronicle']], 1, 'Autobiography.', 'Autobiography।'],
  ['Idiom: "Once in a blue moon":', 'मुहावरा: "Once in a blue moon":', [['Very frequently', 'बार-बार'], ['Very rarely', 'ईद का चाँद (बहुत कम)'], ['Every night', 'हर रात'], ['Under moonlight', 'चाँदनी में']], 1, 'Very rarely.', 'बहुत कम होना।'],
  ['Correctly spelt word:', 'सही वर्तनी चुनें:', [['Embarassment', 'Embarassment'], ['Embarrassment', 'Embarrassment'], ['Embarasment', 'Embarasment'], ['Embarresment', 'Embarresment']], 1, 'Double r, double s: Embarrassment.', 'Embarrassment।'],
  ['Synonym of "CANDID":', '"CANDID" का समानार्थी:', [['Secretive', 'Secretive'], ['Frank', 'Frank'], ['Cunning', 'Cunning'], ['Vague', 'Vague']], 1, 'Frank / Honest.', 'Frank।'],
  ['Antonym of "ARTIFICIAL":', '"ARTIFICIAL" का विलोम:', [['Synthetic', 'Synthetic'], ['Natural', 'Natural'], ['Fake', 'Fake'], ['Modern', 'Modern']], 1, 'Natural.', 'Natural।'],
  ['One-word: "One who never drinks alcohol":', '"जो कभी मदिरा न पीता हो":', [['Teetotaler', 'Teetotaler'], ['Vegetarian', 'Vegetarian'], ['Celibate', 'Celibate'], ['Ascetic', 'Ascetic']], 0, 'Teetotaler.', 'Teetotaler।'],
  ['Idiom: "To hit the nail on the head":', 'मुहावरा: "To hit the nail on the head":', [['To cause injury', 'चोट पहुँचाना'], ['To say the exact right thing', 'बिलकुल सही बात कहना'], ['To build furniture', 'फर्नीचर बनाना'], ['To miss a target', 'लक्ष्य चूकना']], 1, 'Exact accuracy.', 'सटीक बात कहना।'],
  ['Correctly spelt word:', 'सही वर्तनी चुनें:', [['Separate', 'Separate'], ['Seperate', 'Seperate'], ['Separete', 'Separete'], ['Seperat', 'Seperat']], 0, 'Separate.', 'Separate।'],
  ['Each of the boys _____ given a prize.', 'Each of the boys _____ given a prize.', [['were', 'were'], ['are', 'are'], ['was', 'was'], ['have', 'have']], 2, '"Each of..." takes singular verb "was".', 'was।'],
  ['She prefers tea _____ coffee.', 'She prefers tea _____ coffee.', [['than', 'than'], ['to', 'to'], ['over', 'over'], ['from', 'from']], 1, '"prefer" takes "to".', 'prefer के साथ to आता है।'],
  ['Synonym of "ENORMOUS":', '"ENORMOUS" का समानार्थी:', [['Tiny', 'Tiny'], ['Huge', 'Huge'], ['Weak', 'Weak'], ['Narrow', 'Narrow']], 1, 'Huge/Immense.', 'Huge।'],
  ['Antonym of "ANCIENT":', '"ANCIENT" का विलोम:', [['Old', 'Old'], ['Modern', 'Modern'], ['Historic', 'Historic'], ['Antique', 'Antique']], 1, 'Modern.', 'Modern।'],
  ['One-word: "A place where birds are kept":', '"जहाँ पक्षी रखे जाते हैं":', [['Apiary', 'Apiary'], ['Aviary', 'Aviary'], ['Aquarium', 'Aquarium'], ['Sanctuary', 'Sanctuary']], 1, 'Aviary (Apiary is for bees).', 'Aviary।'],
  ['Idiom: "A blessing in disguise":', 'मुहावरा: "A blessing in disguise":', [['A curse', 'अभिशाप'], ['Something good that seemed bad initially', 'छिपा हुआ वरदान'], ['A secret enemy', 'गुप्त शत्रु'], ['Pure luck', 'संयोग']], 1, 'Hidden good outcome.', 'छिपा हुआ वरदान।'],
  ['Correctly spelt word:', 'सही वर्तनी चुनें:', [['Millennium', 'Millennium'], ['Milennium', 'Milennium'], ['Millenium', 'Millenium'], ['Millenniam', 'Millenniam']], 0, 'Double l, double n: Millennium.', 'Millennium।'],
  ['Passive of "The police caught the thief.":', '"The police caught the thief." का Passive:', [['The thief was caught by the police.', 'The thief was caught by the police.'], ['The thief is caught by the police.', 'The thief is caught by the police.'], ['The thief had caught by the police.', 'The thief had caught by the police.'], ['The thief were caught by the police.', 'The thief were caught by the police.']], 0, 'Past simple → was caught.', 'was caught।'],
  ['Synonym of "FEEBLE":', '"FEEBLE" का समानार्थी:', [['Strong', 'Strong'], ['Weak', 'Weak'], ['Active', 'Active'], ['Sharp', 'Sharp']], 1, 'Weak.', 'Weak।'],
  ['Antonym of "TRANSPARENT":', '"TRANSPARENT" का विलोम:', [['Clear', 'Clear'], ['Opaque', 'Opaque'], ['Lucid', 'Lucid'], ['Visible', 'Visible']], 1, 'Opaque.', 'Opaque।'],
  ['One-word: "Study of stars and celestial bodies":', '"तारों और खगोलीय पिंडों का अध्ययन":', [['Astrology', 'Astrology'], ['Astronomy', 'Astronomy'], ['Geology', 'Geology'], ['Botany', 'Botany']], 1, 'Astronomy.', 'Astronomy।'],
  ['Idiom: "Break a leg":', 'मुहावरा: "Break a leg":', [['Get injured', 'चोट लगना'], ['Good luck', 'शुभकामनाएँ देना'], ['Run fast', 'तेज़ भागना'], ['Quit', 'छोड़ देना']], 1, 'Means wishing good luck.', 'शुभकामनाएँ।'],
  ['Correctly spelt word:', 'सही वर्तनी चुनें:', [['Committee', 'Committee'], ['Comittee', 'Comittee'], ['Commitee', 'Commitee'], ['Comitee', 'Comitee']], 0, 'Double m, t, e: Committee.', 'Committee।'],
  ['He has been living here _____ 2018.', 'He has been living here _____ 2018.', [['for', 'for'], ['since', 'since'], ['from', 'from'], ['during', 'during']], 1, 'Point of time takes "since".', 'since।'],
  ['Synonym of "LETHARGIC":', '"LETHARGIC" का समानार्थी:', [['Energetic', 'Energetic'], ['Sluggish', 'Sluggish'], ['Prompt', 'Prompt'], ['Alert', 'Alert']], 1, 'Sluggish / Inactive.', 'Sluggish।'],
  ['Antonym of "BRAVERY":', '"BRAVERY" का विलोम:', [['Courage', 'Courage'], ['Cowardice', 'Cowardice'], ['Valour', 'Valour'], ['Strength', 'Strength']], 1, 'Cowardice.', 'Cowardice।'],
  ['One-word: "Impossible to satisfy":', '"जिसे संतुष्ट न किया जा सके":', [['Insatiable', 'Insatiable'], ['Incredible', 'Incredible'], ['Ineffable', 'Ineffable'], ['Insolvable', 'Insolvable']], 0, 'Insatiable.', 'Insatiable।'],
  ['Idiom: "Burn the midnight oil":', 'मुहावरा: "Burn the midnight oil":', [['Waste fuel', 'ईंधन बर्बाद करना'], ['Work or study late into the night', 'देर रात तक मेहनत/पढ़ाई करना'], ['Sleep early', 'जल्दी सोना'], ['Start fire', 'आग लगाना']], 1, 'Work late into night.', 'देर रात तक परिश्रम करना।'],
  ['Correctly spelt word:', 'सही वर्तनी चुनें:', [['Lieutenant', 'Lieutenant'], ['Leutenant', 'Leutenant'], ['Lietenent', 'Lietenent'], ['Lieutenent', 'Lieutenent']], 0, 'Lieutenant.', 'Lieutenant।'],
  ['Beware _____ pickpockets in crowded buses.', 'Beware _____ pickpockets in crowded buses.', [['from', 'from'], ['of', 'of'], ['with', 'with'], ['against', 'against']], 1, '"beware of".', 'of।'],
  ['Synonym of "MAGNIFICENT":', '"MAGNIFICENT" का समानार्थी:', [['Ordinary', 'Ordinary'], ['Splendid', 'Splendid'], ['Meagre', 'Meagre'], ['Dull', 'Dull']], 1, 'Splendid.', 'Splendid।'],
  ['Antonym of "HOSTILE":', '"HOSTILE" का विलोम:', [['Aggressive', 'Aggressive'], ['Friendly', 'Friendly'], ['Bitter', 'Bitter'], ['Harsh', 'Harsh']], 1, 'Friendly.', 'Friendly।'],
  ['One-word: "A person who loves mankind":', '"मानवता से प्रेम करने वाला":', [['Misanthrope', 'Misanthrope'], ['Philanthropist', 'Philanthropist'], ['Egoist', 'Egoist'], ['Misogynist', 'Misogynist']], 1, 'Philanthropist.', 'Philanthropist।'],
  ['Idiom: "Call it a day":', 'मुहावरा: "Call it a day":', [['Celebrate morning', 'सुबह मनाना'], ['Stop working for the day', 'आज का काम समाप्त करना'], ['Cancel holiday', 'छुट्टी रद्द करना'], ['Wake up early', 'जल्दी उठना']], 1, 'Finish work for the day.', 'दिन का काम समाप्त करना।'],
  ['Correctly spelt word:', 'सही वर्तनी चुनें:', [['Questionnaire', 'Questionnaire'], ['Questionaire', 'Questionaire'], ['Questinnaire', 'Questinnaire'], ['Questionnare', 'Questionnare']], 0, 'Double n: Questionnaire.', 'Questionnaire।'],
  ['If I _____ you, I would accept the offer.', 'If I _____ you, I would accept the offer.', [['am', 'am'], ['was', 'was'], ['were', 'were'], ['be', 'be']], 2, 'Subjunctive conditional takes "were".', 'were।'],
  ['Synonym of "RELUCTANT":', '"RELUCTANT" का समानार्थी:', [['Eager', 'Eager'], ['Unwilling', 'Unwilling'], ['Ready', 'Ready'], ['Keen', 'Keen']], 1, 'Unwilling / Hesitant.', 'Unwilling।'],
  ['Antonym of "EXPAND":', '"EXPAND" का विलोम:', [['Enlarge', 'Enlarge'], ['Contract', 'Contract'], ['Spread', 'Spread'], ['Extend', 'Extend']], 1, 'Contract.', 'Contract।'],
  ['One-word: "Fear of enclosed spaces":', '"बंद जगहों का डर":', [['Hydrophobia', 'Hydrophobia'], ['Claustrophobia', 'Claustrophobia'], ['Acrophobia', 'Acrophobia'], ['Xenophobia', 'Xenophobia']], 1, 'Claustrophobia.', 'Claustrophobia।'],
  ['Although he worked hard, _____ he failed.', 'Although he worked hard, _____ he failed.', [['but', 'but'], ['yet', 'yet'], ['so', 'so'], ['and', 'and']], 1, '"Although" pairs with "yet" (or nothing), never "but".', '"Although" के साथ "yet" प्रयुक्त होता है।'],
]

export function buildSscCgl200Bank(subjects: {
  quantId: string
  reasoningId: string
  gkId: string
  englishId: string
}): SscCglSpec[] {
  const qBank = buildQuant50(subjects.quantId)
  const rBank = buildReasoning50(subjects.reasoningId)

  let numGk = 101
  const gBank: SscCglSpec[] = GK_50_TUPLES.map(([en, hi, opts, correct, expEn, expHi]) => ({
    code: `SSC200-Q${String(numGk++).padStart(3, '0')}`,
    subjectId: subjects.gkId,
    secKey: 'gk',
    en,
    hi,
    options: opts.map(([a, b]) => [a, b]),
    correct,
    expEn,
    expHi,
  }))

  let numEng = 151
  const eBank: SscCglSpec[] = ENG_50_TUPLES.map(([en, hi, opts, correct, expEn, expHi]) => ({
    code: `SSC200-Q${String(numEng++).padStart(3, '0')}`,
    subjectId: subjects.englishId,
    secKey: 'eng',
    en,
    hi,
    options: opts.map(([a, b]) => [a, b]),
    correct,
    expEn,
    expHi,
  }))

  return [...qBank, ...rBank, ...gBank, ...eBank]
}
