# Testes E2E locais

Fluxos completos sem browser real e sem rede externa: o build do
frontend Astro (`apps/web/dist/`) é servido por um servidor estático
local (Node, porta livre) e os fluxos correm sobre os módulos reais
(`packages/busca`, `packages/registo`) com os dados de exemplo
**fictícios** marcados como tal.

## Como correr

```bash
# na raiz de produto/
npm run test:e2e          # usa o dist/ existente (faz build se faltar)
npm run test:e2e:build    # força build fresco antes de testar
npm test                  # unitários (busca/registo/worker) + E2E
npm run test:cobertura    # cobertura dos módulos críticos
```

Sem dependências novas: só o test runner do Node (`node --test`).
Requer `apps/web/node_modules` instalado para o build.

## O que cobre (15 testes)

- **`fluxo-busca.test.js`** — consultas da documentação
  (`funcional_plataforma.md` CU-001/CU-002/CU-004,
  `ideia_app_catalogo_especificacoes.md` §2.1): "loja perto de mim que
  vende arroz a 750KZ" → arroz no topo → card/página real no build →
  link `wa.me/2449XXXXXXXX` com mensagem pré-preenchida (produto,
  preço, "Ainda está disponível?"); "celular semelhante ao S20 mais
  barato"; "barbearia mais barata"; tecto de preço ("até 720KZ");
  sem resultados sem inventar negócios.
- **`paginas.test.js`** — rotas servidas do `dist/`: `/` (busca,
  exemplos, cards Saber mais/WhatsApp/Localização, selo de dados
  fictícios, `noindex`), `/negocio/<slug>/` de cada negócio do exemplo
  (produtos, preços, WhatsApp, sem NIF na página pública), links
  internos sem 404, rota inexistente devolve 404.
- **`registo.test.js`** — página `/registar/` com os campos da ficha +
  fluxo de validação: ficha válida do Sapú/Kilamba Kiaxi nasce
  `pendente` (não publica sem aprovação) e aprova para `ativo`;
  9 fichas inválidas recusadas com erro no campo certo (nome, bairro,
  município fora de Luanda, WhatsApp curto/sem 9, preço negativo ou em
  falta, NIF inválido, horário inválido); NIF opcional nos dois
  formatos.

## Cobertura (2026-12-21, unitários + E2E, `node --experimental-test-coverage`)

Meta da documentação (`testes_unitarios.md`): **80% nos módulos
críticos** (busca/registo). Resultado actual, acima da meta:

| Módulo | Linhas | Branches | Funções |
|---|---|---|---|
| `packages/busca/src/index.js` | 99,21% | 87,77% | 97,62% |
| `packages/busca/src/sinonimos.js` | 100% | 82,50% | 100% |
| `packages/busca/src/voz.js` | 95,00% | 77,55% | 90,91% |
| `packages/registo/src/index.js` | 98,75% | 91,10% | 100% |
| **Total medido** | **97,36%** | **87,16%** | **96,77%** |

Contagens na mesma data: E2E **15/15**, unitários busca+registo+worker
**72/72**.

**Fora desta medição (honesto):** o TypeScript do frontend
(`apps/web/src/lib/*.ts`) corre no browser e não entra na cobertura do
Node — é coberto indirectamente pelo HTML renderizado que estes E2E
verificam. Voz em browser real, Supabase/Upstash/IA reais e deploy
continuam por provar (ver `PROGRESSO.md`); nada aqui faz rede externa.

## Achados durante a escrita destes testes

1. **Filtro anti-reparação só no frontend.** `@produto/busca` sozinho
   punha "Troca de ecrã Galaxy S20" (45.000 Kz) como telemóvel "mais
   barato"; quem filtra reparações é `apps/web/src/lib/busca.ts`.
   Quando o Worker usar o pacote, precisa do mesmo filtro (ou o filtro
   desce para o pacote). O E2E reproduz o filtro do frontend e
   documenta-o no código.
2. **Ordem "S20 mais barato" diverge.** Frontend ordena só por preço
   (A14, 98.000 Kz, primeiro); o pacote pondera semelhança ao S20
   (S20 FE, 145.000 Kz, pode vir primeiro). Decisão de produto por
   fechar com Samuel; o E2E exige o invariante comum (sem reparação,
   A14 no top-3, topo abaixo dos 165.000 Kz do S20).
3. **Regex de WhatsApp da documentação estava errada**
   (`testes_unitarios.md`: `^\+2449\d{7}$` = 8 dígitos). Móvel
   angolano tem 9 dígitos; `packages/registo` já corrige para
   `9[1-9]\d{7}` com indicativo 244.
4. **Números fictícios seguros.** O catálogo de exemplo usa
   `244 90000000x` (prefixo 90 não atribuído): formato `wa.me`
   correcto para demonstrar, mas o validador de registo recusa-os —
   nunca são números reais de ninguém. Manter assim nos exemplos.
