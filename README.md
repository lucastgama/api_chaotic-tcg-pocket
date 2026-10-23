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

A base de dados está modelada e migrada. A API ainda não existe.

| Componente | Estado |
|---|---|
| Schema Prisma (16 tabelas) | Concluído |
| Migration inicial | Concluído |
| Dados de referência (37 linhas) | Concluído |
| Importação das 1.478 cartas | Não iniciado |
| Endpoints REST de cartas | Não iniciado |
| Deck Builder, comunidade, auth | Não iniciado |

Enquanto a API não existir, o formato de resposta está definido e documentado em
[`api-mock/cards.response.json`](api-mock/cards.response.json) — 100 cartas reais
no formato que a API devolve. O frontend pode desenvolver contra esse ficheiro.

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
| `npm run db:studio` | Abrir o Prisma Studio |
| `npm run db:reset` | Apagar, re-migrar e re-seed (destrutivo) |

### O que o seed carrega

Apenas as tabelas de referência, com os valores observados em `mock/*.json`:

| Tabela | Linhas | Valores |
|---|---|---|
| `card_type` | 5 | creature, attack, mugic, battlegear, location |
| `rarity` | 6 | Common, Uncommon, Rare, Super Rare, Ultra Rare, Promo |
| `tribe` | 6 | OverWorld, UnderWorld, Mipedian, Danian, M'arrillian, Generic |
| `element` | 4 | Fire, Air, Earth, Water |
| `card_set` | 16 | DOP, AU, MI, TOTT, FUN, ROTO, ZOTH, SS, PE1, PROMO, PROTO, LR, OP1, FAS, BR, DATA |

`card` e `print` ficam vazias. Carregar as cartas é trabalho de uma etapa
seguinte. O seed é idempotente: correr duas vezes não duplica linhas nem dá erro.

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

**Booster existe mas fica vazio.** Não há um único ficheiro de booster, pack ou
lista de cartas por set em `mock/`. As tabelas existem porque-as foi pedido, mas
nada as preenche, e a relação de reimpressão entre sets nunca deve ser lida como
conteúdo de pack.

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

- Importação das cartas de `mock/` para `card` e `print`, com relatório de
  qualidade de dados.
- `GET /cards` com paginação e filtros, e `GET /cards/:id`.
- Explorador de boosters (precisa de uma fonte de dados que ainda não existe).
- Deck Builder, coleção pessoal, comunidade, autenticação.

---

## Licença

Projeto educacional e comunitário. Direitos de imagem e marcas relacionadas com
Chaotic pertencem aos respetivos detentores.