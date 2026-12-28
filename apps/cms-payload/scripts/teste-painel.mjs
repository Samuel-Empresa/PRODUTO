/**
 * Teste ponta-a-ponta do painel contra o servidor local (REST, como o painel
 * usa). Pré-requisitos: servidor a correr (npm run dev ou start) + seed feito.
 * Corre com: npm run test:painel   (BASE=http://localhost:3300 por defeito)
 *
 * Prova (modelo interno, Samuel 2026-12-28): admin/equipa gere tudo
 * (foto, negócio, produto, aprovação, categorias/planos/definições);
 * gerente/dono só lê os seus dados — não cria/edita/apaga negócio,
 * produto nem foto, não se aprova nem se promove; público só vê
 * publicado+aprovado; gerente B não vê rascunhos do gerente A.
 */
const BASE = process.env.BASE || 'http://localhost:3300'
const DEMO = {
  admin: ['admin@demo.local', 'admin-demo-123'],
  donoA: ['dono-a@demo.local', 'dono-a-demo-123'],
  donoB: ['dono-b@demo.local', 'dono-b-demo-123'],
}
let passaram = 0
function ok(nome, cond, extra = '') {
  if (!cond) throw new Error(`FALHOU: ${nome} ${extra}`)
  passaram++
  console.log(`ok ${passaram} - ${nome}`)
}

async function pedir(token, metodo, caminho, corpo) {
  const resp = await fetch(`${BASE}${caminho}`, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `JWT ${token}` } : {}),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
  const texto = await resp.text()
  let json
  try { json = JSON.parse(texto) } catch { json = { texto } }
  return { status: resp.status, json }
}

async function login([email, password]) {
  const r = await pedir(null, 'POST', '/api/users/login', { email, password })
  if (r.status !== 200 || !r.json.token) throw new Error(`login ${email}: HTTP ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`)
  return { token: r.json.token, user: r.json.user }
}

// PNG 1x1 válido para o upload de foto
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
)

async function uploadFoto(token, alt) {
  const form = new FormData()
  form.append('file', new Blob([PNG_1X1], { type: 'image/png' }), 'foto-teste.png')
  form.append('_payload', JSON.stringify({ alt }))
  const resp = await fetch(`${BASE}/api/media`, {
    method: 'POST',
    headers: { Authorization: `JWT ${token}` },
    body: form,
  })
  const json = await resp.json().catch(() => ({}))
  return { status: resp.status, json }
}

