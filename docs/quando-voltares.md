# Plataforma — resumo atual (28 dez 2026)

> Substitui o resumo de 26 dez: o lote pendente já foi aprovado e executado.
> As mensagens preparadas entre 24–26 dez que diziam "ainda não está no
> preview / lote pendente" ficaram obsoletas e não devem ser enviadas.

## No ar (pré-visualizações gratuitas, sem domínio próprio nem lançamento)
- Plataforma: https://produto-preview.pages.dev/ — dados reais do Supabase,
  ainda 3 negócios de exemplo fictícios; busca texto/voz PT-AO com IA real,
  PWA/offline, assistente com validação anti-invenção, horário com selo
  aberto/fechado (hora de Luanda), stock/esgotado, entrega/garantia/promoção,
  partilha, telefone/Ligar, município/endereço/localização, termos/livro de
  reclamações e condições do produto.
- Admin: https://produto-admin-preview.pages.dev/
- Área do gerente (só leitura, botão "Pedir alteração"):
  https://produto-dono-preview.pages.dev/
- UI/UX refeito igual às capturas de Samuel e aprovado; tela inicial
  minimalista (só logo + pesquisa) no ar e aprovada em 28 dez.

## Executado em 28 dez (lote aprovado por Samuel)
- Migrações 0005–0008 aplicadas (métricas, município, endereço,
  planos/subscrições/pagamentos/e-mails/roles); 14 tabelas, RLS em todas.
- Três previews redeployados; push GitHub até ao commit `b501464`.
- Bases exigidas integradas e testadas localmente: Payload em português como
  GUI interna (gerentes não editam) e arquitetura adaptada do Open SaaS;
  suite 140/140. Payload preparado para Render gratuito
  (`docs/render-payload.md`), ainda sem deploy — Samuel adiou criar a conta.

## Feito em 28 dez (pedido de Samuel)
- 31 botões/abas funcionais, vidro/transparência (liquid glass) e vídeo de
  fundo atrás das superfícies, sem danificar a UI/UX aprovada — no ar
  (deployment `74978944`, commit `920a22e`, web 67/67, suite 144/144);
  câmara com foto-busca real por IA de visão gratuita provada ao vivo.
  Migração `0009_foto_video_url.sql` pronta mas não aplicada, aguarda
  aprovação dele.

## Pendentes de Samuel (um de cada vez, sem empilhar)
- Conta Render com GitHub para o Payload; permissão Workflows (write) no
  GitHub para o CI; converter chaves do Worker para Secret
  (`docs/guia-secrets-cloudflare.md`); regenerar a secret do Supabase colada
  no chat (nunca usada nem guardada); utilizador Auth admin; nome final/
  domínio; preços dos planos e Multicaixa/IBAN; provedor de e-mail; número
  WhatsApp de apoio da equipa; apertar RLS do gerente para só-leitura também
  por API direta; testar o assistente com garak antes do lançamento.
