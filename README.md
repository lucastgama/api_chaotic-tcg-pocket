# Chaotic TCG Pocket API

Backend REST da plataforma Chaotic TCG Pocket. Serve o catálogo de cartas do jogo
de cartas **Chaotic** para o frontend web e para a aplicação mobile.

---

## O que é esta aplicação

O Chaotic TCG Pocket é um ecossistema inspirado no *Pokémon TCG Pocket*: uma
enciclopédia de cartas, construtor de baralhos, simulador de boosters e uma
comunidade de jogadores. Esse ecossistema vive em três repositórios:

```
ChaoticTCGPocket/
├── backend/chaotic-tcg-pocket-api/   <- esta aplicação
├── frontend/                          dashboard web (Next.js)
└── app/chaotic-tcg-pocket/            aplicação mobile (React Native)
```

**Esta aplicação é o backend.** É ela que detém a fonte de verdade do catálogo de
cartas, que hoje vive em 1.478 ficheiros JSON dentro de `mock/`. O frontend e a
aplicação mobile consomem essa dados através desta API; nenhum deles tem acesso
direto ao ficheiro.

### Onde a aplicação está hoje

A base de dados está modelada e migrada, as 1.478 cartas estão importadas e a
API de consulta está a funcionar.

| Componente | Estado |
|---|---|
| Schema Prisma (23 tabelas) | Concluído |
| Migration inicial | Concluído |
| Dados de referência (37 linhas) | Concluído |
| Importação das 1.478 cartas | Concluído |
| Endpoints REST de cartas | Concluído |
| Boosters (um produto por set) | Concluído |
| Autenticação e perfil | Concluído |
| Deck Builder (baralhos, composição, avaliações) | Concluído |
| Comunidade (listagem e detalhe) | Concluído |

O formato de resposta está definido e documentado em
[`api-mock/cards.response.json`](api-mock/cards.response.json) — 100 cartas reais
no formato que a API devolve. As fixtures são geradas da API a correr com
`npm run api:mock`, e não escritas à mão.

---

## Stack

| Camada | Tecnologia |
|---|---|
| Framework | NestJS 11 (Node.js 24, TypeScript) |
| Base de dados | PostgreSQL |
| ORM | Prisma 7 |
| Testes | Jest |

---

## Como executar

```bash
npm install
npm run start:dev
```

Para a parte da base de dados, ver a secção seguinte. É necessária uma base de
dados PostgreSQL a correr para os comandos `db:*`.

---

## Base de dados

O modelo está em [`prisma/schema.prisma`](prisma/schema.prisma) e a migration
inicial em [`prisma/migrations/`](prisma/migrations/).

> Nota Prisma 7: a connection string é configurada em
> [`prisma.config.ts`](prisma.config.ts), não em `schema.prisma`.

### Configuração

```bash
# 1. Criar a base de dados, depois copiar o template de env e apontar para a tua
cp .env.example .env

# 2. Instalar dependências
npm install

# 3. Gerar o Prisma Client em src/generated/prisma
npm run db:generate

# 4. Aplicar as migrations (seguro numa base nova, só cria tabelas)
npm run db:migrate

# 5. Carregar os dados de referência
npm run db:seed
```

### Comandos

| Comando | Função |
|---|---|
| `npm run db:generate` | Regenerar o Prisma Client a partir do schema |
| `npm run db:migrate` | Aplicar migrations pendentes (`migrate deploy`) |
| `npm run db:migrate:dev` | Criar e aplicar uma nova migration a partir de alterações ao schema |
| `npm run db:seed` | Popular as tabelas de referência |
| `npm run db:import` | Importar as cartas de `mock/` (idempotente) |
| `npm run db:studio` | Abrir o Prisma Studio |
| `npm run db:reset` | Apagar, re-migrar e re-seed (destrutivo) |
| `npm run api:mock` | Regenerar as fixtures de `api-mock/` a partir da API a correr |
| `npm test` | Correr a suite de testes |

`npm run api:mock` precisa da API a correr (`npm run start:prod`). O script
assina dois utilizadores de fixture, limpa os baralhos do primeiro, monta um
baralho com composição e publica-o, e escreve as respostas em `api-mock/`. As
fixtures são tiradas da API, não escritas à mão, para que o frontend e a
aplicação mobile contratem com a forma que a API devolve mesmo.

### O que o seed carrega

Apenas as tabelas de referência, com os valores observados em `mock/*.json`:

