import superjson from 'superjson'
import { describe, expect, expectTypeOf, it } from 'vitest'

import type { ColumnsSchema } from '@/columns/columns.js'
import { Entity } from '@/entity/entity.js'
import { EntityOf } from '@/tracking/entity-of.js'
import { TrackedEntity } from '@/tracking/tracked-entity.js'
import { trackEntity } from '@/tracking/tracking.js'

type Row = {
	created_at: Date
	order_id: string
	status: 'draft' | 'paid'
}

/** The part of a zod 4 `z.object` the package reads. */
const orderSchema = {
	_zod: {
		output: {} as Row,
	},
	shape: {
		created_at: {},
		order_id: {},
		status: {},
	},
} satisfies ColumnsSchema<Row>

@Entity('entity-of.order')
class Order extends EntityOf(orderSchema) {
	isPaid(): boolean {
		return this.status === 'paid'
	}

	pay(): void {
		this.status = 'paid'
	}
}

const row: Row = {
	created_at: new Date('2026-12-21T12:00:00.000Z'),
	order_id: 'ord_1',
	status: 'draft',
}

describe('EntityOf', () => {
	it('gives the entity the columns of its schema, and leaves a loaded relation out', () => {
		const order = new Order({
			...row,
			items: [],
		} as Row)

		expect({
			...order,
		}).toEqual(row)
		expect(order.isPaid()).toBe(false)
		expect(order).toBeInstanceOf(TrackedEntity)
	})

	it('tracks what an edit changed', () => {
		const order = trackEntity(new Order(row))

		order.pay()

		expect(order.changes()).toEqual({
			status: {
				after: 'paid',
				before: 'draft',
			},
		})
	})

	it('crosses superjson as itself', () => {
		const order = superjson.parse<Order>(superjson.stringify(new Order(row)))

		expect(order).toBeInstanceOf(Order)
		expect(order.created_at).toEqual(row.created_at)
	})

	it('types each field by the schema, and the constructor by its row', () => {
		expectTypeOf<Order['status']>().toEqualTypeOf<'draft' | 'paid'>()
		expectTypeOf(Order).toBeConstructibleWith(row)
	})

	it('refuses a column declared again, which would start undefined', () => {
		class Redeclared extends EntityOf(orderSchema) {
			// @ts-expect-error — TS2612: the field would erase what the base filled
			status!: Row['status']
		}

		expect(new Redeclared(row).order_id).toBe('ord_1')
	})
})
