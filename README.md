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
| Schema Prisma (16 tabelas) | Concluído |
| Migration inicial | Concluído |
| Dados de referência (37 linhas) | Concluído |
| Importação das 1.478 cartas | Concluído |
| Endpoints REST de cartas | Concluído |
| Boosters (um produto por set) | Concluído |
| Deck Builder, comunidade, auth | Não iniciado |

O formato de resposta está definido e documentado em
[`api-mock/cards.response.json`](api-mock/cards.response.json) — 100 cartas reais
no formato que a API devolve.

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
| `npm test` | Correr a suite de testes |

### O que o seed carrega

Apenas as tabelas de referência, com os valores observados em `mock/*.json`:

| Tabela | Linhas | Valores |
|---|---|---|
| `card_type` | 5 | creature, attack, mugic, battlegear, location |
| `rarity` | 6 | Common, Uncommon, Rare, Super Rare, Ultra Rare, Promo |
| `tribe` | 6 | OverWorld, UnderWorld, Mipedian, Danian, M'arrillian, Generic |
| `element` | 4 | Fire, Air, Earth, Water |
| `card_set` | 16 | DOP, AU, MI, TOTT, FUN, ROTO, ZOTH, SS, PE1, PROMO, PROTO, LR, OP1, FAS, BR, DATA |

O seed não toca em `card` nem em `print` — as cartas são carregadas por
`npm run db:import`. O seed é idempotente: correr duas vezes não duplica
linhas nem dá erro.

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
- Deck Builder, coleção pessoal, comunidade, autenticação.

---

## Licença

Projeto educacional e comunitário. Direitos de imagem e marcas relacionadas com
Chaotic pertencem aos respetivos detentores.