| Tabela | Linhas | Valores |
|---|---|---|
| `card_type` | 5 | creature, attack, mugic, battlegear, location |
| `rarity` | 6 | Common, Uncommon, Rare, Super Rare, Ultra Rare, Promo |
| `tribe` | 6 | OverWorld, UnderWorld, Mipedian, Danian, M'arrillian, Generic |
| `element` | 4 | Fire, Air, Earth, Water |
| `card_set` | 16 | DOP, AU, MI, TOTT, FUN, ROTO, ZOTH, SS, PE1, PROMO, PROTO, LR, OP1, FAS, BR, DATA |
| `deck_format` | 3 | six-vs-six, three-vs-three, one-vs-one |
| `deck_format_rule` | 3 | Os limites de cada formato |
| `deck_format_card_type` | 12 | Os tipos de carta que cada formato permite |

O seed não toca em `card` nem em `print` — as cartas são carregadas por
`npm run db:import`. O seed é idempotente: correr duas vezes não duplica
linhas nem dá erro.

Os formatos e os seus limites são **dados**, não código: corrigir um limite é
uma alteração ao seed e um novo `db:seed`, não uma migration nem um
deployment.

Estes valores ficam deliberadamente ausentes em vez de serem inventados:

- Uma linha de raridade para o valor vazio que 80 registos têm.
- Uma linha de tribo para o marcador `?` que 1 registo tem.
- O conteúdo dos boosters: não existe qualquer fonte de dados.
- `card_set.releaseDate`: não existe um único campo de data em toda a fonte.

### Forma do modelo

```
CardType ──┐                    Card ──1──n── Print ──n── CardSet
Tribe ─────┼──> Card             Card ──1──1── CreatureProfile  ──> Tribe
Rarity ────┤      │              Card ──1──1── AttackProfile
Element ───┘      │              Card ──1──1── MugicProfile     ──> Tribe
                   │              Card ──1──1── BattlegearProfile
                   │              Card ──1──1── LocationProfile
                   ├──n── CardElement ──> Element
                   ├──n── CardEnergy  ──> Element
                   └──n── BoosterCard  ──> Booster
```

### Decisões de modelagem

**Card e Print são coisas diferentes.** Os 1.478 registos de `mock/` correspondem a
1.372 desenhos distintos: 106 cartas foram reimpressas em sets diferentes. A
identidade conceptual da carta vive em `card`; tudo o que varia por edição (set,
número de colecionador, raridade, imagem) vive em `print`.

Isto não é só normalização. Raridade é propriedade da edição, não do desenho:
`Ash Torrent` é Uncommon tanto em DOP como em MI, mas outras cartas mudam de
raridade entre sets. Guardar a raridade em `card` obrigaria a escolher uma das
duas e perder a outra.

`Fighters' Fanfare` justifica o modelo por si só: tem texto de regras
*diferente* em SS e em PE1. As duas versões são editions distintas.

**Tribo é referenciada duas vezes, nunca em `card`.** Só criaturas (587 de 588) e
Mugic (199 de 199) têm tribo. Ataques, battlegear e locations não têm esse campo.
Uma coluna única em `card` ficaria nula em 691 dos 1.478 registos, por isso são
duas referências: `creature_profile.tribe_id` e `mugic_profile.tribe_id`.

**Atributos por tipo em tabelas 1:1.** Os cinco tipos de carta quase não partilham
campos, por isso cada um tem a sua tabela de perfil. Uma tabela `card` com vinte
colunas nulas seria pior para ler e para indexar.

**Custo de energia é uma relação.** As colunas de origem `fire`, `air`, `earth` e
`water` não são dano: são custo elemental. `Ash Torrent` com `fire:5` e
`earth:5` custa 5 Ember + 5 Diamond, e é a mesma notação usada pelo campo
`notes` das cartas de Mugic. Estão em `card_energy` como uma entrada por
elemento, e não como quatro colunas, para que criaturas possam ter custo no
futuro sem alterar o schema. Sem custo não é o mesmo que custo zero.

**Vocabulários são tabelas, nunca enums.** Tribos, raridades, elementos, sets e
tipos são linhas em tabelas com `slug` único. Acrescentar uma tribo nova não pode
exigir uma migration.

