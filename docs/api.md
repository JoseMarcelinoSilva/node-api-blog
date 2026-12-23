# Contrato de implementação — API de Blog

Documento de contrato derivado do [PRD](./project-prd.md). Define visão geral, stack, arquitetura de camadas e o contrato HTTP de cada endpoint (método, path, autenticação, inputs, respostas e erros).

---

## 1. Visão geral

API de blog com autenticação de usuários, gestão de posts, likes e replies.

- Cadastro e login geram um **token de sessão** persistido no banco e retornado ao cliente.
- Rotas protegidas exigem `Authorization: Bearer <token>`.
- Usuários autenticados podem criar, editar e excluir **apenas os próprios posts**.
- Listagem e consulta individual de posts são **públicas** e incluem `likesCount` e `replies`. A consulta por id aceita token **opcional** para preencher `likedByMe`.
- Usuário autenticado pode curtir/descurtir um post (incluindo o próprio) e responder um post.
- Só o **autor da reply** pode apagá-la (o autor do post não apaga reply de outra pessoa).
- Escopo limitado a **auth + posts + likes + replies** (sem perfil, logout, papéis de admin, soft delete, threads, like em reply, etc.).

### Relacionamentos

| Recurso | Campos principais | Observações |
|--------|-------------------|-------------|
| `users` | `id`, `name`, `email`, `password` (hash), `token` (sessão) | `email` único |
| `posts` | `id`, `title`, `content`, `createdAt`, `authorId` | Relação 1:N com `users` |
| `likes` | `userId`, `postId` | Um like por par usuário+post; o autor do post **pode** curtir o próprio post |
| `replies` | `id`, `content`, `createdAt`, `authorId`, `postId` | Relação 1:N com `posts` e com `users`; sem thread (reply só no post) |

Um usuário pode ter vários posts; cada post pertence a um único usuário. Um post pode ter vários likes e várias replies. Hard delete de um post **remove em cascade** likes e replies daquele post.

---

## 2. Stack (alto nível)

| Camada | Tecnologia |
|--------|------------|
| Linguagem / bundling | TypeScript com Vite (template vanilla-ts) |
| HTTP | Express |
| Validação de input | Zod |
| ORM | Drizzle |
| Banco | PostgreSQL 17 |
| Hash de senha | bcrypt |
| Testes | Vitest |
| Infra local | Docker Compose (app DB + test DB, volumes separados) |

---

## 3. Arquitetura de implementação

A implementação **deve** seguir a separação:

```
Route → Controller → Service → (Drizzle / DB)
              ↑
         Zod (input)
```

| Camada | Responsabilidade |
|--------|------------------|
| **Controller** | Receber a request HTTP, validar input com Zod, chamar o service, mapear o resultado para status/JSON de resposta. |
| **Service** | Regras de negócio (hash de senha, geração/persistência de token, ownership de posts, paginação, etc.). |
| **Zod** | Validar e tipar **todos** os inputs de entrada (`body`, `params`, `query`) antes de chegar ao service. |

Regras:

- Controllers não acessam o banco diretamente.
- Services não conhecem detalhes de Express (`req`/`res`).
- Inputs inválidos retornam **400** com detalhes de validação (falha no Zod), sem chamar o service.
- Autenticação/autorização é resolvida antes ou no limiar do controller/service conforme o endpoint; falhas de auth retornam **401** / **403** conforme a seção de erros.

---

## 4. Convenções gerais

### 4.1 Base URL

Prefixo sugerido: `/api`

### 4.2 Autenticação

Header obrigatório em rotas protegidas:

```http
Authorization: Bearer <session_token>
```

O token é o valor de sessão persistido na tabela de usuários (ou equivalente). Token ausente, malformado ou inválido → **401**.

Em `GET /api/posts/:id` o header é **opcional**:

- Sem header: resposta pública, **sem** o campo `likedByMe`.
- Com token válido: inclui `likedByMe` (`true`/`false`) para o usuário autenticado.
- Com header presente e token malformado ou inválido → **401**.

`GET /api/posts` permanece público e **não** lê o token.

### 4.3 Formato de erro

