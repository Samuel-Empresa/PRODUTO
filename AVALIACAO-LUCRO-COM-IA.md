# Avaliação — imagens "Lucro com IA" (16 imagens, 2026-12-28)

Plataforma de referência: catálogo conversacional Luanda — Astro (web/PWA) + Next.js (admin/dono) + Supabase (Postgres/RLS/Auth) + Cloudflare (Pages/Worker IA) + Upstash Vector + Minisearch; já construída, preview no ar, IA real provada, suite 114/114. Veredictos: **usar/integrar**, **estudar/imitir ideia**, **ignorar** (para esta plataforma, agora).

## 1. Open SaaS (#7) — CORRIGIDO 2026-12-28: usar como guia/base
- Promete: login, cobrança por assinatura e painel admin "já ligados".
- Real: boilerplate SaaS gratuito sobre o framework Wasp (React+Node+Prisma), auth, Stripe/Polar, admin, email, jobs. MIT, $0.
- Veredicto original (ignorar) estava errado — correção de Samuel: Open SaaS é o guia de como é feita uma app web completa e base para gerir o backend sem codificar. Integrado por adaptação de arquitetura (sem Wasp): packages/planos, packages/emails, migração 0008, ecrã admin /planos, docs/mapa-app-completa-open-saas.md. Pagamentos Angola: manual Multicaixa/transferência primeiro.

## 2. Payload (#5) — CORRIGIDO 2026-12-28: integrado
- Promete: "o cliente troca texto·foto·preço, site com painel — é o que todo dono de negócio pede depois".
- Real: CMS headless/fullstack Next.js, MIT, self-host gratuito (custo = hosting+BD); Payload Cloud fechado a novos projetos; adquirido pela Figma (2025), core continua MIT.
- Veredicto original (ignorar) estava errado — correção de Samuel: painel visual completo sem código é requisito. Integrado em apps/cms-payload (Payload 3.97, PT, fotos/media, categorias, planos, utilizadores, páginas, definições, access control dono/admin, sync→Supabase simulado provado, test:painel 23/23). Supabase continua fonte pública; produção do painel por alojar.

## 3. reanimate (#15) — estudar/imitir, uso pontual
- Promete: copia animações de sites/vídeos até o movimento ficar igual.
- Real: skill de agente (Claude Code) MIT que faz engenharia reversa de animação frame a frame e prova a cópia. Grátis.
- Veredicto: útil como ferramenta de desenvolvimento quando Samuel trouxer uma referência de animação para a interface — não é peça da plataforma. Atenção: copiar movimento ≠ copiar assets/marca de terceiros.

## 4. DevBox (#6) — ignorar agora
- Promete: do chamado ao pull request — planeja, codifica, testa e revê o próprio trabalho.
- Real: harness autónomo de engenharia da RudderStack, MIT, self-hosted (Docker/Kubernetes, sandbox por tarefa, Linear/GitHub, chaves próprias).
- Veredicto: duplica o que a Muse já faz neste projeto e exige infraestrutura pesada para uma equipa de engenharia inteira. Sem dor real agora.

## 5. Liquid Glass UI (#10) — ignorar na web pública; talvez admin
- Promete: botões de vidro líquido para React.
- Real: ~20 componentes React em WebGL2 com física de mola, MIT, React 19 + Tailwind v4.
- Veredicto: WebGL em telemóveis baratos de Luanda = peso/bateria/risco; a web pública é Astro leve e simples para qualquer pessoa. No máximo, um toque no admin/dono desktop — e mesmo aí, valor baixo. Não integrar.

## 6. Jellykit — estudar/imitir ideia (não integrar)
- Promete: 543+ ferramentas grátis num link, viral.
- Real: caixa de ferramentas no browser (~552), tudo local sem upload, sem conta, grátis com patrocínios; autor solo.
- Veredicto: não é peça da plataforma, mas a ideia serve duas vezes: (a) utilitários locais para o dono (comprimir foto do produto antes de subir, gerar QR do negócio) dentro da área do dono; (b) lição de distribuição — ferramenta grátis útil traz tráfego. Não depender do site de terceiros.

## 7. garak (#15) — usar (antes do lançamento)
- Promete: ataca o chatbot com 190+ testes antes dos outros; prompt injection e respostas perigosas.
- Real: scanner de vulnerabilidades LLM da NVIDIA, Apache-2.0, grátis (custo = chamadas ao modelo). Probes de injection, jailbreak, fuga de dados, alucinação.
- Veredicto: resolve dor real — o assistente IA público não pode inventar preços, revelar NIF/contactos nem obedecer a injection. Correr contra o Worker antes do lançamento e a cada troca de modelo, com conjunto pequeno de probes e orçamento de chamadas controlado. É a única integração recomendada já.