**`print.source_key` existe porque o Postgres trata `NULL` como distinto.** A
constraint `@@unique([cardId, setId, collectorNumber])` não protege os 77 registos
da fonte que não têm set nem número de colecionador: em Postgres, `NULL != NULL`,
por isso a constraint admite linhas ilimitadas e um `upsert` chaveado nela nunca
encontraria o registo existente — criando uma edição duplicada em cada execução.
O `source_key` é determinístico e sempre não-nulo:

```
slug(normalizedName) + "|" + cardTypeSlug + "|" + (setCode) + "|" + (collectorNumber)
```

As partes ausentes colapsam para string vazia em vez de `NULL`, o que torna a
chave total. A idempotência da importação assenta numa constraint a sério, e não
numa comparação NULL-aware feita em código.

**Booster existe mas fica vazio.** Não há um único ficheiro de booster, pack ou
lista de cartas por set em `mock/`. As tabelas existem porque-as foi pedido, mas
nada as preenche, e a relação de reimpressão entre sets nunca deve ser lida como
conteúdo de pack.

---

## Importação

```bash
npm run db:import
```

Lê os cinco ficheiros de `mock/` e escreve em `card` e `print`. É idempotente:
correr outra vez não duplica nada, apenas atualiza o que já existe.

```
processed        1478
cards            1372
prints           1478
cards created    0
cards updated    1372
prints created   0
prints updated   1478
skipped          0
errored          0
no image URL     42
sets registered  0
```

Os 1.478 registos de origem correspondem a 1.372 cartas: 106 são reimpressões
do mesmo desenho, em sets diferentes. Cada registo de origem dá exactamente uma
edição.

O relatório distingue o que é uma anomalia do que é um valor opcional em
branco. Um campo opcional por preencher não é um defeito — só é contabilizado
como anomalia o que é um valor real que não corresponde a nenhuma referência
registada.

O relatório inclui ainda o que a fonte não permite saber:

- **35 valores de placeholder** — `exclusive` com o literal `"undefined"`.
- **1 referência não registada** — o valor `"?"` no campo `tribe` de um Mugic.
  Fica `NULL`; não é registada uma tribo nova para acomodar um marcador.
- **5 desenhos com texto de regras divergente** entre edições, reportados com
  o nome e os sets em causa. A carta guarda um texto; a divergência é
  assinalada, não apagada.
- **77 registos sem set nem número de colecionador**, e **42 sem URL de
  imagem** utilizável.

Campos da fonte que não são importados, porque não têm lugar no modelo:
`tags` (ligações para outras cartas), `loki` (índice de linha), `meta`
(objeto idêntico nas 1.478 linhas), `shownotes` (5 de 199 preenchidos) e `alt2`.

Cada ficheiro é importado numa transacção própria, para que um ficheiro
malformado não deixe uma importação a meio.

---

## API

Dois endpoints de leitura. Ambos servem cartas, não edições: uma carta
reimpressa em vários sets é devolvida **uma vez**, com todas as suas edições
dentro.

### `GET /cards`

Lista paginada de cartas.

| Parâmetro | Tipo | Default | Notas |
|---|---|---|---|
| `page` | inteiro >= 1 | `1` | Página atual |
| `pageSize` | inteiro entre 1 e 100 | `20` | Máximo 100 |
| `name` | texto | — | Correspondência parcial, sem distinguir maiúsculas |
| `type` | slug | — | `creature`, `attack`, `mugic`, `battlegear`, `location` |
| `rarity` | slug | — | `common`, `uncommon`, `rare`, `super-rare`, `ultra-rare`, `promo` |
| `set` | código | — | `DOP`, `PE1`, `SS`, ... (o código do set, não o booster) |
| `tribe` | slug | — | `overworld`, `underworld`, `mipedian`, `danian`, `marrillian`, `generic` |

Resposta:

```json
{
  "data": [ { "id": "...", "name": "...", "...": "..." } ],
  "meta": { "page": 1, "pageSize": 20, "total": 1372, "totalPages": 69 }
}
```

`meta.total` conta **cartas**, não edições.

Um valor de vocabulário desconhecido (`type=naoexiste`) é rejeitado com `400` e
uma mensagem que diz qual o parâmetro. Um filtro que não encontra nada é um
`200` com `data: []` — não um erro.

### `GET /cards/:id`

Devolve uma carta com todas as suas edições, cada uma com o seu set, raridade e
imagens. Um `:id` desconhecido devolve `404`.

### Notas sobre os filtros