Todas as respostas de erro usam o mesmo envelope:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Descrição legível do erro",
    "details": []
  }
}
```

- `details` é opcional; em erros de validação Zod, lista campos e mensagens.
- Exemplo de `details` (400):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": [
      { "path": "email", "message": "Invalid email" },
      { "path": "password", "message": "String must contain at least 6 character(s)" }
    ]
  }
}
```

### 4.4 Códigos de erro comuns

| HTTP | `code` | Quando |
|------|--------|--------|
| 400 | `VALIDATION_ERROR` | Body/params/query inválidos (Zod) |
| 401 | `UNAUTHORIZED` | Token ausente, inválido ou credenciais incorretas no login |
| 403 | `FORBIDDEN` | Autenticado, mas sem permissão (ex.: editar/excluir post de outro autor, apagar reply de outro autor) |
| 404 | `NOT_FOUND` | Recurso não encontrado |
| 409 | `CONFLICT` | Violação de unicidade (ex.: e-mail já cadastrado) |
| 500 | `INTERNAL_ERROR` | Erro inesperado |

### 4.5 Paginação

- Query `page` (inteiro ≥ 1). Default: `1`.
- Convertida internamente em `offset` + `limit`.
- `limit` fixo da implementação: **10** itens por página.
- Fórmula: `offset = (page - 1) * limit`.
- Replies **não** são paginadas: a listagem e o `GET` individual devolvem o array completo.

### 4.6 IDs

- Identificadores de `users`, `posts` e `replies` são inteiros positivos (gerados pelo banco), a menos que a implementação opte por UUID — neste contrato as respostas usam `number` como referência.

### 4.7 Datas

- `createdAt` em ISO 8601 (string), ex.: `"2026-08-07T21:00:00.000Z"`.

### 4.8 Senha

- Nunca retornada em nenhuma resposta (nem hash).
- Persistida apenas como hash bcrypt.

### 4.9 Shapes de post, like e reply

**Post na listagem** (`GET /api/posts`): `{ id, title, content, createdAt, likesCount, replies, author: { id, name } }`. Sem `likedByMe`.

**Post individual** (`GET /api/posts/:id`): mesmos campos da listagem. Com token válido, inclui também `likedByMe`.

**Post em create/update** (`POST /api/posts`, `PUT /api/posts/:id`): shape atual `{ id, title, content, createdAt, author: { id, name } }` — sem `likesCount`, `replies` ou `likedByMe`.

**Reply**: `{ id, content, createdAt, author: { id, name } }` — nunca e-mail do autor.

**Like/unlike**: corpo vazio.

---

## 5. Endpoints

### Resumo

| Método | Path | Auth | Descrição |
|--------|------|------|-----------|
| `POST` | `/api/auth/register` | Não | Cadastro + retorno de token |
| `POST` | `/api/auth/login` | Não | Login + retorno de token |
| `GET` | `/api/posts` | Não | Listagem pública paginada (`likesCount` e `replies`) |
| `GET` | `/api/posts/:id` | Opcional | Consulta pública por id (`likedByMe` se token válido) |
| `POST` | `/api/posts` | Sim | Criar post |
| `PUT` | `/api/posts/:id` | Sim | Atualizar parcialmente o próprio post |
| `DELETE` | `/api/posts/:id` | Sim | Excluir (hard delete) o próprio post |
| `POST` | `/api/posts/:id/likes` | Sim | Curtir o post (idempotente) |
| `DELETE` | `/api/posts/:id/likes` | Sim | Descurtir o post (idempotente) |
| `POST` | `/api/posts/:id/replies` | Sim | Responder o post |
| `DELETE` | `/api/posts/:id/replies/:replyId` | Sim | Apagar a própria reply |

---

### 5.1 `POST /api/auth/register`

Cadastra um usuário. Em sucesso, gera e persiste token de sessão e o retorna (usuário já autenticado).

| | |
|--|--|
| **Authorization** | Não |
| **Content-Type** | `application/json` |

#### Input — `body`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `name` | `string` | Sim | Não vazio; trim; comprimento 1–100 |
| `email` | `string` | Sim | E-mail válido; normalizar para lowercase; único no banco |
| `password` | `string` | Sim | Mínimo 6 caracteres |

#### Respostas

**201 Created**

```json
{
  "token": "string",
  "user": {
    "id": 1,
    "name": "string",
    "email": "string"
  }
}
```

