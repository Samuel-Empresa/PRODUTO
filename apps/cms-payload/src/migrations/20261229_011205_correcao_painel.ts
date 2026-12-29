import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "payload"."enum_ai_providers_funcao" AS ENUM('texto', 'visao', 'embeddings');
  CREATE TABLE "payload"."ai_providers" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar NOT NULL,
  	"slug" varchar NOT NULL,
  	"funcao" "payload"."enum_ai_providers_funcao" DEFAULT 'texto' NOT NULL,
  	"modelo" varchar,
  	"prioridade" numeric DEFAULT 100 NOT NULL,
  	"ativo" boolean DEFAULT true,
  	"timeout_ms" numeric DEFAULT 12000,
  	"atraso_corrida_ms" numeric DEFAULT 3000,
  	"quota_diaria" numeric,
  	"variavel_chave" varchar,
  	"notas" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload"."businesses" ADD COLUMN "video_url" varchar;
  ALTER TABLE "payload"."_businesses_v" ADD COLUMN "version_video_url" varchar;
  ALTER TABLE "payload"."media" ADD COLUMN "_objectkey" varchar;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD COLUMN "ai_providers_id" integer;
  CREATE INDEX "ai_providers_slug_idx" ON "payload"."ai_providers" USING btree ("slug");
  CREATE INDEX "ai_providers_updated_at_idx" ON "payload"."ai_providers" USING btree ("updated_at");
  CREATE INDEX "ai_providers_created_at_idx" ON "payload"."ai_providers" USING btree ("created_at");
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_ai_providers_fk" FOREIGN KEY ("ai_providers_id") REFERENCES "payload"."ai_providers"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_ai_providers_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("ai_providers_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."ai_providers" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "payload"."ai_providers" CASCADE;
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_ai_providers_fk";
  
  DROP INDEX "payload"."payload_locked_documents_rels_ai_providers_id_idx";
  ALTER TABLE "payload"."businesses" DROP COLUMN "video_url";
  ALTER TABLE "payload"."_businesses_v" DROP COLUMN "version_video_url";
  ALTER TABLE "payload"."media" DROP COLUMN "_objectkey";
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP COLUMN "ai_providers_id";
  DROP TYPE "payload"."enum_ai_providers_funcao";`)
}