`rarity` e `set` pertencem à **edição**, não à carta. Filtrar por qualquer um
deles é uma verificação de existência sobre `print`, e por isso uma carta com
edições em vários sets aparece uma só vez.

Os dois filtros combinam-se sobre a **mesma** edição: `?set=PE1&rarity=super-rare`
devolve as cartas com uma edição Super Rare **dentro** de PE1, e não a união das
duas condições.

Cartas com raridade `NULL` (80 registos) ou sem set (77 registos) ficam de fora
quando se filtra por `rarity` ou por `set` — não têm valor para comparar. Não
são um erro: são registos incompletos na fonte, e a importação reporta-os.

`tribe` procura em dois sítios, porque a tribo nunca está na carta: no perfil de
criatura e no perfil de Mugic.

### Imagens

Por agora as imagens são só URLs (todas em `i.imgur.com`). A migração para S3 é
uma mudança à parte; as colunas `*_asset_id` e `*_url` de `print` já guardam as
duas formas.

---

## Boosters

Um booster é o **produto de um set**. A fonte não tem dados de booster, pack ou
produto: os 46 campos do ficheiro de origem só têm `set` como informação de
empacotamento. Por isso o catálogo regista um booster por set, e o conteúdo de
um booster é resolvido por JOIN quando um pedido chega.

```
GET /boosters
  data: [{ id, code, name, set: { code, name }, cardCount }]
  meta: { page, pageSize, total, totalPages }

GET /boosters/:id
  { id, code, name, set: { code, name }, cardCount, cards: [ <formato de carta> ] }
```

A listagem traz o booster e quantas cartas tem, não as cartas: o set com mais
cartas tem 246, por isso listar todos os boosters com o conteúdo seria levar o
catálogo inteiro numa resposta.

| Parâmetro | Endpoint | Tipo | Default | Notas |
|---|---|---|---|---|
| `page` | ambos | inteiro >= 1 | `1` | Página atual |
| `pageSize` | ambos | inteiro entre 1 e 100 | `20` | Máximo 100 |
| `query` | listagem | texto | — | Fragmento do **código** ou do nome, sem distinguir maiúsculas |
| `set` | listagem | código | — | Só o booster desse set |
| `set` | detalhe | código | — | Só as cartas do booster que **também** existem nesse set |
| `name` | detalhe | texto | — | Filtra as cartas do booster |
| `type` | detalhe | slug | — | `creature`, `attack`, `mugic`, `battlegear`, `location` |
| `tribe` | detalhe | slug | — | `overworld`, `underworld`, `mipedian`, `danian`, `marrillian`, `generic` |
| `rarity` | detalhe | slug | — | A raridade **da edição dentro deste booster** |

As cartas de um booster são apresentadas exactamente como as de `GET /cards` —
mesmos atributos, mesmos valores de referência, mesma imagem — com uma
diferença deliberada: só é listada a edição **dentro desse booster**. As
edições da mesma carta noutros sets não são conteúdo do produto.

Essa regra não tem excepção: mesmo com `?set=` a apontar para outro set, cada
carta devolvida carrega a edição **do booster**, e a edição do outro set
serve apenas para escolher quais cartas ficam. Uma carta nunca aparece sem
edição.

`cardCount` é sempre o total do booster. Se um filtro reduzir as cartas, o
total continua a ser o do booster e a lista devolvida é a parte que passou o
filtro.

### O que um booster não afirma

- **Quantidades e probabilidades de sorteio.** Nenhuma fonte as dá, e a tabela
  que as suportaria está vazia. A API não as menciona.
- **Uma composição armazenada.** `booster_card` fica vazia: o conteúdo é
  resolvido por JOIN, não escrito. Isto mantém o requisito da spec
  `card-catalog` — *"Booster composition is never inferred"* — satisfeito, e
  nunca lê a relação de reimpressão entre sets como conteúdo de pack.
- **77 cartas.** As 1.478 prints têm 1.401 com set; as outras 77 não têm set
  nem número de colecionador, e por isso não pertencem a nenhum booster. Nada
  as inventou um produto: continuam acessíveis por `GET /cards`.

O nome de exibição de um booster é o seu código, porque a fonte não tem nomes
legíveis de set (`card_set.name` também é nulo, pelo mesmo motivo). Quando os
nomes chegarem, não é preciso mudar nada.

---

## Autenticação e perfil

A API tem duas metades: o catálogo, que qualquera lê, e as contas, que pertencem
a uma pessoa. Tudo o que é de uma pessoa — o seu perfil, os seus baralhos — exige
uma **credencial**, e a credencial vem do ecrã de entrada da aplicação.