**400** — `VALIDATION_ERROR` (campos inválidos)

**409** — `CONFLICT` — e-mail já cadastrado

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "Email already registered"
  }
}
```

---

### 5.2 `POST /api/auth/login`

Autentica com e-mail e senha. Em sucesso, gera e persiste novo token de sessão e o retorna.

| | |
|--|--|
| **Authorization** | Não |
| **Content-Type** | `application/json` |

#### Input — `body`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `email` | `string` | Sim | E-mail válido; lowercase |
| `password` | `string` | Sim | Não vazio; mínimo 6 caracteres |

#### Respostas

**200 OK**

```json
{
  "token": "string",
  "user": {
    "id": 1,
    "name": "string",
    "email": "string"
  }
}
```

**400** — `VALIDATION_ERROR`

**401** — `UNAUTHORIZED` — e-mail inexistente ou senha incorreta (mensagem genérica, sem revelar qual campo falhou)

```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid email or password"
  }
}
```

---

### 5.3 `GET /api/posts`

Listagem pública de posts em ordem cronológica inversa (`createdAt` desc). Inclui o nome do autor (não o e-mail), a quantidade de likes e as replies de cada post. Não inclui `likedByMe`.

| | |
|--|--|
| **Authorization** | Não |

#### Input — `query`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `page` | `number` (coerce de string) | Não | Inteiro ≥ 1; default `1` |

#### Respostas

**200 OK**

```json
{
  "data": [
    {
      "id": 1,
      "title": "string",
      "content": "string",
      "createdAt": "2026-08-07T21:00:00.000Z",
      "likesCount": 3,
      "author": {
        "id": 1,
        "name": "string"
      },
      "replies": [
        {
          "id": 1,
          "content": "string",
          "createdAt": "2026-08-07T21:05:00.000Z",
          "author": {
            "id": 2,
            "name": "string"
          }
        }
      ]
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 42,
    "totalPages": 5
  }
}
```

- Página sem resultados retorna `data: []` com `meta` coerente (não é 404).
- Post sem likes retorna `likesCount: 0`.
- `replies` em ordem `createdAt` ASC (mais antiga primeiro). Sem replies: `replies: []`.

**400** — `VALIDATION_ERROR` — `page` inválida (ex.: `0`, negativo, não numérico)

---

### 5.4 `GET /api/posts/:id`

Consulta pública de um post por id, com nome do autor, quantidade de likes e replies. Token opcional preenche `likedByMe`.

| | |
|--|--|
| **Authorization** | Opcional — `Bearer <token>` |

#### Input — `params`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `id` | `number` (coerce) | Sim | Inteiro positivo |

#### Respostas

**200 OK** — sem token (`likedByMe` omitido)

```json
{
  "id": 1,
  "title": "string",
  "content": "string",
  "createdAt": "2026-08-07T21:00:00.000Z",
  "likesCount": 3,
  "author": {
    "id": 1,
    "name": "string"
  },
  "replies": [
    {
      "id": 1,
      "content": "string",
      "createdAt": "2026-08-07T21:05:00.000Z",
      "author": {
        "id": 2,
        "name": "string"
      }
    }
  ]
}
```

**200 OK** — com token válido

```json
{
  "id": 1,
  "title": "string",
  "content": "string",
  "createdAt": "2026-08-07T21:00:00.000Z",
  "likesCount": 3,
  "likedByMe": true,
  "author": {
    "id": 1,
    "name": "string"
  },
  "replies": [
    {
      "id": 1,
      "content": "string",
      "createdAt": "2026-08-07T21:05:00.000Z",
      "author": {
        "id": 2,
        "name": "string"
      }
    }
  ]
}
```

- `replies` em ordem `createdAt` ASC (mais antiga primeiro). Sem replies: `replies: []`.
- Sem likes: `likesCount: 0`.
- Sem header `Authorization`, o campo `likedByMe` **não aparece**.

**400** — `VALIDATION_ERROR` — `id` inválido

**401** — `UNAUTHORIZED` — header presente, mas token malformado ou inválido

**404** — `NOT_FOUND`

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Post not found"
  }
}
```

---

### 5.5 `POST /api/posts`

Cria um post para o usuário autenticado. `createdAt` é definido no momento da criação. `authorId` vem do usuário do token.

| | |
|--|--|
| **Authorization** | Sim — `Bearer <token>` |
| **Content-Type** | `application/json` |

#### Input — `body`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `title` | `string` | Sim | Não vazio; trim; comprimento 1–200 |
| `content` | `string` | Sim | Não vazio; trim; comprimento ≥ 1 |

#### Respostas

**201 Created**

```json
{
  "id": 1,
  "title": "string",
  "content": "string",
  "createdAt": "2026-08-07T21:00:00.000Z",
  "author": {
    "id": 1,
    "name": "string"
  }
}
```

**400** — `VALIDATION_ERROR`

**401** — `UNAUTHORIZED` — token ausente/inválido

---

### 5.6 `PUT /api/posts/:id`

Atualização **parcial** do próprio post. Pode enviar só `title`, só `content`, ou ambos. Pelo menos um campo deve estar presente.

| | |
|--|--|
| **Authorization** | Sim — `Bearer <token>` |
| **Content-Type** | `application/json` |

#### Input — `params`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `id` | `number` (coerce) | Sim | Inteiro positivo |

#### Input — `body`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `title` | `string` | Não* | Se presente: não vazio; trim; 1–200 |
| `content` | `string` | Não* | Se presente: não vazio; trim; ≥ 1 |

\* Objeto deve ter **pelo menos um** de `title` ou `content`. Campos extras devem ser rejeitados (schema estrito / `.strict()`).

#### Respostas

**200 OK**

```json
{
  "id": 1,
  "title": "string",
  "content": "string",
  "createdAt": "2026-08-07T21:00:00.000Z",
  "author": {
    "id": 1,
    "name": "string"
  }
}
```

**400** — `VALIDATION_ERROR` — params/body inválidos ou body vazio

**401** — `UNAUTHORIZED`

**403** — `FORBIDDEN` — post existe, mas não pertence ao usuário autenticado

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You can only update your own posts"
  }
}
```

**404** — `NOT_FOUND` — post inexistente

---

### 5.7 `DELETE /api/posts/:id`

Hard delete do próprio post. Likes e replies desse post são removidos em cascade.

| | |
|--|--|
| **Authorization** | Sim — `Bearer <token>` |

#### Input — `params`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `id` | `number` (coerce) | Sim | Inteiro positivo |

#### Input — body

Nenhum.

#### Respostas

**204 No Content** — corpo vazio

**400** — `VALIDATION_ERROR` — `id` inválido

**401** — `UNAUTHORIZED`

**403** — `FORBIDDEN` — post existe, mas não pertence ao usuário autenticado

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You can only delete your own posts"
  }
}
```

