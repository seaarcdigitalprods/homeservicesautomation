-- Foundation migration. Domain tables arrive with the tenancy/RLS workstream.
CREATE TABLE "prisma_placeholder" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prisma_placeholder_pkey" PRIMARY KEY ("id")
);