A credencial é um JWT assinado (HS256), sem estado. Carrega o identificador do
utilizador como `sub` e o nome de utilizador, e expira. Não há logout nem
revogação: a credencial vive até expirar.

### Configuração

O segredo de assinatura é obrigatório. A aplicação **não arranca sem ele** — um
segredo por omissão permitiria a qualquer pessoa que lesse o código forjar uma
credencial para qualquer utilizador.

```bash
# .env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/chaotic_tcg_pocket?schema=public"
JWT_SECRET="uma-chave-longa-e-aleatoria"
JWT_EXPIRES_IN="30d"
```

| Variável | Default | Notas |
|---|---|---|
| `JWT_SECRET` | — | Obrigatória. Sem ela a aplicação não arranca |
| `JWT_EXPIRES_IN` | `30d` | Número de segundos, ou `30d`, `12h`, `30m`, `60s` |
| `AUTH_THROTTLE_LIMIT` | `20` | Tentativas de autenticação por janela e por origem |
| `AUTH_THROTTLE_TTL` | `60000` | Duração da janela, em milissegundos |

### `POST /auth/register`

Cria uma conta e devolve já uma credencial.

| Campo | Tipo | Regras |
|---|---|---|
| `username` | texto | Obrigatório, entre 3 e 64 caracteres |
| `email` | texto | Obrigatório, tem de parecer um endereço |
| `password` | texto | Obrigatório, pelo menos 8 caracteres |

```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"ana","email":"ana@example.com","password":"umaSenhaLonga"}'
```

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "tokenType": "Bearer",
  "expiresIn": 2592000,
  "user": {
    "id": "67ae2f4d-6bc8-48bf-92e4-f870ceba27ec",
    "username": "ana",
    "email": "ana@example.com",
    "deckCount": 0,
    "createdAt": "2026-10-24T16:57:06.500Z"
  }
}
```

O nome de utilizador e o endereço são **únicos**, e a unicidade é decidia sobre a
forma normalizada: `Ana` e `ana` são o mesmo nome, e o segundo registo é
rejeitado. A password é guardada apenas como hash (bcrypt, custo 12) e nem a
resposta nem a linha da base de dados a revelam.

### `POST /auth/login`

```bash
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ana@example.com","password":"umaSenhaLonga"}'
```

Devolve o mesmo formato do registo. Uma password errada e um endereço que
ninguém tem são recusados com o **mesmo** erro (`401`, "The email or the
password is wrong"), para a resposta não revelar se o endereço existe.

### Limite de tentativas

As rotas de registo e de login são limitadas em conjunto: um orçamento de 20
tentativas por minuto e por endereço de origem, contadas nas duas rotas. Não se
pode conseguir mais tentativas a dividir o esforço entre elas. Ao ultrapassar o
limite a resposta é `429`, e nenhuma credencial é emitida — tanto com as
credenciais certas como com as erradas.

### Credencial nas pedidos

As rotas que exigem uma pessoa levam a credencial num cabeçalho:

```
Authorization: Bearer <accessToken>
```

Sem credencial, ou com uma credencial que a aplicação não emitiu, expirada ou
 adulterada, a resposta é `401` e nenhum dado protegido é devolvido.

### `GET /users/me`

O perfil de quem chama. Não leva `:id`: o perfil é o de quem traz a credencial,
e não há forma de pedir o de outra pessoa.

```json
{
  "id": "67ae2f4d-6bc8-48bf-92e4-f870ceba27ec",
  "username": "ana",
  "email": "ana@example.com",
  "deckCount": 0,
  "createdAt": "2026-10-24T16:57:06.500Z"
}
```

### `PATCH /users/me`

Muda os campos do perfil. Só `username` e `email`; um campo `password` é
**ignorado** e a password guardada não muda.

```bash
curl -X PATCH http://localhost:3000/users/me \
  -H "Authorization: Bearer <accessToken>" \
  -H "Content-Type: application/json" \
  -d '{"username":"ana2"}'