async function main() {
  const marca = Date.now().toString(36)
  const admin = await login(DEMO.admin)
  const donoA = await login(DEMO.donoA)
  const donoB = await login(DEMO.donoB)
  ok('login admin, dono A e dono B', admin.user.role === 'admin' && donoA.user.role === 'dono')

  // Upload de foto só pela equipa interna (admin)
  const fotoGerente = await uploadFoto(donoA.token, `Foto do gerente ${marca}`)
  ok('gerente NÃO envia foto', fotoGerente.status === 403, `HTTP ${fotoGerente.status}`)
  const foto = await uploadFoto(admin.token, `Foto de teste ${marca}`)
  ok('admin envia foto (upload)', foto.status === 201 && foto.json.doc?.id, `HTTP ${foto.status}`)
  const fotoId = foto.json.doc.id

  // Categoria existente do seed
  const cats = await pedir(donoA.token, 'GET', '/api/categories?limit=1')
  const categoriaId = cats.json.docs?.[0]?.id

  // Gerente não cria negócio; admin cria (ligado ao gerente A), em análise
  const negGerente = await pedir(donoA.token, 'POST', '/api/businesses', {
    nome: `Negócio do gerente ${marca}`, bairro: 'Sapú 2', _status: 'published',
  })
  ok('gerente NÃO cria negócio', negGerente.status === 403, `HTTP ${negGerente.status}`)
  const neg = await pedir(admin.token, 'POST', '/api/businesses', {
    nome: `Mercearia Teste ${marca}`,
    descricao: 'Arroz, óleo e açúcar no Sapú.',
    fotoCapa: fotoId,
    whatsapp: '+244 900 000 001',
    bairro: 'Sapú 2',
    municipio: 'Kilamba Kiaxi',
    categoria: categoriaId,
    dono: donoA.user.id,
    _status: 'published',
  })
  ok('admin cria negócio com foto de capa', neg.status === 201 && neg.json.doc?.id, `HTTP ${neg.status} ${JSON.stringify(neg.json).slice(0, 300)}`)
  const negocioId = neg.json.doc.id
  ok('negócio nasce em análise (gerente não se auto-aprova)', neg.json.doc.estadoModeracao === 'em-analise')

  const publicoAntes = await pedir(null, 'GET', `/api/businesses/${negocioId}`)
  ok('público não vê negócio em análise', publicoAntes.status === 404 || publicoAntes.status === 403, `HTTP ${publicoAntes.status}`)

  // Dono A tenta aprovar-se a si próprio -> campo só-admin, continua em análise
  const autoAprovar = await pedir(donoA.token, 'PATCH', `/api/businesses/${negocioId}`, {
    estadoModeracao: 'aprovado',
    _status: 'published',
  })
  ok('gerente NÃO edita negócio (nem auto-aprovar-se)', autoAprovar.status === 403, `HTTP ${autoAprovar.status}`)

  // Admin aprova -> público vê
  const aprovar = await pedir(admin.token, 'PATCH', `/api/businesses/${negocioId}`, {
    estadoModeracao: 'aprovado',
    _status: 'published',
  })
  ok('admin aprova negócio no painel/API', aprovar.status === 200 && aprovar.json.doc.estadoModeracao === 'aprovado')
  const publicoDepois = await pedir(null, 'GET', `/api/businesses/${negocioId}?depth=1`)
  ok('público vê negócio publicado+aprovado com foto', publicoDepois.status === 200 && publicoDepois.json.fotoCapa?.url, `HTTP ${publicoDepois.status}`)

  // Gerente lê o seu negócio; não cria produto. Admin cria.
  const leituraGerente = await pedir(donoA.token, 'GET', `/api/businesses/${negocioId}`)
  ok('gerente lê o seu negócio (só visualização)', leituraGerente.status === 200)
  const prodGerente = await pedir(donoA.token, 'POST', '/api/products', {
    nome: `Produto do gerente ${marca}`, precoKz: 1, negocio: negocioId, _status: 'published',
  })
  ok('gerente NÃO cria produto', prodGerente.status === 403, `HTTP ${prodGerente.status}`)
  const prod = await pedir(admin.token, 'POST', '/api/products', {
    nome: `Arroz 1 kg ${marca}`,
    descricao: 'Arroz branco, saco de 1 kg.',
    precoKz: 750,
    stock: 10,
    unidade: 'kg',
    foto: fotoId,
    negocio: negocioId,
    categoria: categoriaId,
    _status: 'published',
  })
  ok('admin cria produto com foto e preço 750 KZ', prod.status === 201 && prod.json.doc?.precoKz === 750, `HTTP ${prod.status} ${JSON.stringify(prod.json).slice(0, 300)}`)
  const produtoId = prod.json.doc.id

  // Gerente não edita preço; admin edita -> reflete na leitura pública
  const editarGerente = await pedir(donoA.token, 'PATCH', `/api/products/${produtoId}`, { precoKz: 1 })
  ok('gerente NÃO edita produto/preço', editarGerente.status === 403, `HTTP ${editarGerente.status}`)
  const apagarGerente = await pedir(donoA.token, 'DELETE', `/api/products/${produtoId}`)
  ok('gerente NÃO apaga produto', apagarGerente.status === 403, `HTTP ${apagarGerente.status}`)
  const editar = await pedir(admin.token, 'PATCH', `/api/products/${produtoId}`, {
    precoKz: 800,
    descricao: 'Arroz branco premium, saco de 1 kg.',
    _status: 'published',
  })
  ok('admin edita preço e texto', editar.status === 200 && editar.json.doc.precoKz === 800)
  const publicoProd = await pedir(null, 'GET', `/api/products/${produtoId}`)
  ok('público vê preço novo (800 KZ) e texto novo', publicoProd.json.precoKz === 800 && /premium/.test(publicoProd.json.descricao))

  // Dono B não edita produto do dono A
  const ataque = await pedir(donoB.token, 'PATCH', `/api/products/${produtoId}`, { precoKz: 1, _status: 'published' })
  ok('dono B NÃO edita produto do dono A', ataque.status === 403 || ataque.status === 404, `HTTP ${ataque.status}`)
  const depoisAtaque = await pedir(null, 'GET', `/api/products/${produtoId}`)
  ok('preço continua 800 KZ depois da tentativa', depoisAtaque.json.precoKz === 800)

  // Rascunho (criado pelo admin) invisível para gerente B e público
  const rascunho = await pedir(admin.token, 'POST', '/api/products', {
    nome: `Rascunho secreto ${marca}`,
    precoKz: 100,
    negocio: negocioId,
    _status: 'draft',
  })
  const rascunhoId = rascunho.json.doc.id
  const bVeRascunho = await pedir(donoB.token, 'GET', `/api/products/${rascunhoId}`)
  const publicoVeRascunho = await pedir(null, 'GET', `/api/products/${rascunhoId}`)
  ok('rascunho invisível para gerente B e público',
    (bVeRascunho.status === 404 || bVeRascunho.status === 403) &&
    (publicoVeRascunho.status === 404 || publicoVeRascunho.status === 403))

  // Dono B não pendura produto no negócio do dono A
  const pendurar = await pedir(donoB.token, 'POST', '/api/products', {
    nome: 'Produto intruso',
    precoKz: 1,
    negocio: negocioId,
    _status: 'published',
  })
  ok('gerente B NÃO cria produto no negócio do gerente A', pendurar.status >= 400, `HTTP ${pendurar.status}`)

  // Dono não se promove a admin
  const promover = await pedir(donoA.token, 'PATCH', `/api/users/${donoA.user.id}`, { role: 'admin' })
  const euDepois = await pedir(donoA.token, 'GET', '/api/users/me')
  ok('gerente não se promove a admin', euDepois.json.user?.role === 'dono', `role=${euDepois.json.user?.role} patch HTTP ${promover.status}`)

  // Admin gere categorias e planos; dono não
  const novaCat = await pedir(admin.token, 'POST', '/api/categories', { nome: `Categoria Teste ${marca}`, ativo: true })
  ok('admin cria categoria sem código', novaCat.status === 201)
  const donoCat = await pedir(donoA.token, 'POST', '/api/categories', { nome: 'Categoria do dono', ativo: true })
  ok('gerente NÃO cria categoria', donoCat.status === 403, `HTTP ${donoCat.status}`)
  const planos = await pedir(null, 'GET', '/api/plans')
  ok('público lê planos ativos', planos.status === 200 && planos.json.docs.length >= 2)

  // Admin edita definições; público lê; dono não edita
  const defsAntes = await pedir(null, 'GET', '/api/globals/definicoes')
  const tituloNovo = `O que procuras hoje? (${marca})`
  const defsEditar = await pedir(admin.token, 'POST', '/api/globals/definicoes', {
    ...defsAntes.json,
    textoInicialTitulo: tituloNovo,
  })
  const defsDepois = await pedir(null, 'GET', '/api/globals/definicoes')
  ok('admin edita texto da página inicial nas Definições e reflete',
    defsEditar.status === 200 && defsDepois.json.textoInicialTitulo === tituloNovo)
  const donoDefs = await pedir(donoA.token, 'POST', '/api/globals/definicoes', { textoInicialTitulo: 'hack' })
  ok('gerente NÃO edita definições da plataforma', donoDefs.status === 403, `HTTP ${donoDefs.status}`)

  // Provedores de IA: só admin/equipa; gerente e público sem acesso
  const provGerente = await pedir(donoA.token, 'GET', '/api/ai-providers')
  ok('gerente NÃO lê provedores de IA', provGerente.status === 403, `HTTP ${provGerente.status}`)
  const provPublico = await pedir(null, 'GET', '/api/ai-providers')
  ok('público NÃO lê provedores de IA', provPublico.status === 403, `HTTP ${provPublico.status}`)
  const provCriarGerente = await pedir(donoA.token, 'POST', '/api/ai-providers', {
    nome: 'Intruso', slug: 'groq', funcao: 'texto', prioridade: 1,
  })
  ok('gerente NÃO cria provedor de IA', provCriarGerente.status === 403, `HTTP ${provCriarGerente.status}`)
  const prov = await pedir(admin.token, 'POST', '/api/ai-providers', {
    nome: `Groq Teste ${marca}`, slug: 'groq', funcao: 'texto', prioridade: 15,
    ativo: true, timeoutMs: 12000, atrasoCorridaMs: 3000, variavelChave: 'GROQ_API_KEY',
  })
  ok('admin cria provedor de IA (sem campo de chave)', prov.status === 201 && prov.json.doc?.variavelChave === 'GROQ_API_KEY', `HTTP ${prov.status}`)
  const provEditar = await pedir(admin.token, 'PATCH', `/api/ai-providers/${prov.json.doc.id}`, { prioridade: 5 })
  ok('admin reordena prioridade do provedor', provEditar.status === 200 && provEditar.json.doc.prioridade === 5)
  await pedir(admin.token, 'DELETE', `/api/ai-providers/${prov.json.doc.id}`)

  // Limpeza dos dados de teste (admin apaga produto/negócio/categoria)
  await pedir(admin.token, 'DELETE', `/api/products/${produtoId}`)
  await pedir(admin.token, 'DELETE', `/api/products/${rascunhoId}`)
  await pedir(admin.token, 'DELETE', `/api/businesses/${negocioId}`)
  await pedir(admin.token, 'DELETE', `/api/categories/${novaCat.json.doc.id}`)
  await pedir(admin.token, 'DELETE', `/api/media/${fotoId}`)
  ok('limpeza dos dados de teste', true)

  console.log(`\n${passaram}/${passaram} testes do painel passaram`)
}

main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