**404** — `NOT_FOUND` — post inexistente

---

### 5.8 `POST /api/posts/:id/likes`

Curte o post para o usuário autenticado. O autor **pode** curtir o próprio post. Operação **idempotente**: se o like já existir, não cria outro.

| | |
|--|--|
| **Authorization** | Sim — `Bearer <token>` |

#### Input — `params`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `id` | `number` (coerce) | Sim | Inteiro positivo |

#### Input — body

Nenhum.

#### Respostas

**201 Created** — like criado agora; corpo vazio

**200 OK** — o usuário já tinha curtido o post; corpo vazio

**400** — `VALIDATION_ERROR` — `id` inválido

**401** — `UNAUTHORIZED`

**404** — `NOT_FOUND` — post inexistente

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Post not found"
  }
}
```

---

### 5.9 `DELETE /api/posts/:id/likes`

Remove o like do usuário autenticado no post. Operação **idempotente**: se o usuário não tinha curtido, ainda assim retorna sucesso.

| | |
|--|--|
| **Authorization** | Sim — `Bearer <token>` |

#### Input — `params`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `id` | `number` (coerce) | Sim | Inteiro positivo |

#### Input — body

Nenhum.

#### Respostas

**204 No Content** — corpo vazio (havia like ou não)

**400** — `VALIDATION_ERROR` — `id` inválido

**401** — `UNAUTHORIZED`

**404** — `NOT_FOUND` — post inexistente

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Post not found"
  }
}
```

---

### 5.10 `POST /api/posts/:id/replies`

