-- Local development only: Prisma Migrate needs to create/use a shadow database.
CREATE DATABASE IF NOT EXISTS examcampus_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON *.* TO 'examcampus'@'%';
FLUSH PRIVILEGES;
