/**
 * Non-destructive CBT seed script (dev/staging only).
 * Populates Subject taxonomy, bilingual/LaTeX/numeric/descriptive questions,
 * connects an existing FreeTest & TestSeries to published Tests with frozen TestVersion,
 * creates an SSC CGL 200-Question (50 per Subject) Free Test Series Mock Test,
 * and creates English & Hindi TypingPassages.
 *
 * Usage: npm run db:seed:cbt
 */
import { createPrisma } from '../../src/lib/db.js'
import { publishTest } from '../../src/modules/test-builder/service.js'
import { buildSscCgl200Bank } from './ssc-cgl-200-bank.js'

try {
  process.loadEnvFile('.env')
} catch {
  // environment variables loaded externally
}

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to run cbt-seed in production.')
}

const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl) throw new Error('DATABASE_URL is not set.')

const db = createPrisma(databaseUrl)

const biText = (en: string, hi: string) => ({
  schemaVersion: 1,
  translations: {
    en: [{ type: 'text', value: en }],
    hi: [{ type: 'text', value: hi }],
  },
  commonBlocks: [],
})

async function main() {
  // 1. Multi-subject Taxonomy
  const quant = await db.subject.upsert({
    where: { slug: 'quantitative-aptitude' },
    create: { slug: 'quantitative-aptitude', name: 'Quantitative Aptitude', sort: 1, active: true },
    update: {},
  })
  const reasoning = await db.subject.upsert({
    where: { slug: 'reasoning-ability' },
    create: { slug: 'reasoning-ability', name: 'Reasoning Ability', sort: 2, active: true },
    update: {},
  })
  const english = await db.subject.upsert({
    where: { slug: 'english-language' },
    create: { slug: 'english-language', name: 'English Language', sort: 3, active: true },
    update: {},
  })
  const gk = await db.subject.upsert({
    where: { slug: 'general-awareness' },
    create: { slug: 'general-awareness', name: 'General Awareness', sort: 4, active: true },
    update: {},
  })

  const algebraCh = await db.chapter.upsert({
    where: { subjectId_slug: { subjectId: quant.id, slug: 'algebra' } },
    create: { subjectId: quant.id, slug: 'algebra', name: 'Algebra', sort: 1 },
    update: {},
  })
  const algebraTopic = await db.topic.upsert({
    where: { chapterId_slug: { chapterId: algebraCh.id, slug: 'quadratic-equations' } },
    create: { chapterId: algebraCh.id, slug: 'quadratic-equations', name: 'Quadratic & Identities', sort: 1 },
    update: {},
  })

  // 2. Core Bilingual Questions across Subjects & Types
  const q1 = await db.question.upsert({
    where: { id: 'cbt_seed_q1' },
    create: {
      id: 'cbt_seed_q1',
      code: 'EC-QUANT-001',
      type: 'MCQ_SINGLE',
      difficulty: 2,
      subjectId: quant.id,
      chapterId: algebraCh.id,
      topicId: algebraTopic.id,
      defaultMarks: 2,
      defaultNegativeMarks: 0.5,
      status: 'PUBLISHED',
      body: {
        schemaVersion: 1,
        translations: {
          en: [
            { type: 'text', value: 'If ' },
            { type: 'latex', value: 'x + \\frac{1}{x} = 5', display: false },
            { type: 'text', value: ', what is the value of ' },
            { type: 'latex', value: 'x^2 + \\frac{1}{x^2}', display: false },
            { type: 'text', value: '?' },
          ],
          hi: [
            { type: 'text', value: 'यदि ' },
            { type: 'latex', value: 'x + \\frac{1}{x} = 5', display: false },
            { type: 'text', value: ' है, तो ' },
            { type: 'latex', value: 'x^2 + \\frac{1}{x^2}', display: false },
            { type: 'text', value: ' का मान क्या होगा?' },
          ],
        },
        commonBlocks: [],
      },
      explanation: {
        schemaVersion: 1,
        translations: {
          en: [{ type: 'latex', value: 'x^2 + \\frac{1}{x^2} = (x + \\frac{1}{x})^2 - 2 = 25 - 2 = 23', display: true }],
          hi: [{ type: 'latex', value: 'x^2 + \\frac{1}{x^2} = 5^2 - 2 = 23', display: true }],
        },
        commonBlocks: [],
      },
      options: {
        create: [
          { code: 'A', body: biText('21', '21'), isCorrect: false, sort: 0 },
          { code: 'B', body: biText('23', '23'), isCorrect: true, sort: 1 },
          { code: 'C', body: biText('25', '25'), isCorrect: false, sort: 2 },
          { code: 'D', body: biText('27', '27'), isCorrect: false, sort: 3 },
        ],
      },
    },
    update: {},
  })

  const q2 = await db.question.upsert({
    where: { id: 'cbt_seed_q2' },
    create: {
      id: 'cbt_seed_q2',
      code: 'EC-QUANT-002',
      type: 'NUMERIC',
      difficulty: 1,
      subjectId: quant.id,
      numericAnswer: 120,
      numericTolerance: 0,
      defaultMarks: 2,
      defaultNegativeMarks: 0,
      status: 'PUBLISHED',
      body: biText(
        'A train travels at 60 km/h. How many kilometers does it cover in 2 hours?',
        'एक ट्रेन 60 किमी/घंटा की गति से चलती है। वह 2 घंटे में कितने किलोमीटर की दूरी तय करेगी?',
      ),
      explanation: biText('Distance = Speed x Time = 60 x 2 = 120 km.', 'दूरी = चाल × समय = 60 × 2 = 120 किमी।'),
    },
    update: {},
  })

  const q3 = await db.question.upsert({
    where: { id: 'cbt_seed_q3_reason' },
    create: {
      id: 'cbt_seed_q3_reason',
      code: 'EC-REAS-001',
      type: 'MCQ_SINGLE',
      difficulty: 2,
      subjectId: reasoning.id,
      defaultMarks: 2,
      defaultNegativeMarks: 0.5,
      status: 'PUBLISHED',
      body: biText(
        'Find the missing number in the series: 3, 7, 15, 31, 63, ?',
        'श्रृंखला में लुप्त संख्या ज्ञात कीजिए: 3, 7, 15, 31, 63, ?',
      ),
      explanation: biText('Each term is doubled + 1: 63 × 2 + 1 = 127.', 'प्रत्येक पद पिछली संख्या का दोगुना + 1 है: 63 × 2 + 1 = 127।'),
      options: {
        create: [
          { code: 'A', body: biText('125', '125'), isCorrect: false, sort: 0 },
          { code: 'B', body: biText('127', '127'), isCorrect: true, sort: 1 },
          { code: 'C', body: biText('129', '129'), isCorrect: false, sort: 2 },
          { code: 'D', body: biText('131', '131'), isCorrect: false, sort: 3 },
        ],
      },
    },
    update: {},
  })

  const q4 = await db.question.upsert({
    where: { id: 'cbt_seed_q4_gk' },
    create: {
      id: 'cbt_seed_q4_gk',
      code: 'EC-GK-001',
      type: 'MCQ_SINGLE',
      difficulty: 1,
      subjectId: gk.id,
      defaultMarks: 2,
      defaultNegativeMarks: 0.5,
      status: 'PUBLISHED',
      body: biText(
        'Which Article of the Indian Constitution deals with the Right to Equality before Law?',
        'भारतीय संविधान का कौन-सा अनुच्छेद कानून के समक्ष समानता के अधिकार से संबंधित है?',
      ),
      explanation: biText(
        'Article 14 guarantees equality before law and equal protection of laws.',
        'अनुच्छेद 14 कानून के समक्ष समानता और कानूनों के समान संरक्षण की गारंटी देता है।',
      ),
      options: {
        create: [
          { code: 'A', body: biText('Article 14', 'अनुच्छेद 14'), isCorrect: true, sort: 0 },
          { code: 'B', body: biText('Article 19', 'अनुच्छेद 19'), isCorrect: false, sort: 1 },
          { code: 'C', body: biText('Article 21', 'अनुच्छेद 21'), isCorrect: false, sort: 2 },
          { code: 'D', body: biText('Article 32', 'अनुच्छेद 32'), isCorrect: false, sort: 3 },
        ],
      },
    },
    update: {},
  })

  const q5 = await db.question.upsert({
    where: { id: 'cbt_seed_q5_eng' },
    create: {
      id: 'cbt_seed_q5_eng',
      code: 'EC-ENG-001',
      type: 'MCQ_SINGLE',
      difficulty: 2,
      subjectId: english.id,
      defaultMarks: 2,
      defaultNegativeMarks: 0.5,
      status: 'PUBLISHED',
      body: biText(
        'Choose the most appropriate synonym of the word "ABUNDANT":',
        '"ABUNDANT" शब्द का सबसे उपयुक्त समानार्थी (Synonym) चुनें:',
      ),
      explanation: biText('"Abundant" means existing in large quantities; "Plentiful" is its synonym.', '"Abundant" का अर्थ प्रचुर मात्रा में होता है; इसका समानार्थी "Plentiful" है।'),
      options: {
        create: [
          { code: 'A', body: biText('Scarce', 'दुर्लभ (Scarce)'), isCorrect: false, sort: 0 },
          { code: 'B', body: biText('Plentiful', 'प्रचुर (Plentiful)'), isCorrect: true, sort: 1 },
          { code: 'C', body: biText('Fragile', 'नाजुक (Fragile)'), isCorrect: false, sort: 2 },
          { code: 'D', body: biText('Trivial', 'तुच्छ (Trivial)'), isCorrect: false, sort: 3 },
        ],
      },
    },
    update: {},
  })

  const q6 = await db.question.upsert({
    where: { id: 'cbt_seed_q6_desc' },
    create: {
      id: 'cbt_seed_q6_desc',
      code: 'EC-DESC-001',
      type: 'DESCRIPTIVE',
      difficulty: 3,
      subjectId: english.id,
      rubric: { wordLimit: 250, charLimit: 2000, guidelines: 'Clarity, structure, grammar & relevance' },
      defaultMarks: 10,
      defaultNegativeMarks: 0,
      status: 'PUBLISHED',
      body: biText(
        'Write a short essay (max 250 words) on "Role of Digital Infrastructure in Modern Governance".',
        '"आधुनिक शासन में डिजिटल बुनियादी ढांचे की भूमिका" विषय पर एक संक्षिप्त निबंध (अधिकतम 250 शब्द) लिखें।',
      ),
      explanation: biText(
        'Focus on transparency, DBT, UPI, and digital examination systems.',
        'पारदर्शिता, DBT, UPI और डिजिटल परीक्षा प्रणालियों पर मुख्य बिंदु लिखें।',
      ),
    },
    update: {},
  })

  // 3. SSC Mini Multi-Subject Free Mock Test (with Descriptive + Numeric + MCQ)
  const sscExam = await db.exam.findFirst({
    where: { OR: [{ slug: 'ssc-cgl' }, { slug: { contains: 'ssc' } }, { name: { contains: 'SSC' } }] },
    select: { id: true, slug: true },
  })

  const sscTest = await db.test.upsert({
    where: { id: 'cbt_seed_ssc_free_mock' },
    create: {
      id: 'cbt_seed_ssc_free_mock',
      examId: sscExam?.id ?? null,
      title: 'SSC CGL Multi-Subject Bilingual Free Mock Test',
      kind: 'FREE',
      language: ['en', 'hi'],
      durationMinutes: 25,
      totalMarks: 20,
      isFree: true,
      resultPolicy: 'IMMEDIATE',
      solutionPolicy: 'IMMEDIATE',
      rankingPolicy: 'BEST_ATTEMPT',
      calculatorAllowed: true,
      roughWorkAllowed: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      status: 'DRAFT',
    },
    update: {
      examId: sscExam?.id ?? null,
      language: ['en', 'hi'],
      durationMinutes: 25,
      totalMarks: 20,
      isFree: true,
      calculatorAllowed: true,
      roughWorkAllowed: true,
      shuffleQuestions: true,
      shuffleOptions: true,
    },
  })

  const secQuant = await db.testSection.upsert({
    where: { id: 'cbt_seed_ssc_sec_quant' },
    create: { id: 'cbt_seed_ssc_sec_quant', testId: sscTest.id, subjectId: quant.id, name: 'Quantitative Aptitude', positiveMarks: 2, negativeMarks: 0.5, sort: 0 },
    update: {},
  })
  const secReason = await db.testSection.upsert({
    where: { id: 'cbt_seed_ssc_sec_reason' },
    create: { id: 'cbt_seed_ssc_sec_reason', testId: sscTest.id, subjectId: reasoning.id, name: 'Reasoning Ability', positiveMarks: 2, negativeMarks: 0.5, sort: 1 },
    update: {},
  })
  const secGk = await db.testSection.upsert({
    where: { id: 'cbt_seed_ssc_sec_gk' },
    create: { id: 'cbt_seed_ssc_sec_gk', testId: sscTest.id, subjectId: gk.id, name: 'General Awareness', positiveMarks: 2, negativeMarks: 0.5, sort: 2 },
    update: {},
  })
  const secEng = await db.testSection.upsert({
    where: { id: 'cbt_seed_ssc_sec_eng' },
    create: { id: 'cbt_seed_ssc_sec_eng', testId: sscTest.id, subjectId: english.id, name: 'English & Descriptive', positiveMarks: 2, negativeMarks: 0.5, sort: 3 },
    update: {},
  })

  const sscAssignments = [
    { qId: q1.id, secId: secQuant.id, marks: 2, neg: 0.5, sort: 0 },
    { qId: q2.id, secId: secQuant.id, marks: 2, neg: 0, sort: 1 },
    { qId: q3.id, secId: secReason.id, marks: 2, neg: 0.5, sort: 2 },
    { qId: q4.id, secId: secGk.id, marks: 2, neg: 0.5, sort: 3 },
    { qId: q5.id, secId: secEng.id, marks: 2, neg: 0.5, sort: 4 },
    { qId: q6.id, secId: secEng.id, marks: 10, neg: 0, sort: 5 },
  ]
  for (const item of sscAssignments) {
    await db.testQuestion.upsert({
      where: { testId_questionId: { testId: sscTest.id, questionId: item.qId } },
      create: { testId: sscTest.id, questionId: item.qId, sectionId: item.secId, marks: item.marks, negativeMarks: item.neg, sort: item.sort },
      update: { sectionId: item.secId, marks: item.marks, negativeMarks: item.neg, sort: item.sort },
    })
  }
  await publishTest(db, sscTest.id, null, null).catch(() => {})

  if (sscExam) {
    await db.freeTest.upsert({
      where: { slug: 'ssc-cgl-multi-subject-free-mock' },
      create: {
        slug: 'ssc-cgl-multi-subject-free-mock',
        examId: sscExam.id,
        title: 'SSC CGL Multi-Subject Bilingual Free Mock Test',
        questions: 6,
        durationMinutes: 25,
        testKindLabel: 'Full Multi-Subject CBT (EN + HI)',
        highlights: ['4 Subjects: Quant, Reasoning, GK & English', 'Bilingual EN + HI', 'MCQ, Numeric & Descriptive'],
        featured: false,
        testId: sscTest.id,
        status: 'PUBLISHED',
        sort: 1,
      },
      update: { testId: sscTest.id, status: 'PUBLISHED' },
    })
  }

  // 4. Paid Series Test linked to first existing published TestSeries (if present)
  const firstSeries = await db.testSeries.findFirst({ where: { status: 'PUBLISHED' }, orderBy: { sort: 'asc' } })
  if (firstSeries) {
    const paidTest = await db.test.upsert({
      where: { id: 'cbt_seed_series_mock' },
      create: {
        id: 'cbt_seed_series_mock',
        seriesId: firstSeries.id,
        examId: firstSeries.examId,
        title: `${firstSeries.title} — Mock Test 1`,
        kind: 'FULL_LENGTH',
        language: ['en', 'hi'],
        durationMinutes: 20,
        totalMarks: 6,
        isFree: false,
        resultPolicy: 'IMMEDIATE',
        solutionPolicy: 'IMMEDIATE',
        rankingPolicy: 'FIRST_ATTEMPT',
        shuffleQuestions: true,
        shuffleOptions: true,
        status: 'DRAFT',
      },
      update: { language: ['en', 'hi'], shuffleQuestions: true, shuffleOptions: true },
    })

    const paidSec = await db.testSection.upsert({
      where: { id: 'cbt_seed_paid_sec1' },
      create: { id: 'cbt_seed_paid_sec1', testId: paidTest.id, subjectId: reasoning.id, name: 'General Intelligence & Quant', positiveMarks: 2, negativeMarks: 0.5, sort: 0 },
      update: {},
    })

    for (const [sortIdx, qItem] of [
      { id: q1.id, neg: 0.5 },
      { id: q3.id, neg: 0.5 },
      { id: q2.id, neg: 0 },
    ].entries()) {
      await db.testQuestion.upsert({
        where: { testId_questionId: { testId: paidTest.id, questionId: qItem.id } },
        create: { testId: paidTest.id, questionId: qItem.id, sectionId: paidSec.id, marks: 2, negativeMarks: qItem.neg, sort: sortIdx },
        update: {},
      })
    }
    await publishTest(db, paidTest.id, null, null).catch(() => {})
  }

  // 5. SSC CGL 200-Question Free Test Series (50 Qs EACH Subject: Quant, Reasoning, GK, English)
  const cgl200Specs = buildSscCgl200Bank({
    quantId: quant.id,
    reasoningId: reasoning.id,
    gkId: gk.id,
    englishId: english.id,
  })
  const optCodes = ['A', 'B', 'C', 'D'] as const
  const cgl200Questions: Array<{ id: string; secKey: 'quant' | 'reason' | 'gk' | 'eng'; sort: number }> = []

  for (const [i, spec] of cgl200Specs.entries()) {
    const qRow = await db.question.upsert({
      where: { code: spec.code },
      create: {
        code: spec.code,
        type: 'MCQ_SINGLE',
        difficulty: (i % 3) + 1,
        subjectId: spec.subjectId,
        defaultMarks: 2,
        defaultNegativeMarks: 0.5,
        status: 'PUBLISHED',
        body: biText(spec.en, spec.hi),
        explanation: biText(spec.expEn, spec.expHi),
        options: {
          create: spec.options.map(([enOpt, hiOpt], optIdx) => ({
            code: optCodes[optIdx] ?? String.fromCharCode(65 + optIdx),
            body: biText(enOpt, hiOpt),
            isCorrect: optIdx === spec.correct,
            sort: optIdx,
          })),
        },
      },
      update: {},
    })
    cgl200Questions.push({ id: qRow.id, secKey: spec.secKey, sort: i })
  }

  const fallbackExam =
    sscExam ??
    (await db.exam.findFirst({
      where: { status: 'PUBLISHED' },
      orderBy: { menuSort: 'asc' },
      select: { id: true, slug: true },
    }))

  const freeSscSeries = await db.testSeries.upsert({
    where: { slug: 'ssc-cgl-dummy-test-series-50q' },
    create: {
      id: 'cbt_seed_ssc_cgl_50q_series',
      slug: 'ssc-cgl-dummy-test-series-50q',
      examId: fallbackExam?.id ?? null,
      title: 'SSC CGL Free Test Series (50 Qs/Subject · 200 Qs)',
      subtitle: '50 Quant · 50 Reasoning · 50 GK · 50 English | Bilingual CBT',
      stageTag: 'Tier 1 Free Mock (200 Qs)',
      languages: ['English', 'Hindi'],
      validityMonths: 12,
      price: 0,
      mrp: 499,
      offerLabel: 'Free Full Test Series',
      includes: [
        '200-Question Full SSC CGL Mock (50 Questions per Subject)',
        'Per-Student Randomized Questions & Options (EN + HI)',
        'Scrollable Auto-Focus Question Palette & Proctored CBT',
      ],
      totalTests: 1,
      fullLengthTests: 1,
      sectionalTests: 0,
      topicTests: 0,
      pyqTests: 0,
      status: 'PUBLISHED',
      sort: 0,
    },
    update: {
      examId: fallbackExam?.id ?? null,
      title: 'SSC CGL Free Test Series (50 Qs/Subject · 200 Qs)',
      subtitle: '50 Quant · 50 Reasoning · 50 GK · 50 English | Bilingual CBT',
      stageTag: 'Tier 1 Free Mock (200 Qs)',
      languages: ['English', 'Hindi'],
      price: 0,
      offerLabel: 'Free Full Test Series',
      includes: [
        '200-Question Full SSC CGL Mock (50 Questions per Subject)',
        'Per-Student Randomized Questions & Options (EN + HI)',
        'Scrollable Auto-Focus Question Palette & Proctored CBT',
      ],
      totalTests: 1,
      fullLengthTests: 1,
      status: 'PUBLISHED',
    },
  })

  const cgl200Test = await db.test.upsert({
    where: { id: 'cbt_seed_ssc_cgl_50q_test' },
    create: {
      id: 'cbt_seed_ssc_cgl_50q_test',
      seriesId: freeSscSeries.id,
      examId: fallbackExam?.id ?? null,
      title: 'SSC CGL Full Mock — 50 Questions Each Subject (200 Qs)',
      kind: 'FULL_LENGTH',
      language: ['en', 'hi'],
      durationMinutes: 120,
      totalMarks: 400,
      isFree: true,
      resultPolicy: 'IMMEDIATE',
      solutionPolicy: 'IMMEDIATE',
      rankingPolicy: 'BEST_ATTEMPT',
      calculatorAllowed: true,
      roughWorkAllowed: true,
      shuffleQuestions: true,
      shuffleOptions: true,
      status: 'DRAFT',
    },
    update: {
      seriesId: freeSscSeries.id,
      examId: fallbackExam?.id ?? null,
      title: 'SSC CGL Full Mock — 50 Questions Each Subject (200 Qs)',
      language: ['en', 'hi'],
      durationMinutes: 120,
      totalMarks: 400,
      isFree: true,
      calculatorAllowed: true,
      roughWorkAllowed: true,
      shuffleQuestions: true,
      shuffleOptions: true,
    },
  })

  const secMap = {
    quant: await db.testSection.upsert({
      where: { id: 'cbt_seed_ssc50_sec_quant' },
      create: { id: 'cbt_seed_ssc50_sec_quant', testId: cgl200Test.id, subjectId: quant.id, name: 'Quantitative Aptitude', positiveMarks: 2, negativeMarks: 0.5, sort: 0 },
      update: {},
    }),
    reason: await db.testSection.upsert({
      where: { id: 'cbt_seed_ssc50_sec_reason' },
      create: { id: 'cbt_seed_ssc50_sec_reason', testId: cgl200Test.id, subjectId: reasoning.id, name: 'Reasoning Ability', positiveMarks: 2, negativeMarks: 0.5, sort: 1 },
      update: {},
    }),
    gk: await db.testSection.upsert({
      where: { id: 'cbt_seed_ssc50_sec_gk' },
      create: { id: 'cbt_seed_ssc50_sec_gk', testId: cgl200Test.id, subjectId: gk.id, name: 'General Awareness', positiveMarks: 2, negativeMarks: 0.5, sort: 2 },
      update: {},
    }),
    eng: await db.testSection.upsert({
      where: { id: 'cbt_seed_ssc50_sec_eng' },
      create: { id: 'cbt_seed_ssc50_sec_eng', testId: cgl200Test.id, subjectId: english.id, name: 'English Comprehension', positiveMarks: 2, negativeMarks: 0.5, sort: 3 },
      update: {},
    }),
  }

  const questionIds200 = cgl200Questions.map((q) => q.id)
  await db.testQuestion.deleteMany({
    where: { testId: cgl200Test.id, NOT: { questionId: { in: questionIds200 } } },
  })

  for (const item of cgl200Questions) {
    await db.testQuestion.upsert({
      where: { testId_questionId: { testId: cgl200Test.id, questionId: item.id } },
      create: {
        testId: cgl200Test.id,
        questionId: item.id,
        sectionId: secMap[item.secKey].id,
        marks: 2,
        negativeMarks: 0.5,
        sort: item.sort,
      },
      update: {
        sectionId: secMap[item.secKey].id,
        marks: 2,
        negativeMarks: 0.5,
        sort: item.sort,
      },
    })
  }
  await publishTest(db, cgl200Test.id, null, null)

  if (fallbackExam) {
    await db.freeTest.upsert({
      where: { slug: 'ssc-cgl-200q-free-test-series' },
      create: {
        slug: 'ssc-cgl-200q-free-test-series',
        examId: fallbackExam.id,
        title: 'SSC CGL Full Free Mock — 50 Qs Each Subject (200 Questions)',
        questions: 200,
        durationMinutes: 120,
        testKindLabel: 'Full Length · 50 Qs/Subject (EN + HI)',
        highlights: ['50 Quant + 50 Reasoning + 50 GK + 50 English', 'Shuffled Questions per Student', 'Auto-Focus Scrollable CBT Palette'],
        featured: true,
        testId: cgl200Test.id,
        status: 'PUBLISHED',
        sort: 0,
      },
      update: {
        examId: fallbackExam.id,
        title: 'SSC CGL Full Free Mock — 50 Qs Each Subject (200 Questions)',
        questions: 200,
        durationMinutes: 120,
        featured: true,
        testId: cgl200Test.id,
        status: 'PUBLISHED',
      },
    })
  }

  // 6. Typing Passages (English + Hindi InScript)
  await db.typingPassage.upsert({
    where: { id: 'cbt_seed_typing_en' },
    create: {
      id: 'cbt_seed_typing_en',
      title: 'SSC CGL Tier-II DEST English Practice',
      language: 'en',
      keyboardLayout: 'QWERTY',
      passageText:
        'Digital public infrastructure has transformed civic services across India by enabling transparent verification instant digital payments and reliable examination delivery for millions of candidates nationwide.',
      durationSeconds: 180,
      minWordCount: 15,
      qualifyingNetWpm: 25,
      allowBackspace: true,
      allowCopyPaste: false,
      active: true,
    },
    update: {},
  })

  await db.typingPassage.upsert({
    where: { id: 'cbt_seed_typing_hi' },
    create: {
      id: 'cbt_seed_typing_hi',
      title: 'Hindi Typing Skill Test (InScript Layout)',
      language: 'hi',
      keyboardLayout: 'INSCRIPT',
      passageText: 'भारत एक विशाल लोकतांत्रिक देश है और शिक्षा तथा तकनीक के क्षेत्र में निरंतर प्रगति कर रहा है।',
      durationSeconds: 180,
      minWordCount: 10,
      qualifyingNetWpm: 20,
      allowBackspace: true,
      allowCopyPaste: false,
      active: true,
    },
    update: {},
  })

  // 7. Coupon WELCOME10
  await db.coupon.upsert({
    where: { code: 'WELCOME10' },
    create: {
      code: 'WELCOME10',
      type: 'PERCENT',
      value: 10,
      label: 'Welcome 10% Off',
      active: true,
      allSeries: true,
      allCourses: true,
    },
    update: {},
  })

  console.log('CBT seed completed cleanly:', {
    sscFreeSeriesUrl: `/enroll/${freeSscSeries.slug}`,
    ssc200FreeTestUrl: fallbackExam ? '/free-test/ssc-cgl-200q-free-test-series' : `/cbt/tests/${cgl200Test.id}/instructions`,
    ssc200TestInstructions: `/cbt/tests/${cgl200Test.id}/instructions`,
  })
}

main()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(async () => {
    await db.$disconnect()
  })
