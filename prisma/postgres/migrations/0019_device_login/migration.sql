-- AlterTable
ALTER TABLE "auth_sessions" ADD COLUMN "client_name" TEXT;

-- CreateTable
CREATE TABLE "device_login_grants" (
    "id" TEXT NOT NULL,
    "flow" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "secret_hash" TEXT NOT NULL,
    "user_code" TEXT,
    "user_id" TEXT,
    "client_name" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "last_polled_at" TIMESTAMP(3),
    "decided_at" TIMESTAMP(3),
    "consumed_at" TIMESTAMP(3),
    "session_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_login_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "device_login_grants_secret_hash_key" ON "device_login_grants"("secret_hash");
CREATE UNIQUE INDEX "device_login_grants_user_code_key" ON "device_login_grants"("user_code");
CREATE INDEX "device_login_grants_user_id_idx" ON "device_login_grants"("user_id");
CREATE INDEX "device_login_grants_expires_at_idx" ON "device_login_grants"("expires_at");

-- AddForeignKey
ALTER TABLE "device_login_grants" ADD CONSTRAINT "device_login_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