## 8. Minimal Gallery — estudar/imitir
- Promete: sites bonitos e funcionais (galeria).
- Real: galeria curada de sites minimalistas desde 2013, grátis a navegar.
- Veredicto: referência de design para a web pública simples/legível. Sem integração.

## 9. Icon Design (#14) — estudar/uso pontual
- Promete: skill que desenha e corrige os ícones do aplicativo.
- Real: skill de agente MIT que desenha ícones em falta no estilo dos existentes.
- Veredicto: útil se um dia faltarem ícones próprios (categorias de negócio angolanas); hoje Lucide chega. Ferramenta de desenvolvimento, não da plataforma.

## 10. Dark.design — ignorar (referência fraca aqui)
- Promete: sites dark selecionados.
- Real: galeria grátis de sites em tema escuro.
- Veredicto: a plataforma é clara/simples para o público geral; modo escuro não é prioridade. Referência ocasional apenas.

## 11. Uncut (uncut.wtf) — estudar
- Promete: (site de fontes, sem promessa na imagem).
- Real: catálogo curado de ~163 fontes livres/open-source de designers independentes, grátis; licença varia por fonte — verificar cada uma.
- Veredicto: fonte de tipografia quando a marca fechar (nome/domínio). Não integrar nada.

## 12. Design Spells — estudar/imitir
- Promete: detalhes mobile que parecem magia.
- Real: feed curado de micro-interações/detalhes de produtos reais, grátis.
- Veredicto: boas ideias pequenas para busca/cards/assistente (o "detalhe que se lembra"). Imitar técnica, não copiar.

## 13. CTA Gallery — estudar/imitir
- Promete: galeria de CTAs.
- Real: blocos de call-to-action de sites reais por tipo, grátis.
- Veredicto: referência para botões que convertem: "Conversar WhatsApp", "Regista grátis", página do negócio. Sem integração.

## 14. Rebrand (rebrand.gallery) — estudar
- Promete: melhores inspirações para reformulação de marca e identidade visual.
- Real: galeria de rebrands/identidades; grátis a navegar (200 shots/dia), Pro pago.
- Veredicto: útil na decisão de nome/marca (Vitralia ou outro) e identidade da plataforma. Não pagar Pro agora.

## 15. Allo (#14) — candidata a usar (tipografia)
- Promete: fonte grátis e variável para telas/interfaces, ajustável em três eixos.
- Real: fonte variável derivada da Inter (peso, redondez, tamanho ótico), SIL OFL 1.1, grátis comercial, WOFF2/npm.
- Veredicto: candidata séria a fonte da plataforma: legível, amigável, números tabulares para preços KZ. Testar peso do WOFF2 subset antes; decidir com a marca. Não trocar já sem teste visual de Samuel.

## 16. bot-avatar (#15) — ignorar na plataforma
- Promete: desenho de frente vira avatar que segue o cursor.
- Real: web component 2.5D WebGL, código MIT; personagens demo só uso não-comercial.
- Veredicto: giro para mascote/assistente pessoal, peso e distração a mais no catálogo público; cursor nem existe no telemóvel. Não integrar.

## Recomendação final ordenada
1. **garak** — correr antes do lançamento contra o assistente IA (segurança real, grátis).
2. **Allo** — testar como fonte da marca quando o nome fechar.
3. **Jellykit (ideia)** — utilitários locais para o dono: comprimir foto, QR do negócio.
4. **Referências de design grátis** — Minimal Gallery, Design Spells, CTA Gallery, Rebrand, Uncut: usar como inspiração pontual, sem pagar.
5. **Skills pontuais** — reanimate e Icon Design só quando houver referência/ícone concreto.
6. **Ignorar** — DevBox, Liquid Glass, Dark.design, bot-avatar. Open SaaS e Payload: integrados/adaptados em 2026-12-28 por correção de Samuel (ver secções 1–2).

Fontes: imagens enviadas por Samuel; github.com/wasp-lang/open-saas; payloadcms.com (MIT/self-host); github.com/NVIDIA/garak; github.com/rudderlabs/devbox; jellykit.site; github.com/bilalgursen/liquid-glass; github.com/joshpuckett/allo (OFL-1.1); github.com/NiazMorshed2007/reanimate; github.com/Jaciezyt/bot-avatar; minimal.gallery; dark.design; designspells.com; cta.gallery; rebrand.gallery/pricing; uncut.wtf.
