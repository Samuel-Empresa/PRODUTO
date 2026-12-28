import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Migração inicial do painel Payload (gerada em 2026-12-28 com
// `payload migrate:create inicial`, revista à mão só neste cabeçalho e na
// criação do schema). Cria tudo dentro do schema "payload" do Postgres do
// Supabase, sem tocar nas tabelas públicas (public.*).
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  // O schema pode ainda não existir numa base nova (ex.: Supabase).
  await db.execute(sql`CREATE SCHEMA IF NOT EXISTS "payload";`)
  await db.execute(sql`
   CREATE TYPE "payload"."enum_businesses_municipio" AS ENUM('Belas', 'Cabiri', 'Cacuaco', 'Calumbo', 'Cazenga', 'Funda', 'Hoji ya Henda', 'Ícolo e Bengo', 'Ingombota', 'Kilamba', 'Kilamba Kiaxi', 'Luanda', 'Maianga', 'Mulenvos', 'Mussulo', 'Quiçama', 'Rangel', 'Sambizanga', 'Talatona', 'Viana');
  CREATE TYPE "payload"."enum_businesses_estado_moderacao" AS ENUM('em-analise', 'aprovado', 'suspenso');
  CREATE TYPE "payload"."enum_businesses_status" AS ENUM('draft', 'published');
  CREATE TYPE "payload"."enum__businesses_v_version_municipio" AS ENUM('Belas', 'Cabiri', 'Cacuaco', 'Calumbo', 'Cazenga', 'Funda', 'Hoji ya Henda', 'Ícolo e Bengo', 'Ingombota', 'Kilamba', 'Kilamba Kiaxi', 'Luanda', 'Maianga', 'Mulenvos', 'Mussulo', 'Quiçama', 'Rangel', 'Sambizanga', 'Talatona', 'Viana');
  CREATE TYPE "payload"."enum__businesses_v_version_estado_moderacao" AS ENUM('em-analise', 'aprovado', 'suspenso');
  CREATE TYPE "payload"."enum__businesses_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "payload"."enum_products_tipo" AS ENUM('produto', 'servico');
  CREATE TYPE "payload"."enum_products_unidade" AS ENUM('unidade', 'kg', 'litro', 'pacote', 'caixa', 'saco', 'serviço');
  CREATE TYPE "payload"."enum_products_disponibilidade" AS ENUM('mostrar', 'esgotado', 'oculto');
  CREATE TYPE "payload"."enum_products_status" AS ENUM('draft', 'published');
  CREATE TYPE "payload"."enum__products_v_version_tipo" AS ENUM('produto', 'servico');
  CREATE TYPE "payload"."enum__products_v_version_unidade" AS ENUM('unidade', 'kg', 'litro', 'pacote', 'caixa', 'saco', 'serviço');
  CREATE TYPE "payload"."enum__products_v_version_disponibilidade" AS ENUM('mostrar', 'esgotado', 'oculto');
  CREATE TYPE "payload"."enum__products_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "payload"."enum_pages_status" AS ENUM('draft', 'published');
  CREATE TYPE "payload"."enum__pages_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "payload"."enum_users_role" AS ENUM('admin', 'dono');
  CREATE TABLE "payload"."businesses" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar,
  	"slug" varchar,
  	"descricao" varchar,
  	"foto_capa_id" integer,
  	"categoria_id" integer,
  	"whatsapp" varchar,
  	"telefone" varchar,
  	"bairro" varchar,
  	"municipio" "payload"."enum_businesses_municipio",
  	"endereco" varchar,
  	"horario_texto" varchar,
  	"condicoes_entrega" varchar,
  	"condicoes_garantia" varchar,
  	"promocao" varchar,
  	"latitude" numeric,
  	"longitude" numeric,
  	"termos_url" varchar,
  	"livro_reclamacoes_url" varchar,
  	"dono_id" integer,
  	"estado_moderacao" "payload"."enum_businesses_estado_moderacao" DEFAULT 'em-analise',
  	"destaque" boolean DEFAULT false,
  	"supabase_id" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "payload"."enum_businesses_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "payload"."businesses_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE "payload"."_businesses_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_nome" varchar,
  	"version_slug" varchar,
  	"version_descricao" varchar,
  	"version_foto_capa_id" integer,
  	"version_categoria_id" integer,
  	"version_whatsapp" varchar,
  	"version_telefone" varchar,
  	"version_bairro" varchar,
  	"version_municipio" "payload"."enum__businesses_v_version_municipio",
  	"version_endereco" varchar,
  	"version_horario_texto" varchar,
  	"version_condicoes_entrega" varchar,
  	"version_condicoes_garantia" varchar,
  	"version_promocao" varchar,
  	"version_latitude" numeric,
  	"version_longitude" numeric,
  	"version_termos_url" varchar,
  	"version_livro_reclamacoes_url" varchar,
  	"version_dono_id" integer,
  	"version_estado_moderacao" "payload"."enum__businesses_v_version_estado_moderacao" DEFAULT 'em-analise',
  	"version_destaque" boolean DEFAULT false,
  	"version_supabase_id" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "payload"."enum__businesses_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "payload"."_businesses_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE "payload"."products" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar,
  	"tipo" "payload"."enum_products_tipo" DEFAULT 'produto',
  	"descricao" varchar,
  	"preco_kz" numeric,
  	"foto_id" integer,
  	"stock" numeric,
  	"unidade" "payload"."enum_products_unidade",
  	"disponibilidade" "payload"."enum_products_disponibilidade" DEFAULT 'mostrar',
  	"condicoes" varchar,
  	"categoria_id" integer,
  	"negocio_id" integer,
  	"dono_id" integer,
  	"destaque" boolean DEFAULT false,
  	"supabase_id" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "payload"."enum_products_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "payload"."products_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE "payload"."_products_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_nome" varchar,
  	"version_tipo" "payload"."enum__products_v_version_tipo" DEFAULT 'produto',
  	"version_descricao" varchar,
  	"version_preco_kz" numeric,
  	"version_foto_id" integer,
  	"version_stock" numeric,
  	"version_unidade" "payload"."enum__products_v_version_unidade",
  	"version_disponibilidade" "payload"."enum__products_v_version_disponibilidade" DEFAULT 'mostrar',
  	"version_condicoes" varchar,
  	"version_categoria_id" integer,
  	"version_negocio_id" integer,
  	"version_dono_id" integer,
  	"version_destaque" boolean DEFAULT false,
  	"version_supabase_id" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "payload"."enum__products_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "payload"."_products_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"media_id" integer
  );
  
  CREATE TABLE "payload"."media" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"alt" varchar NOT NULL,
  	"dono_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric,
  	"sizes_miniatura_url" varchar,
  	"sizes_miniatura_width" numeric,
  	"sizes_miniatura_height" numeric,
  	"sizes_miniatura_mime_type" varchar,
  	"sizes_miniatura_filesize" numeric,
  	"sizes_miniatura_filename" varchar,
  	"sizes_cartao_url" varchar,
  	"sizes_cartao_width" numeric,
  	"sizes_cartao_height" numeric,
  	"sizes_cartao_mime_type" varchar,
  	"sizes_cartao_filesize" numeric,
  	"sizes_cartao_filename" varchar
  );
  
  CREATE TABLE "payload"."categories" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar NOT NULL,
  	"slug" varchar,
  	"descricao" varchar,
  	"ordem" numeric DEFAULT 0,
  	"ativo" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload"."plans" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar NOT NULL,
  	"slug" varchar,
  	"descricao" varchar,
  	"preco_kz_mes" numeric DEFAULT 0,
  	"limite_produtos" numeric,
  	"limite_fotos" numeric,
  	"destaque_na_busca" boolean DEFAULT false,
  	"ordem" numeric DEFAULT 0,
  	"ativo" boolean DEFAULT true,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload"."pages" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"titulo" varchar,
  	"slug" varchar,
  	"conteudo" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"_status" "payload"."enum_pages_status" DEFAULT 'draft'
  );
  
  CREATE TABLE "payload"."_pages_v" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"parent_id" integer,
  	"version_titulo" varchar,
  	"version_slug" varchar,
  	"version_conteudo" jsonb,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version__status" "payload"."enum__pages_v_version_status" DEFAULT 'draft',
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"latest" boolean
  );
  
  CREATE TABLE "payload"."users_sessions" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"created_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone NOT NULL
  );
  
  CREATE TABLE "payload"."users" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome" varchar NOT NULL,
  	"role" "payload"."enum_users_role" DEFAULT 'dono' NOT NULL,
  	"telefone" varchar,
  	"plano_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"email" varchar NOT NULL,
  	"reset_password_token" varchar,
  	"reset_password_expiration" timestamp(3) with time zone,
  	"salt" varchar,
  	"hash" varchar,
  	"reset_password_requested_at" timestamp(3) with time zone,
  	"login_attempts" numeric DEFAULT 0,
  	"lock_until" timestamp(3) with time zone
  );
  
  CREATE TABLE "payload"."payload_kv" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"data" jsonb NOT NULL
  );
  
  CREATE TABLE "payload"."payload_locked_documents" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"global_slug" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload"."payload_locked_documents_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"businesses_id" integer,
  	"products_id" integer,
  	"media_id" integer,
  	"categories_id" integer,
  	"plans_id" integer,
  	"pages_id" integer,
  	"users_id" integer
  );
  
  CREATE TABLE "payload"."payload_preferences" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar,
  	"value" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload"."payload_preferences_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  
  CREATE TABLE "payload"."payload_migrations" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar,
  	"batch" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload"."definicoes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"nome_plataforma" varchar DEFAULT 'PRODUTO (nome temporário)' NOT NULL,
  	"slogan" varchar,
  	"texto_inicial_titulo" varchar DEFAULT 'O que procuras hoje?',
  	"texto_inicial_descricao" varchar DEFAULT 'Pergunta por texto ou voz e encontra lojas perto de ti em Luanda.',
  	"whatsapp_suporte" varchar,
  	"email_suporte" varchar,
  	"manutencao" boolean DEFAULT false,
  	"mensagem_manutencao" varchar,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload"."businesses" ADD CONSTRAINT "businesses_foto_capa_id_media_id_fk" FOREIGN KEY ("foto_capa_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."businesses" ADD CONSTRAINT "businesses_categoria_id_categories_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "payload"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."businesses" ADD CONSTRAINT "businesses_dono_id_users_id_fk" FOREIGN KEY ("dono_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."businesses_rels" ADD CONSTRAINT "businesses_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."businesses_rels" ADD CONSTRAINT "businesses_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "payload"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."_businesses_v" ADD CONSTRAINT "_businesses_v_parent_id_businesses_id_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_businesses_v" ADD CONSTRAINT "_businesses_v_version_foto_capa_id_media_id_fk" FOREIGN KEY ("version_foto_capa_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_businesses_v" ADD CONSTRAINT "_businesses_v_version_categoria_id_categories_id_fk" FOREIGN KEY ("version_categoria_id") REFERENCES "payload"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_businesses_v" ADD CONSTRAINT "_businesses_v_version_dono_id_users_id_fk" FOREIGN KEY ("version_dono_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_businesses_v_rels" ADD CONSTRAINT "_businesses_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."_businesses_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."_businesses_v_rels" ADD CONSTRAINT "_businesses_v_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "payload"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."products" ADD CONSTRAINT "products_foto_id_media_id_fk" FOREIGN KEY ("foto_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."products" ADD CONSTRAINT "products_categoria_id_categories_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "payload"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."products" ADD CONSTRAINT "products_negocio_id_businesses_id_fk" FOREIGN KEY ("negocio_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."products" ADD CONSTRAINT "products_dono_id_users_id_fk" FOREIGN KEY ("dono_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."products_rels" ADD CONSTRAINT "products_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."products_rels" ADD CONSTRAINT "products_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "payload"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."_products_v" ADD CONSTRAINT "_products_v_parent_id_products_id_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."products"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_products_v" ADD CONSTRAINT "_products_v_version_foto_id_media_id_fk" FOREIGN KEY ("version_foto_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_products_v" ADD CONSTRAINT "_products_v_version_categoria_id_categories_id_fk" FOREIGN KEY ("version_categoria_id") REFERENCES "payload"."categories"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_products_v" ADD CONSTRAINT "_products_v_version_negocio_id_businesses_id_fk" FOREIGN KEY ("version_negocio_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_products_v" ADD CONSTRAINT "_products_v_version_dono_id_users_id_fk" FOREIGN KEY ("version_dono_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_products_v_rels" ADD CONSTRAINT "_products_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."_products_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."_products_v_rels" ADD CONSTRAINT "_products_v_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "payload"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."media" ADD CONSTRAINT "media_dono_id_users_id_fk" FOREIGN KEY ("dono_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."_pages_v" ADD CONSTRAINT "_pages_v_parent_id_pages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."users_sessions" ADD CONSTRAINT "users_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."users" ADD CONSTRAINT "users_plano_id_plans_id_fk" FOREIGN KEY ("plano_id") REFERENCES "payload"."plans"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."payload_locked_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_businesses_fk" FOREIGN KEY ("businesses_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_products_fk" FOREIGN KEY ("products_id") REFERENCES "payload"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "payload"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_categories_fk" FOREIGN KEY ("categories_id") REFERENCES "payload"."categories"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_plans_fk" FOREIGN KEY ("plans_id") REFERENCES "payload"."plans"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "payload"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "payload"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."payload_preferences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "payload"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "businesses_slug_idx" ON "payload"."businesses" USING btree ("slug");
  CREATE INDEX "businesses_foto_capa_idx" ON "payload"."businesses" USING btree ("foto_capa_id");
  CREATE INDEX "businesses_categoria_idx" ON "payload"."businesses" USING btree ("categoria_id");
  CREATE INDEX "businesses_dono_idx" ON "payload"."businesses" USING btree ("dono_id");
  CREATE INDEX "businesses_updated_at_idx" ON "payload"."businesses" USING btree ("updated_at");
  CREATE INDEX "businesses_created_at_idx" ON "payload"."businesses" USING btree ("created_at");
  CREATE INDEX "businesses__status_idx" ON "payload"."businesses" USING btree ("_status");
  CREATE INDEX "businesses_rels_order_idx" ON "payload"."businesses_rels" USING btree ("order");
  CREATE INDEX "businesses_rels_parent_idx" ON "payload"."businesses_rels" USING btree ("parent_id");
  CREATE INDEX "businesses_rels_path_idx" ON "payload"."businesses_rels" USING btree ("path");
  CREATE INDEX "businesses_rels_media_id_idx" ON "payload"."businesses_rels" USING btree ("media_id");
  CREATE INDEX "_businesses_v_parent_idx" ON "payload"."_businesses_v" USING btree ("parent_id");
  CREATE INDEX "_businesses_v_version_version_slug_idx" ON "payload"."_businesses_v" USING btree ("version_slug");
  CREATE INDEX "_businesses_v_version_version_foto_capa_idx" ON "payload"."_businesses_v" USING btree ("version_foto_capa_id");
  CREATE INDEX "_businesses_v_version_version_categoria_idx" ON "payload"."_businesses_v" USING btree ("version_categoria_id");
  CREATE INDEX "_businesses_v_version_version_dono_idx" ON "payload"."_businesses_v" USING btree ("version_dono_id");
  CREATE INDEX "_businesses_v_version_version_updated_at_idx" ON "payload"."_businesses_v" USING btree ("version_updated_at");
  CREATE INDEX "_businesses_v_version_version_created_at_idx" ON "payload"."_businesses_v" USING btree ("version_created_at");
  CREATE INDEX "_businesses_v_version_version__status_idx" ON "payload"."_businesses_v" USING btree ("version__status");
  CREATE INDEX "_businesses_v_created_at_idx" ON "payload"."_businesses_v" USING btree ("created_at");
  CREATE INDEX "_businesses_v_updated_at_idx" ON "payload"."_businesses_v" USING btree ("updated_at");
  CREATE INDEX "_businesses_v_latest_idx" ON "payload"."_businesses_v" USING btree ("latest");
  CREATE INDEX "_businesses_v_rels_order_idx" ON "payload"."_businesses_v_rels" USING btree ("order");
  CREATE INDEX "_businesses_v_rels_parent_idx" ON "payload"."_businesses_v_rels" USING btree ("parent_id");
  CREATE INDEX "_businesses_v_rels_path_idx" ON "payload"."_businesses_v_rels" USING btree ("path");
  CREATE INDEX "_businesses_v_rels_media_id_idx" ON "payload"."_businesses_v_rels" USING btree ("media_id");
  CREATE INDEX "products_foto_idx" ON "payload"."products" USING btree ("foto_id");
  CREATE INDEX "products_categoria_idx" ON "payload"."products" USING btree ("categoria_id");
  CREATE INDEX "products_negocio_idx" ON "payload"."products" USING btree ("negocio_id");
  CREATE INDEX "products_dono_idx" ON "payload"."products" USING btree ("dono_id");
  CREATE INDEX "products_updated_at_idx" ON "payload"."products" USING btree ("updated_at");
  CREATE INDEX "products_created_at_idx" ON "payload"."products" USING btree ("created_at");
  CREATE INDEX "products__status_idx" ON "payload"."products" USING btree ("_status");
  CREATE INDEX "products_rels_order_idx" ON "payload"."products_rels" USING btree ("order");
  CREATE INDEX "products_rels_parent_idx" ON "payload"."products_rels" USING btree ("parent_id");
  CREATE INDEX "products_rels_path_idx" ON "payload"."products_rels" USING btree ("path");
  CREATE INDEX "products_rels_media_id_idx" ON "payload"."products_rels" USING btree ("media_id");
  CREATE INDEX "_products_v_parent_idx" ON "payload"."_products_v" USING btree ("parent_id");
  CREATE INDEX "_products_v_version_version_foto_idx" ON "payload"."_products_v" USING btree ("version_foto_id");
  CREATE INDEX "_products_v_version_version_categoria_idx" ON "payload"."_products_v" USING btree ("version_categoria_id");
  CREATE INDEX "_products_v_version_version_negocio_idx" ON "payload"."_products_v" USING btree ("version_negocio_id");
  CREATE INDEX "_products_v_version_version_dono_idx" ON "payload"."_products_v" USING btree ("version_dono_id");
  CREATE INDEX "_products_v_version_version_updated_at_idx" ON "payload"."_products_v" USING btree ("version_updated_at");
  CREATE INDEX "_products_v_version_version_created_at_idx" ON "payload"."_products_v" USING btree ("version_created_at");
  CREATE INDEX "_products_v_version_version__status_idx" ON "payload"."_products_v" USING btree ("version__status");
  CREATE INDEX "_products_v_created_at_idx" ON "payload"."_products_v" USING btree ("created_at");
  CREATE INDEX "_products_v_updated_at_idx" ON "payload"."_products_v" USING btree ("updated_at");
  CREATE INDEX "_products_v_latest_idx" ON "payload"."_products_v" USING btree ("latest");
  CREATE INDEX "_products_v_rels_order_idx" ON "payload"."_products_v_rels" USING btree ("order");
  CREATE INDEX "_products_v_rels_parent_idx" ON "payload"."_products_v_rels" USING btree ("parent_id");
  CREATE INDEX "_products_v_rels_path_idx" ON "payload"."_products_v_rels" USING btree ("path");
  CREATE INDEX "_products_v_rels_media_id_idx" ON "payload"."_products_v_rels" USING btree ("media_id");
  CREATE INDEX "media_dono_idx" ON "payload"."media" USING btree ("dono_id");
  CREATE INDEX "media_updated_at_idx" ON "payload"."media" USING btree ("updated_at");
  CREATE INDEX "media_created_at_idx" ON "payload"."media" USING btree ("created_at");
  CREATE UNIQUE INDEX "media_filename_idx" ON "payload"."media" USING btree ("filename");
  CREATE INDEX "media_sizes_miniatura_sizes_miniatura_filename_idx" ON "payload"."media" USING btree ("sizes_miniatura_filename");
  CREATE INDEX "media_sizes_cartao_sizes_cartao_filename_idx" ON "payload"."media" USING btree ("sizes_cartao_filename");
  CREATE UNIQUE INDEX "categories_slug_idx" ON "payload"."categories" USING btree ("slug");
  CREATE INDEX "categories_updated_at_idx" ON "payload"."categories" USING btree ("updated_at");
  CREATE INDEX "categories_created_at_idx" ON "payload"."categories" USING btree ("created_at");
  CREATE UNIQUE INDEX "plans_slug_idx" ON "payload"."plans" USING btree ("slug");
  CREATE INDEX "plans_updated_at_idx" ON "payload"."plans" USING btree ("updated_at");
  CREATE INDEX "plans_created_at_idx" ON "payload"."plans" USING btree ("created_at");
  CREATE UNIQUE INDEX "pages_slug_idx" ON "payload"."pages" USING btree ("slug");
  CREATE INDEX "pages_updated_at_idx" ON "payload"."pages" USING btree ("updated_at");
  CREATE INDEX "pages_created_at_idx" ON "payload"."pages" USING btree ("created_at");
  CREATE INDEX "pages__status_idx" ON "payload"."pages" USING btree ("_status");
  CREATE INDEX "_pages_v_parent_idx" ON "payload"."_pages_v" USING btree ("parent_id");
  CREATE INDEX "_pages_v_version_version_slug_idx" ON "payload"."_pages_v" USING btree ("version_slug");
  CREATE INDEX "_pages_v_version_version_updated_at_idx" ON "payload"."_pages_v" USING btree ("version_updated_at");
  CREATE INDEX "_pages_v_version_version_created_at_idx" ON "payload"."_pages_v" USING btree ("version_created_at");
  CREATE INDEX "_pages_v_version_version__status_idx" ON "payload"."_pages_v" USING btree ("version__status");
  CREATE INDEX "_pages_v_created_at_idx" ON "payload"."_pages_v" USING btree ("created_at");
  CREATE INDEX "_pages_v_updated_at_idx" ON "payload"."_pages_v" USING btree ("updated_at");
  CREATE INDEX "_pages_v_latest_idx" ON "payload"."_pages_v" USING btree ("latest");
  CREATE INDEX "users_sessions_order_idx" ON "payload"."users_sessions" USING btree ("_order");
  CREATE INDEX "users_sessions_parent_id_idx" ON "payload"."users_sessions" USING btree ("_parent_id");
  CREATE INDEX "users_plano_idx" ON "payload"."users" USING btree ("plano_id");
  CREATE INDEX "users_updated_at_idx" ON "payload"."users" USING btree ("updated_at");
  CREATE INDEX "users_created_at_idx" ON "payload"."users" USING btree ("created_at");
  CREATE UNIQUE INDEX "users_email_idx" ON "payload"."users" USING btree ("email");
  CREATE UNIQUE INDEX "payload_kv_key_idx" ON "payload"."payload_kv" USING btree ("key");
  CREATE INDEX "payload_locked_documents_global_slug_idx" ON "payload"."payload_locked_documents" USING btree ("global_slug");
  CREATE INDEX "payload_locked_documents_updated_at_idx" ON "payload"."payload_locked_documents" USING btree ("updated_at");
  CREATE INDEX "payload_locked_documents_created_at_idx" ON "payload"."payload_locked_documents" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_rels_order_idx" ON "payload"."payload_locked_documents_rels" USING btree ("order");
  CREATE INDEX "payload_locked_documents_rels_parent_idx" ON "payload"."payload_locked_documents_rels" USING btree ("parent_id");
  CREATE INDEX "payload_locked_documents_rels_path_idx" ON "payload"."payload_locked_documents_rels" USING btree ("path");
  CREATE INDEX "payload_locked_documents_rels_businesses_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("businesses_id");
  CREATE INDEX "payload_locked_documents_rels_products_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("products_id");
  CREATE INDEX "payload_locked_documents_rels_media_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("media_id");
  CREATE INDEX "payload_locked_documents_rels_categories_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("categories_id");
  CREATE INDEX "payload_locked_documents_rels_plans_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("plans_id");
  CREATE INDEX "payload_locked_documents_rels_pages_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("pages_id");
  CREATE INDEX "payload_locked_documents_rels_users_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("users_id");
  CREATE INDEX "payload_preferences_key_idx" ON "payload"."payload_preferences" USING btree ("key");
  CREATE INDEX "payload_preferences_updated_at_idx" ON "payload"."payload_preferences" USING btree ("updated_at");
  CREATE INDEX "payload_preferences_created_at_idx" ON "payload"."payload_preferences" USING btree ("created_at");
  CREATE INDEX "payload_preferences_rels_order_idx" ON "payload"."payload_preferences_rels" USING btree ("order");
  CREATE INDEX "payload_preferences_rels_parent_idx" ON "payload"."payload_preferences_rels" USING btree ("parent_id");
  CREATE INDEX "payload_preferences_rels_path_idx" ON "payload"."payload_preferences_rels" USING btree ("path");
  CREATE INDEX "payload_preferences_rels_users_id_idx" ON "payload"."payload_preferences_rels" USING btree ("users_id");
  CREATE INDEX "payload_migrations_updated_at_idx" ON "payload"."payload_migrations" USING btree ("updated_at");
  CREATE INDEX "payload_migrations_created_at_idx" ON "payload"."payload_migrations" USING btree ("created_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "payload"."businesses" CASCADE;
  DROP TABLE "payload"."businesses_rels" CASCADE;
  DROP TABLE "payload"."_businesses_v" CASCADE;
  DROP TABLE "payload"."_businesses_v_rels" CASCADE;
  DROP TABLE "payload"."products" CASCADE;
  DROP TABLE "payload"."products_rels" CASCADE;
  DROP TABLE "payload"."_products_v" CASCADE;
  DROP TABLE "payload"."_products_v_rels" CASCADE;
  DROP TABLE "payload"."media" CASCADE;
  DROP TABLE "payload"."categories" CASCADE;
  DROP TABLE "payload"."plans" CASCADE;
  DROP TABLE "payload"."pages" CASCADE;
  DROP TABLE "payload"."_pages_v" CASCADE;
  DROP TABLE "payload"."users_sessions" CASCADE;
  DROP TABLE "payload"."users" CASCADE;
  DROP TABLE "payload"."payload_kv" CASCADE;
  DROP TABLE "payload"."payload_locked_documents" CASCADE;
  DROP TABLE "payload"."payload_locked_documents_rels" CASCADE;
  DROP TABLE "payload"."payload_preferences" CASCADE;
  DROP TABLE "payload"."payload_preferences_rels" CASCADE;
  DROP TABLE "payload"."payload_migrations" CASCADE;
  DROP TABLE "payload"."definicoes" CASCADE;
  DROP TYPE "payload"."enum_businesses_municipio";
  DROP TYPE "payload"."enum_businesses_estado_moderacao";
  DROP TYPE "payload"."enum_businesses_status";
  DROP TYPE "payload"."enum__businesses_v_version_municipio";
  DROP TYPE "payload"."enum__businesses_v_version_estado_moderacao";
  DROP TYPE "payload"."enum__businesses_v_version_status";
  DROP TYPE "payload"."enum_products_tipo";
  DROP TYPE "payload"."enum_products_unidade";
  DROP TYPE "payload"."enum_products_disponibilidade";
  DROP TYPE "payload"."enum_products_status";
  DROP TYPE "payload"."enum__products_v_version_tipo";
  DROP TYPE "payload"."enum__products_v_version_unidade";
  DROP TYPE "payload"."enum__products_v_version_disponibilidade";
  DROP TYPE "payload"."enum__products_v_version_status";
  DROP TYPE "payload"."enum_pages_status";
  DROP TYPE "payload"."enum__pages_v_version_status";
  DROP TYPE "payload"."enum_users_role";`)
}
