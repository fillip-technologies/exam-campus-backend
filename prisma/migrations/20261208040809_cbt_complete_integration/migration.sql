/*
  Warnings:

  - A unique constraint covering the columns `[code]` on the table `Question` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE `Attempt` ADD COLUMN `correctedScore` DECIMAL(65, 30) NULL,
    ADD COLUMN `currentSectionId` VARCHAR(191) NULL,
    ADD COLUMN `enrollmentId` VARCHAR(191) NULL,
    ADD COLUMN `evaluatedAt` DATETIME(3) NULL,
    ADD COLUMN `expiresAt` DATETIME(3) NULL,
    ADD COLUMN `invalidationReason` VARCHAR(500) NULL,
    ADD COLUMN `language` VARCHAR(191) NOT NULL DEFAULT 'en',
    ADD COLUMN `lastActivityAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `maxScore` DECIMAL(65, 30) NULL,
    ADD COLUMN `percentile` DECIMAL(65, 30) NULL,
    ADD COLUMN `rank` INTEGER NULL,
    ADD COLUMN `rawScore` DECIMAL(65, 30) NULL,
    ADD COLUMN `resultPublishedAt` DATETIME(3) NULL,
    ADD COLUMN `testVersionId` VARCHAR(191) NULL,
    MODIFY `status` ENUM('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'EVALUATING', 'EVALUATED', 'RESULT_PUBLISHED', 'INVALIDATED', 'EXPIRED') NOT NULL DEFAULT 'IN_PROGRESS';

-- AlterTable
ALTER TABLE `AttemptAnswer` ADD COLUMN `isCorrect` BOOLEAN NULL,
    ADD COLUMN `marksAwarded` DECIMAL(65, 30) NULL,
    ADD COLUMN `revision` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `visitState` ENUM('NOT_VISITED', 'NOT_ANSWERED', 'ANSWERED', 'MARKED_REVIEW', 'ANSWERED_MARKED') NOT NULL DEFAULT 'NOT_VISITED';

-- AlterTable
ALTER TABLE `Enrollment` ADD COLUMN `notes` VARCHAR(500) NULL,
    ADD COLUMN `source` ENUM('PURCHASE', 'ADMIN_GRANT', 'PROMO', 'FREE') NOT NULL DEFAULT 'PURCHASE',
    ADD COLUMN `subjectScope` JSON NULL;

-- AlterTable
ALTER TABLE `ExamPatternSection` ADD COLUMN `isOptional` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `isQualifying` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `minQualifyingMarks` DECIMAL(65, 30) NULL,
    ADD COLUMN `negativeMarks` DECIMAL(65, 30) NOT NULL DEFAULT 0,
    ADD COLUMN `positiveMarks` DECIMAL(65, 30) NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `ExamPatternStage` ADD COLUMN `allowSectionSwitch` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `allowedLanguages` JSON NULL,
    ADD COLUMN `calculatorAllowed` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `instructions` TEXT NULL,
    ADD COLUMN `isDescriptiveStage` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `isTypingStage` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `qualifyingMarks` DECIMAL(65, 30) NULL,
    ADD COLUMN `roughWorkAllowed` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `sectionLocking` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `FreeTest` ADD COLUMN `attemptLimit` INTEGER NULL,
    ADD COLUMN `availableFrom` DATETIME(3) NULL,
    ADD COLUMN `availableUntil` DATETIME(3) NULL,
    ADD COLUMN `requireLogin` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `resultPolicy` ENUM('IMMEDIATE', 'SCHEDULED', 'MANUAL') NOT NULL DEFAULT 'IMMEDIATE';

-- AlterTable
ALTER TABLE `Pass` ADD COLUMN `allExams` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `Question` ADD COLUMN `acceptedAnswers` JSON NULL,
    ADD COLUMN `answerKey` JSON NULL,
    ADD COLUMN `chapterId` VARCHAR(191) NULL,
    ADD COLUMN `code` VARCHAR(191) NULL,
    ADD COLUMN `contentHash` VARCHAR(191) NULL,
    ADD COLUMN `createdById` VARCHAR(191) NULL,
    ADD COLUMN `defaultMarks` DECIMAL(65, 30) NOT NULL DEFAULT 1,
    ADD COLUMN `defaultNegativeMarks` DECIMAL(65, 30) NOT NULL DEFAULT 0,
    ADD COLUMN `examDate` DATE NULL,
    ADD COLUMN `numericMax` DECIMAL(65, 30) NULL,
    ADD COLUMN `numericMin` DECIMAL(65, 30) NULL,
    ADD COLUMN `numericTolerance` DECIMAL(65, 30) NULL,
    ADD COLUMN `passageId` VARCHAR(191) NULL,
    ADD COLUMN `previousYear` INTEGER NULL,
    ADD COLUMN `rubric` JSON NULL,
    ADD COLUMN `shift` VARCHAR(191) NULL,
    ADD COLUMN `source` VARCHAR(191) NULL,
    ADD COLUMN `stageName` VARCHAR(191) NULL,
    ADD COLUMN `status` ENUM('DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN `subjectId` VARCHAR(191) NULL,
    ADD COLUMN `subtopicId` VARCHAR(191) NULL,
    ADD COLUMN `tags` JSON NULL,
    ADD COLUMN `topicId` VARCHAR(191) NULL,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `updatedById` VARCHAR(191) NULL,
    MODIFY `type` ENUM('MCQ_SINGLE', 'MCQ_MULTI', 'NUMERIC', 'DESCRIPTIVE', 'FILL_BLANK', 'TRUE_FALSE', 'ASSERTION_REASON', 'MATCHING') NOT NULL DEFAULT 'MCQ_SINGLE';

-- AlterTable
ALTER TABLE `QuestionOption` ADD COLUMN `code` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Test` ADD COLUMN `activeVersionId` VARCHAR(191) NULL,
    ADD COLUMN `allowLanguageSwitch` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `allowSectionSwitch` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `attemptLimit` INTEGER NULL,
    ADD COLUMN `availableFrom` DATETIME(3) NULL,
    ADD COLUMN `availableUntil` DATETIME(3) NULL,
    ADD COLUMN `calculatorAllowed` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `difficulty` VARCHAR(191) NULL,
    ADD COLUMN `examId` VARCHAR(191) NULL,
    ADD COLUMN `generationMode` ENUM('FIXED', 'RANDOM') NOT NULL DEFAULT 'FIXED',
    ADD COLUMN `integrityConfig` JSON NULL,
    ADD COLUMN `publishedAt` DATETIME(3) NULL,
    ADD COLUMN `randomRules` JSON NULL,
    ADD COLUMN `rankingPolicy` ENUM('NONE', 'FIRST_ATTEMPT', 'BEST_ATTEMPT') NOT NULL DEFAULT 'NONE',
    ADD COLUMN `resultPolicy` ENUM('IMMEDIATE', 'SCHEDULED', 'MANUAL') NOT NULL DEFAULT 'IMMEDIATE',
    ADD COLUMN `resultReleaseAt` DATETIME(3) NULL,
    ADD COLUMN `roughWorkAllowed` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `sectionLocking` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `shuffleOptions` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `shuffleQuestions` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `solutionPolicy` ENUM('IMMEDIATE', 'SCHEDULED', 'MANUAL') NOT NULL DEFAULT 'IMMEDIATE',
    ADD COLUMN `solutionReleaseAt` DATETIME(3) NULL,
    ADD COLUMN `stageName` VARCHAR(191) NULL,
    ADD COLUMN `typingConfig` JSON NULL,
    ADD COLUMN `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    MODIFY `kind` ENUM('FULL_LENGTH', 'SECTIONAL', 'TOPIC', 'PYQ', 'CHAPTER', 'UNIT', 'FREE', 'SUBJECT', 'MINI_MOCK', 'DAILY_PRACTICE', 'WEEKLY', 'CUSTOM', 'TYPING') NOT NULL;

-- AlterTable
ALTER TABLE `TestQuestion` ADD COLUMN `graceMarks` DECIMAL(65, 30) NOT NULL DEFAULT 0,
    ADD COLUMN `isCancelled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `isMandatory` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `TestSection` ADD COLUMN `instructions` TEXT NULL,
    ADD COLUMN `isOptional` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `isQualifying` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `minQualifyingMarks` DECIMAL(65, 30) NULL,
    ADD COLUMN `negativeMarks` DECIMAL(65, 30) NOT NULL DEFAULT 0,
    ADD COLUMN `positiveMarks` DECIMAL(65, 30) NOT NULL DEFAULT 1,
    ADD COLUMN `subjectId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `TestSeries` ADD COLUMN `defaultAttemptLimit` INTEGER NULL,
    ADD COLUMN `defaultResultPolicy` ENUM('IMMEDIATE', 'SCHEDULED', 'MANUAL') NOT NULL DEFAULT 'IMMEDIATE',
    ADD COLUMN `defaultSolutionPolicy` ENUM('IMMEDIATE', 'SCHEDULED', 'MANUAL') NOT NULL DEFAULT 'IMMEDIATE';

-- CreateTable
CREATE TABLE `Subject` (
    `id` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Subject_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Chapter` (
    `id` VARCHAR(191) NOT NULL,
    `subjectId` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `Chapter_subjectId_sort_idx`(`subjectId`, `sort`),
    UNIQUE INDEX `Chapter_subjectId_slug_key`(`subjectId`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Topic` (
    `id` VARCHAR(191) NOT NULL,
    `chapterId` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `Topic_chapterId_sort_idx`(`chapterId`, `sort`),
    UNIQUE INDEX `Topic_chapterId_slug_key`(`chapterId`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Subtopic` (
    `id` VARCHAR(191) NOT NULL,
    `topicId` VARCHAR(191) NOT NULL,
    `slug` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `Subtopic_topicId_sort_idx`(`topicId`, `sort`),
    UNIQUE INDEX `Subtopic_topicId_slug_key`(`topicId`, `slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExamSubjectMap` (
    `examId` VARCHAR(191) NOT NULL,
    `subjectId` VARCHAR(191) NOT NULL,
    `stageName` VARCHAR(191) NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    INDEX `ExamSubjectMap_subjectId_idx`(`subjectId`),
    PRIMARY KEY (`examId`, `subjectId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PassEntitlement` (
    `id` VARCHAR(191) NOT NULL,
    `passId` VARCHAR(191) NOT NULL,
    `examId` VARCHAR(191) NULL,
    `categoryId` VARCHAR(191) NULL,
    `seriesId` VARCHAR(191) NULL,
    `subjectId` VARCHAR(191) NULL,

    INDEX `PassEntitlement_passId_idx`(`passId`),
    INDEX `PassEntitlement_examId_idx`(`examId`),
    INDEX `PassEntitlement_categoryId_idx`(`categoryId`),
    INDEX `PassEntitlement_seriesId_idx`(`seriesId`),
    INDEX `PassEntitlement_subjectId_idx`(`subjectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuestionPassage` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(500) NULL,
    `content` JSON NOT NULL,
    `mediaIds` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TestVersion` (
    `id` VARCHAR(191) NOT NULL,
    `testId` VARCHAR(191) NOT NULL,
    `versionNumber` INTEGER NOT NULL,
    `configSnapshot` JSON NOT NULL,
    `sectionsSnapshot` JSON NOT NULL,
    `questionsSnapshot` JSON NOT NULL,
    `publishedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TestVersion_testId_idx`(`testId`),
    UNIQUE INDEX `TestVersion_testId_versionNumber_key`(`testId`, `versionNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuestionExamMap` (
    `questionId` VARCHAR(191) NOT NULL,
    `examId` VARCHAR(191) NOT NULL,
    `stageName` VARCHAR(191) NULL,

    INDEX `QuestionExamMap_examId_idx`(`examId`),
    PRIMARY KEY (`questionId`, `examId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttemptQuestion` (
    `id` VARCHAR(191) NOT NULL,
    `attemptId` VARCHAR(191) NOT NULL,
    `questionId` VARCHAR(191) NOT NULL,
    `sectionKey` VARCHAR(191) NULL,
    `order` INTEGER NOT NULL,
    `marks` DECIMAL(65, 30) NOT NULL DEFAULT 1,
    `negativeMarks` DECIMAL(65, 30) NOT NULL DEFAULT 0,
    `isMandatory` BOOLEAN NOT NULL DEFAULT true,
    `questionSnapshot` JSON NOT NULL,
    `answerKeySnapshot` JSON NOT NULL,

    INDEX `AttemptQuestion_attemptId_order_idx`(`attemptId`, `order`),
    INDEX `AttemptQuestion_questionId_idx`(`questionId`),
    UNIQUE INDEX `AttemptQuestion_attemptId_questionId_key`(`attemptId`, `questionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttemptSection` (
    `id` VARCHAR(191) NOT NULL,
    `attemptId` VARCHAR(191) NOT NULL,
    `sectionKey` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `durationMinutes` INTEGER NULL,
    `startedAt` DATETIME(3) NULL,
    `expiresAt` DATETIME(3) NULL,
    `submittedAt` DATETIME(3) NULL,
    `isLocked` BOOLEAN NOT NULL DEFAULT false,
    `sort` INTEGER NOT NULL DEFAULT 0,

    INDEX `AttemptSection_attemptId_sort_idx`(`attemptId`, `sort`),
    UNIQUE INDEX `AttemptSection_attemptId_sectionKey_key`(`attemptId`, `sectionKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AttemptIntegrityEvent` (
    `id` VARCHAR(191) NOT NULL,
    `attemptId` VARCHAR(191) NOT NULL,
    `eventType` VARCHAR(191) NOT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AttemptIntegrityEvent_attemptId_createdAt_idx`(`attemptId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ManualEvaluation` (
    `id` VARCHAR(191) NOT NULL,
    `attemptId` VARCHAR(191) NOT NULL,
    `questionId` VARCHAR(191) NOT NULL,
    `evaluatorId` VARCHAR(191) NULL,
    `maxMarks` DECIMAL(65, 30) NOT NULL,
    `marksAwarded` DECIMAL(65, 30) NULL,
    `remarks` TEXT NULL,
    `status` ENUM('PENDING', 'IN_REVIEW', 'EVALUATED', 'RE_EVALUATED') NOT NULL DEFAULT 'PENDING',
    `evaluatedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ManualEvaluation_status_evaluatorId_idx`(`status`, `evaluatorId`),
    UNIQUE INDEX `ManualEvaluation_attemptId_questionId_key`(`attemptId`, `questionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TypingPassage` (
    `id` VARCHAR(191) NOT NULL,
    `testId` VARCHAR(191) NULL,
    `title` VARCHAR(500) NOT NULL,
    `language` VARCHAR(191) NOT NULL DEFAULT 'en',
    `keyboardLayout` ENUM('QWERTY', 'INSCRIPT', 'REMINGTON_GAIL') NOT NULL DEFAULT 'QWERTY',
    `passageText` MEDIUMTEXT NOT NULL,
    `durationSeconds` INTEGER NOT NULL DEFAULT 600,
    `minWordCount` INTEGER NOT NULL DEFAULT 0,
    `qualifyingNetWpm` DECIMAL(65, 30) NOT NULL DEFAULT 0,
    `allowBackspace` BOOLEAN NOT NULL DEFAULT true,
    `allowCopyPaste` BOOLEAN NOT NULL DEFAULT false,
    `allowAutocomplete` BOOLEAN NOT NULL DEFAULT false,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `TypingPassage_testId_idx`(`testId`),
    INDEX `TypingPassage_language_active_idx`(`language`, `active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TypingAttempt` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `testId` VARCHAR(191) NULL,
    `passageId` VARCHAR(191) NOT NULL,
    `typedText` MEDIUMTEXT NOT NULL,
    `durationSeconds` INTEGER NOT NULL,
    `keystrokes` INTEGER NOT NULL,
    `correctWords` INTEGER NOT NULL,
    `incorrectWords` INTEGER NOT NULL,
    `missingWords` INTEGER NOT NULL,
    `extraWords` INTEGER NOT NULL,
    `grossWpm` DECIMAL(65, 30) NOT NULL,
    `netWpm` DECIMAL(65, 30) NOT NULL,
    `accuracy` DECIMAL(65, 30) NOT NULL,
    `errorPercent` DECIMAL(65, 30) NOT NULL,
    `qualified` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TypingAttempt_userId_createdAt_idx`(`userId`, `createdAt`),
    INDEX `TypingAttempt_testId_idx`(`testId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuestionBookmark` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `questionId` VARCHAR(191) NOT NULL,
    `note` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `QuestionBookmark_questionId_idx`(`questionId`),
    UNIQUE INDEX `QuestionBookmark_userId_questionId_key`(`userId`, `questionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuestionReport` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `questionId` VARCHAR(191) NOT NULL,
    `attemptId` VARCHAR(191) NULL,
    `reason` VARCHAR(191) NOT NULL,
    `details` TEXT NULL,
    `status` ENUM('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED') NOT NULL DEFAULT 'OPEN',
    `resolvedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `QuestionReport_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `QuestionReport_questionId_idx`(`questionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `QuestionImportBatch` (
    `id` VARCHAR(191) NOT NULL,
    `uploadedById` VARCHAR(191) NULL,
    `filename` VARCHAR(500) NOT NULL,
    `format` VARCHAR(20) NOT NULL,
    `totalRows` INTEGER NOT NULL,
    `successRows` INTEGER NOT NULL DEFAULT 0,
    `failedRows` INTEGER NOT NULL DEFAULT 0,
    `errors` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `QuestionImportBatch_uploadedById_createdAt_idx`(`uploadedById`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(64) NOT NULL,
    `title` VARCHAR(500) NOT NULL,
    `body` TEXT NOT NULL,
    `linkUrl` TEXT NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Notification_userId_readAt_createdAt_idx`(`userId`, `readAt`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Attempt_testVersionId_status_idx` ON `Attempt`(`testVersionId`, `status`);

-- CreateIndex
CREATE INDEX `Attempt_enrollmentId_idx` ON `Attempt`(`enrollmentId`);

-- CreateIndex
CREATE INDEX `Attempt_expiresAt_status_idx` ON `Attempt`(`expiresAt`, `status`);

-- CreateIndex
CREATE UNIQUE INDEX `Question_code_key` ON `Question`(`code`);

-- CreateIndex
CREATE INDEX `Question_contentHash_idx` ON `Question`(`contentHash`);

-- CreateIndex
CREATE INDEX `Question_subjectId_chapterId_topicId_idx` ON `Question`(`subjectId`, `chapterId`, `topicId`);

-- CreateIndex
CREATE INDEX `Question_status_difficulty_idx` ON `Question`(`status`, `difficulty`);

-- CreateIndex
CREATE INDEX `Question_passageId_idx` ON `Question`(`passageId`);

-- CreateIndex
CREATE INDEX `Test_examId_status_idx` ON `Test`(`examId`, `status`);

-- CreateIndex
CREATE INDEX `TestSection_subjectId_idx` ON `TestSection`(`subjectId`);

-- AddForeignKey
ALTER TABLE `Chapter` ADD CONSTRAINT `Chapter_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Topic` ADD CONSTRAINT `Topic_chapterId_fkey` FOREIGN KEY (`chapterId`) REFERENCES `Chapter`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Subtopic` ADD CONSTRAINT `Subtopic_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `Topic`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ExamSubjectMap` ADD CONSTRAINT `ExamSubjectMap_examId_fkey` FOREIGN KEY (`examId`) REFERENCES `Exam`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ExamSubjectMap` ADD CONSTRAINT `ExamSubjectMap_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PassEntitlement` ADD CONSTRAINT `PassEntitlement_passId_fkey` FOREIGN KEY (`passId`) REFERENCES `Pass`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PassEntitlement` ADD CONSTRAINT `PassEntitlement_examId_fkey` FOREIGN KEY (`examId`) REFERENCES `Exam`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PassEntitlement` ADD CONSTRAINT `PassEntitlement_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `ExamCategory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PassEntitlement` ADD CONSTRAINT `PassEntitlement_seriesId_fkey` FOREIGN KEY (`seriesId`) REFERENCES `TestSeries`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PassEntitlement` ADD CONSTRAINT `PassEntitlement_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Test` ADD CONSTRAINT `Test_examId_fkey` FOREIGN KEY (`examId`) REFERENCES `Exam`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TestVersion` ADD CONSTRAINT `TestVersion_testId_fkey` FOREIGN KEY (`testId`) REFERENCES `Test`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TestSection` ADD CONSTRAINT `TestSection_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Question` ADD CONSTRAINT `Question_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Question` ADD CONSTRAINT `Question_chapterId_fkey` FOREIGN KEY (`chapterId`) REFERENCES `Chapter`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Question` ADD CONSTRAINT `Question_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `Topic`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Question` ADD CONSTRAINT `Question_subtopicId_fkey` FOREIGN KEY (`subtopicId`) REFERENCES `Subtopic`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Question` ADD CONSTRAINT `Question_passageId_fkey` FOREIGN KEY (`passageId`) REFERENCES `QuestionPassage`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuestionExamMap` ADD CONSTRAINT `QuestionExamMap_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `Question`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuestionExamMap` ADD CONSTRAINT `QuestionExamMap_examId_fkey` FOREIGN KEY (`examId`) REFERENCES `Exam`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attempt` ADD CONSTRAINT `Attempt_testVersionId_fkey` FOREIGN KEY (`testVersionId`) REFERENCES `TestVersion`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attempt` ADD CONSTRAINT `Attempt_enrollmentId_fkey` FOREIGN KEY (`enrollmentId`) REFERENCES `Enrollment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttemptQuestion` ADD CONSTRAINT `AttemptQuestion_attemptId_fkey` FOREIGN KEY (`attemptId`) REFERENCES `Attempt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttemptQuestion` ADD CONSTRAINT `AttemptQuestion_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `Question`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttemptSection` ADD CONSTRAINT `AttemptSection_attemptId_fkey` FOREIGN KEY (`attemptId`) REFERENCES `Attempt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AttemptIntegrityEvent` ADD CONSTRAINT `AttemptIntegrityEvent_attemptId_fkey` FOREIGN KEY (`attemptId`) REFERENCES `Attempt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ManualEvaluation` ADD CONSTRAINT `ManualEvaluation_attemptId_fkey` FOREIGN KEY (`attemptId`) REFERENCES `Attempt`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ManualEvaluation` ADD CONSTRAINT `ManualEvaluation_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `Question`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ManualEvaluation` ADD CONSTRAINT `ManualEvaluation_evaluatorId_fkey` FOREIGN KEY (`evaluatorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TypingPassage` ADD CONSTRAINT `TypingPassage_testId_fkey` FOREIGN KEY (`testId`) REFERENCES `Test`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TypingAttempt` ADD CONSTRAINT `TypingAttempt_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TypingAttempt` ADD CONSTRAINT `TypingAttempt_testId_fkey` FOREIGN KEY (`testId`) REFERENCES `Test`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TypingAttempt` ADD CONSTRAINT `TypingAttempt_passageId_fkey` FOREIGN KEY (`passageId`) REFERENCES `TypingPassage`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuestionBookmark` ADD CONSTRAINT `QuestionBookmark_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuestionBookmark` ADD CONSTRAINT `QuestionBookmark_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `Question`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuestionReport` ADD CONSTRAINT `QuestionReport_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuestionReport` ADD CONSTRAINT `QuestionReport_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `Question`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `QuestionImportBatch` ADD CONSTRAINT `QuestionImportBatch_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