```

Um nome ou um endereço que outra pessoa já tenha é recusado com `400` e o perfil
fica como estava.

### `GET /users/me/decks`

Os baralhos de quem chama, privados incluídos — esta é a lista do dono. Nunca
devolve um baralho de outra pessoa.

```json
{ "data": [ { "id": "...", "name": "...", "...": "..." } ] }
```

---

## Baralhos

Um baralho pertence a uma pessoa, tem um formato e uma visibilidade, e tem uma
composição: as cartas que leva, com a quantidade de cópias de cada uma.

Cada pessoa pode ter **até cinco baralhos**. O limite é contado na própria
linha do utilizador, dentro da mesma transacção que cria o baralho, por isso
dois pedidos ao mesmo tempo não deixam a pessoa com seis.

```
POST   /decks
GET    /decks/:id
PATCH  /decks/:id
DELETE /decks/:id
PUT    /decks/:id/cards
```

### `POST /decks`

| Campo | Tipo | Regras |
|---|---|---|
| `name` | texto | Obrigatório, até 120 caracteres |
| `description` | texto | Opcional, até 5.000 caracteres |
| `format` | slug | Obrigatório: `six-vs-six`, `three-vs-three`, `one-vs-one` |
| `visibility` | `private` \| `public` | Opcional, `private` por omissão |

O dono vem da credencial. Um `ownerId` no corpo é **ignorado** — não é lido.

```bash
curl -X POST http://localhost:3000/decks \
  -H "Authorization: Bearer <accessToken>" \
  -H "Content-Type: application/json" \
  -d '{"name":"Meu baralho","format":"six-vs-six","visibility":"private"}'
