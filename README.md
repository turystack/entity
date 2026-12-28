<div align="center">
  <a href="https://tury.dev"><img src="https://tury.dev/logo.svg" alt="Turystack" width="88" height="88" /></a>
  <h1>@turystack/entity</h1>
  <p>Domain entities with typed fields, change tracking and stable serialization.</p>
  <p>
    <a href="https://www.npmjs.com/package/@turystack/entity"><img src="https://img.shields.io/npm/v/@turystack/entity" alt="npm version" /></a>
    <a href="https://github.com/turystack/entity/actions/workflows/typecheck.yml"><img src="https://github.com/turystack/entity/actions/workflows/typecheck.yml/badge.svg?branch=main" alt="Typecheck and Lint" /></a>
    <a href="https://github.com/turystack/entity/actions/workflows/tests.yml"><img src="https://github.com/turystack/entity/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests" /></a>
    <a href="https://github.com/turystack/entity/actions/workflows/build.yml"><img src="https://github.com/turystack/entity/actions/workflows/build.yml/badge.svg?branch=main" alt="Build" /></a>
    <a href="https://github.com/turystack/entity/actions/workflows/tests.yml"><img src="https://img.shields.io/badge/coverage-%E2%89%A585%25%20per%20file-brightgreen" alt="Coverage of at least 85% in every file" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
    <a href="https://github.com/turystack/entity/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
  <p>
    <a href="https://tury.dev/libs/entity">Documentation</a> ·
    <a href="https://www.npmjs.com/package/@turystack/entity">npm</a> ·
    <a href="https://github.com/turystack/entity/issues">Issues</a>
  </p>
</div>

## What it solves

Type-safe domain entities with stable SuperJSON serialization identifiers.

- **Fields from the schema:** `EntityOf(schema)` types every column, and the class writes only its rules.
- **Change tracking:** an entity knows which fields changed since it was loaded.
- **Verdicts:** the guard a write runs also tells the screen whether the action is allowed, and why not.
- **Stable identifiers** for SuperJSON, so an instance survives a round trip.

## Installation

```bash
pnpm add @turystack/entity
```

### Peer dependencies

The host application provides these:

```bash
pnpm add superjson
```

## Example

```ts
import { Entity, EntityOf, verdicts } from '@turystack/entity'
import { z } from 'zod'

const orderSchema = z.object({
  order_id: z.string(),
  status: z.enum(['open', 'shipped']),
})

@Entity('sales.order')
export class Order extends EntityOf(orderSchema) {
  checkIfCanCancel(): void {
    if (this.status === 'shipped') {
      throw new OrderAlreadyShippedError() // an exception of the project's catalogue
    }
  }

  get can() {
    return verdicts({ cancel: () => this.checkIfCanCancel() })
  }
}

const order = new Order({ order_id: 'ord_1', status: 'open' })
order.can.cancel // { allowed: true, reason: null }
```

## Verdicts

`verdicts(guards)` turns the entity's own guards into the `can` an item read
publishes: a guard that returns is `{ allowed: true, reason: null }`, one that
throws a catalogue exception is `{ allowed: false, reason: <its code> }`, and
anything else is rethrown.

```ts
@Entity('sales.order')
class Order {
  checkIfCanCancel(): void {
    if (this.status === 'shipped') {
      throw new salesExceptions.orderAlreadyShipped()
    }
  }

  get can() {
    return verdicts({ cancel: () => this.checkIfCanCancel() })
  }
}
```

The reason is the code the write throws, through the same guard, so the
sentence beside an inert button and the error after a click cannot drift. A
guard that needs data from outside the entity takes it as an argument; the
use-case loads it.

## Change tracking

An entity that extends `TrackedEntity` knows what changed since a repository
loaded it. The repository (`@turystack/nestjs-database`) keeps a snapshot of
every entity it reads or writes; the entity's edit methods only assign fields.

```ts
@Entity('iam.user')
class User extends TrackedEntity {
  rename(name: string): void {
    this.name = name
  }
}

user.rename(input.name)

const dirty = user.isDirty()

if (!dirty) {
  return user
}

const changes = user.changes() // { name: { before: 'Bia', after: 'Beatriz' } }
const saved = await this.userRepository.update(user)
```

- `isDirty()`, `dirtyFields()` and `changes()` compare each field with the
  loaded value: a `Date` by its instant, a list or an object by content at
  every depth (an in-place `push` counts), `null` and `undefined` as the same
  empty value.
- The snapshot lives beside the instance, never on it: spreads, `JSON`, zod
  and superjson carry none of it. An entity built with `new` or rebuilt by
  superjson is untracked, and the three methods throw `UntrackedEntityError` —
  load it again before writing it. A test marks a mock as loaded with
  `trackEntity(mock)`.

## An entity from its schema

`EntityOf(schema)` is the base class of an entity: every column the schema
declares is a typed field, copied out of the row by the constructor. The class
writes its rules and nothing else, and it tracks changes as above.

```ts
@Entity('sales.order')
export class Order extends EntityOf(orderSchema) {
  isPaid(): boolean {
    return this.status === 'paid'
  }
}

new Order(row).status // typed by orderSchema
```

A column declared again in the class would start `undefined` after the base
filled it, so TypeScript refuses it.

## Columns

`columnsOf(schema, row)` copies, out of a row, only the columns the entity's
schema declares: the relations a read loaded with `with` stay out. `EntityOf`
does it for an entity; call it where a plain object is wanted.

```ts
// row: { name: 'Ana', user_id: 'usr_…', memberships: [...] }
columnsOf(userSchema, row) // { name: 'Ana', user_id: 'usr_…' }
```

- The schema is any object schema with a `shape` and the type it parses to on
  `_zod.output` — a zod 4 `z.object(...)` as it is. The package does not
  depend on zod.
- The result is typed as the schema's output, not as the wider row.
- A column the row lacks comes out `undefined`: the entity still names every
  field of its schema.

## Documentation

Options, API reference and examples:

**https://tury.dev/libs/entity**

## Development

```bash
pnpm install
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

## License

[MIT](https://github.com/turystack/entity/blob/main/LICENSE) © Turystack