Cria uma reply no post para o usuário autenticado. `createdAt` é definido no momento da criação. `authorId` vem do usuário do token. Não há thread: a reply pertence só ao post.

| | |
|--|--|
| **Authorization** | Sim — `Bearer <token>` |
| **Content-Type** | `application/json` |

#### Input — `params`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `id` | `number` (coerce) | Sim | Inteiro positivo |

#### Input — `body`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `content` | `string` | Sim | Não vazio; trim; comprimento ≥ 1 (mesmas regras do `content` do post) |

#### Respostas

**201 Created**

```json
{
  "id": 1,
  "content": "string",
  "createdAt": "2026-08-07T21:05:00.000Z",
  "author": {
    "id": 1,
    "name": "string"
  }
}
```

**400** — `VALIDATION_ERROR`

**401** — `UNAUTHORIZED`

**404** — `NOT_FOUND` — post inexistente

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Post not found"
  }
}
```

---

### 5.11 `DELETE /api/posts/:id/replies/:replyId`

Hard delete da própria reply. Só o autor da reply pode apagá-la. O autor do post **não** apaga reply de outra pessoa.

Confirmar primeiro que o post existe (**404** se não existir) e que a reply existe **nesse** post (**404** se não existir). Só então checar ownership (**403** se a reply for de outro usuário).

| | |
|--|--|
| **Authorization** | Sim — `Bearer <token>` |

#### Input — `params`

| Campo | Tipo | Obrigatório | Regras (Zod) |
|-------|------|-------------|--------------|
| `id` | `number` (coerce) | Sim | Inteiro positivo (id do post) |
| `replyId` | `number` (coerce) | Sim | Inteiro positivo |

#### Input — body

Nenhum.

#### Respostas

**204 No Content** — corpo vazio

**400** — `VALIDATION_ERROR` — `id` ou `replyId` inválido

**401** — `UNAUTHORIZED`

**403** — `FORBIDDEN` — reply existe neste post, mas não pertence ao usuário autenticado

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You can only delete your own replies"
  }
}
```

**404** — `NOT_FOUND` — post inexistente

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Post not found"
  }
}
```

**404** — `NOT_FOUND` — reply inexistente neste post

```json
{
  "error": {
    "code": "NOT_FOUND",
    "message": "Reply not found"
  }
}
```

---

## 6. Matriz de erros por endpoint

| Endpoint | 400 | 401 | 403 | 404 | 409 |
|----------|-----|-----|-----|-----|-----|
| `POST /api/auth/register` | ✓ | | | | ✓ |
| `POST /api/auth/login` | ✓ | ✓ | | | |
| `GET /api/posts` | ✓ | | | | |
| `GET /api/posts/:id` | ✓ | ✓ | | ✓ | |
| `POST /api/posts` | ✓ | ✓ | | | |
| `PUT /api/posts/:id` | ✓ | ✓ | ✓ | ✓ | |
| `DELETE /api/posts/:id` | ✓ | ✓ | ✓ | ✓ | |
| `POST /api/posts/:id/likes` | ✓ | ✓ | | ✓ | |
| `DELETE /api/posts/:id/likes` | ✓ | ✓ | | ✓ | |
| `POST /api/posts/:id/replies` | ✓ | ✓ | | ✓ | |
| `DELETE /api/posts/:id/replies/:replyId` | ✓ | ✓ | ✓ | ✓ | |

Erros **500** (`INTERNAL_ERROR`) podem ocorrer em qualquer endpoint diante de falha inesperada.

`GET /api/posts/:id` só retorna **401** quando o header `Authorization` é enviado e o token é malformado ou inválido.

Like duplicado **não** é **409**: `POST` repetido devolve **200**. Unlike sem like prévio **não** é **404**: devolve **204**.

---

## 7. Fora deste contrato (alinhado ao PRD)

- Perfil do usuário (consultar/editar dados, trocar senha).
- Logout / invalidação explícita de sessão.
- Papéis e permissões além de autenticado vs público.
- Soft delete, status de publicação, slug, rascunhos.
- Upload de mídia e tags.
- Threads (reply de reply).
- Like em reply.
- Paginação de replies.
- Edição de reply.
- Listar quem curtiu o post.