```

```json
{
  "id": "220be421-503a-4f33-8c55-7ad4d530940e",
  "name": "Meu baralho",
  "description": null,
  "format": { "slug": "six-vs-six", "name": "6v6" },
  "visibility": "private",
  "owner": { "id": "...", "username": "ana" },
  "cardCount": 0,
  "rating": { "average": null, "count": 0 },
  "createdAt": "2026-10-24T17:12:19.789Z",
  "updatedAt": "2026-10-24T17:12:19.789Z",
  "cards": []
}
```

Um formato desconhecido, uma visibilidade desconhecida ou um nome em falta são
recusados com `400`, e a mensagem diz qual o campo.

### `GET /decks/:id`

O dono lê o seu baralho, privado ou público. Qualquer outra pessoa só o lê se
for público.

Um baralho privado pedido por outra pessoa é recusado com **`404`**, e não com
`403`: um `403` confirmaria que o baralho existe, que é exactamente a
informação que a visibilidade existe para esconder. O mesmo vale para um `id`
que não corresponde a nada.

### `PATCH /decks/:id`

Muda `name`, `description`, `format` e `visibility`. Só o dono pode mudar um
baralho:

- outro utilizador a mudar um baralho **público** recebe `403` — a existência
  do baralho já é pública;
- outro utilizador a mudar um baralho **privado** recebe `404`, pelo mesmo
  motivo acima.

Mudar o formato é verificado contra as regras do formato para onde se muda. Se a
composição as viola, o pedido é recusado com `400` e o baralho **mantém o
formato anterior**.

### `DELETE /decks/:id`

Apaga o baralho, a composição e as avaliações. O contador do dono desce na
mesma transacção, para que possa voltar a criar baralhos. O catálogo de cartas
não é tocado.

### `PUT /decks/:id/cards`

Substitui a composição inteira.

```json
{
  "cards": [
    { "cardId": "00651b23-f67d-418e-96ac-abf2727617d8", "quantity": 2, "position": 0 },
    { "cardId": "0275480b-de40-44e2-804c-91897096c2d2", "quantity": 1, "position": 1 }
  ]
}
```

| Campo | Tipo | Regras |
|---|---|---|
| `cards` | array | Opcional; `[]` esvazia o baralho |
| `cards[].cardId` | uuid | Obrigatório — o **desenho** da carta, não a edição |
| `cards[].quantity` | inteiro >= 1 | Obrigatório — as cópias que o baralho leva |
| `cards[].position` | inteiro >= 0 | Opcional — a ordem; por omissão, a ordem de chegada |

A composição é **validada por inteiro antes de ser escrita**. Se for recusada,
o baralho fica exactamente como estava — nenhuma parte da composição nova é
guardada. Duas entradas para a mesma carta são recusadas: as cópias de uma carta
vivem na `quantity` de uma só entrada.

As cartas de um baralho são apresentadas exactamente como as de `GET /cards`:
mesmos atributos, mesmos valores de referência, mesma imagem.

---

## As regras de um formato

Os limites de cada formato são **dados**, não código. Vêm da tabela
`deck_format_rule` e são escritos pelo seed, por isso corrigir um limite é uma
alteração ao seed e um `npm run db:seed` — nem código, nem migration, nem
deployment.

| Limite | six-vs-six | three-vs-three | one-vs-one |
|---|---|---|---|
| Criaturas | 6 | 3 | 1 |
| Battlegear | 6 | 3 | 1 |
| Ataques | 20 | 20 | 20 |
| Pontos de construção | 20 | 20 | 20 |
| Cópias de uma carta | 2 | 2 | 2 |
| Locations | 10 | 10 | 10 |
| Tipos permitidos | creature, attack, battlegear, mugic, location | idem | idem |

Os valores foram confirmados contra as regras oficiais do jogo: um baralho tem
uma criatura, um battlegear e um Mugic por criatura, exactamente vinte ataques
cujo total de pontos de construção não passa de vinte, exactamente dez locations
e no máximo duas cartas com o mesmo nome.

A **allowance de Mugic** não está na tabela: é derivada das criaturas do próprio
baralho. Cada criatura traz `mugicCounters`, e a allowance é a soma desses
contadores de todas as cópias de criatura do baralho. Uma criatura sem
contadores não dá allowance nenhuma.

Um **battlegear leal** — aquele que tem uma tribo leal — só pode estar num
baralho que tenha uma criatura dessa tribo. A comparação é feita pela tribo: a
tribo `generic` é uma tribo como outra qualquer e não substitui nenhuma.

### O que a composição recusa

- uma carta que o catálogo não tem;
- duas entradas para a mesma carta;
- uma carta de um tipo que o formato não permite;
- mais criaturas, mais battlegear, mais ataques ou mais locations do que o
  formato permite;
- mais cópias de uma carta do que o formato permite;
- um total de pontos de construção acima do limite;
- mais Mugic do que as criaturas do baralho permitem;
- um battlegear leal sem uma criatura da sua tribo.

Todas as contagens são sobre **cópias**: duas cópias de uma criatura são duas
criaturas, e duas cópias de um ataque gastam os pontos de construção dele duas
vezes.

Um ataque sem pontos de construção na fonte conta como zero. É a escolha
permissiva: dez dos 286 ataques do catálogo não têm pontos na fonte, e recusá-los
tornaria dez cartas reais inutilizáveis.

### Uma nota sobre o Mugic

As regras oficiais dão ao baralho um Mugic por criatura. Esta API usa o
contador de Mugic da criatura, que é o campo que o jogo usa para quanto Mugic
uma criatura aguenta em campo. As duas leituras não são iguais: os contadores
são a mais apertada das duas, e não são sempre um por criatura. A regra
implementada é a dos contadores.

---

## Avaliações

Uma avaliação é a nota que uma pessoa dá ao baralho de outra. Há **uma
avaliação por pessoa e por baralho**: dar uma segunda muda a primeira, não
acrescenta outra.

```
PUT    /decks/:id/ratings
GET    /decks/:id/ratings
DELETE /decks/:id/ratings
```

A média, a contagem e a distribuição são **derivadas das avaliações** a cada
leitura. Nenhum número é guardado no baralho, por isso não pode haver uma
média que discorde das avaliações que a produziram.

### `PUT /decks/:id/ratings`

```bash
curl -X PUT http://localhost:3000/decks/<id>/ratings \
  -H "Authorization: Bearer <accessToken>" \
  -H "Content-Type: application/json" \
  -d '{"score":4}'
```

| Campo | Tipo | Regras |
|---|---|---|
| `score` | inteiro entre 1 e 5 | Obrigatório |

Quem avalia o próprio baralho é recusado com `403`. Quem tenta avaliar o
baralho privado de outra pessoa é recusado com `404` — o baralho não é visível,
e o `404` não confirma que ele existe. Sem credencial, a resposta é `401`.

### `GET /decks/:id/ratings`

Esta rota é aberta a qualquer pessoa: a média, a contagem e a distribuição não são
sobre uma pessoa em particular.

```json
{
  "deckId": "0c87f6bc-d9e4-4a00-b4b8-7a053dc0cb73",
  "average": 4,
  "count": 2,
  "distribution": { "3": 1, "5": 1 },
  "myRating": 5
}
```

A distribuição traz só as notas que existem: um baralho sem avaliações tem uma
distribuição vazia, e a média é `null` com a contagem a `0`. A `myRating` é a
nota de quem chama, e é `null` quando não há credencial ou quando quem chama
ainda não avaliou.

### `DELETE /decks/:id/ratings`

Retira a avaliação de quem chama. A avaliação de outra pessoa não é encontrada
e continua lá.

---

## A comunidade

A comunidade é o que os jogadores partilham: os baralhos que foram tornados
públicos. Estas rotas são abertas a qualquer pessoa — um baralho que foi tornado público é
público.

```
GET /community/decks
GET /community/decks/:id
```

### `GET /community/decks`

A listagem dos baralhos públicos. Cada entrada traz o **resumo** do baralho e
nunca a composição: um baralho leva algumas dezenas de cartas e a listagem é
uma página de muitos baralhos.

| Parâmetro | Tipo | Default | Notas |
|---|---|---|---|
| `page` | inteiro >= 1 | `1` | Página atual |
| `pageSize` | inteiro entre 1 e 100 | `20` | Máximo 100 |
| `query` | texto | — | Fragmento do **nome** do baralho, sem distinguir maiúsculas |
| `format` | slug | — | `six-vs-six`, `three-vs-three`, `one-vs-one` |
| `orderBy` | `created` \| `rating` \| `ratings` | `created` | Ver abaixo |

```json
{
  "data": [
    {
      "id": "419b98e0-1f0e-450d-b1c3-5e82150687e3",
      "name": "Publico",
      "description": null,
      "format": { "slug": "six-vs-six", "name": "6v6" },
      "visibility": "public",
      "owner": { "id": "...", "username": "ana" },
      "cardCount": 12,
      "rating": { "average": 4, "count": 3 },
      "createdAt": "2026-10-24T17:38:20.182Z",
      "updatedAt": "2026-10-24T17:38:20.182Z"
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "total": 7, "totalPages": 1 }
}
```

As três ordenações:

| `orderBy` | Ordem |
|---|---|
| `created` | Do mais recente para o mais antigo |
| `rating` | Da média mais alta para a mais baixa; os baralhos sem avaliação ficam no fim |
| `ratings` | Do mais avaliado para o menos avaliado |

Um formato que o sistema não conhece é recusado com `400` — a listagem não
volta resultados sem filtro em silêncio. O mesmo vale para uma `orderBy` que
não seja uma das três.

Um baralho privado **nunca** aparece na listagem, seja qual for a busca ou o
filtro.

### `GET /community/decks/:id`

Um baralho público com a composição e o nome do dono. Um baralho privado é
recusado com `404`, o mesmo que um baralho que não existe.

---

## Dados de origem

A pasta [`mock/`](mock/) contém os dados brutos do jogo, extraídos de outra
fonte. Não é código e nunca deve ser alterado — é a fonte de verdade da
importação.

```
mock/chaotic_creatures.json     588 cartas
mock/chaotic_attacks.json       323 cartas
mock/chaotic_mugic.json         199 cartas
mock/chaotic_battlegear.json    189 cartas
mock/chaotic_locations.json     179 cartas
```

Todos os valores são strings, vários estão por preencher e alguns são lixo de
scraping (`loki` é um índice de linha, `meta` é um objeto idêntico nas 1.478
linhas, `tags` são ligações para outras cartas). A etapa de importação tem de
lidar com isso e reportar o que não consegue processar, em vez de descartar
registos em silêncio.

A pasta [`api-mock/`](api-mock/) é diferente: contém o formato de resposta da
API, para o frontend poder desenvolver antes dos endpoints existirem.

---

## Planeado

- Explorador de boosters (precisa de uma fonte de dados que ainda não existe).
- Migração das imagens de `i.imgur.com` para S3.
- Coleção pessoal (baralhos guardados além do limite de cinco).
- As restrições de carta que as regras oficiais também impõem e que o
  construtor ainda não aplica: uma carta **Unique** só pode aparecer uma vez
  (o limite geral é duas), só pode haver uma carta **Legendary** em todo o
  baralho, e uma criatura **Loyal** só pode estar num baralho com uma criatura
  da sua tribo — a última espelha a regra que já vale para o Battlegear. Os
  dados já estão na base (`card.isUnique`, `creature_profile.isLegendary`,
  `creature_profile.isLoyal`), por isso cada uma delas é uma pequena adição ao
  validador.

---

## Licença

Projeto educacional e comunitário. Direitos de imagem e marcas relacionadas com
Chaotic pertencem aos respetivos detentores.