import { describe, expect, expectTypeOf, it } from 'vitest'

import { type ColumnsSchema, columnsOf } from '@/columns/columns.js'

type Membership = {
	name: string
	user_id: string
}

/**
 * The part of a zod 4 `z.object({ name, user_id })` that `columnsOf` reads:
 * its shape and the type it parses to. Restated here so the test, like the
 * package, depends on no schema library.
 */
const membershipSchema = {
	_zod: {
		output: {} as Membership,
	},
	shape: {
		name: {},
		user_id: {},
	},
} satisfies ColumnsSchema<Membership>

describe('columnsOf', () => {
	it('keeps the columns the schema declares and leaves the rest of the row out', () => {
		const row = {
			memberships: [],
			name: 'Ana',
			updated_at: new Date('2026-09-07T09:41:33.000Z'),
			user_id: 'usr_00UTbTGAj3GNNmnPoF2MuHNA',
		}

		expect(columnsOf(membershipSchema, row)).toEqual({
			name: 'Ana',
			user_id: 'usr_00UTbTGAj3GNNmnPoF2MuHNA',
		})
	})

	it('gives a column the row lacks as undefined, so the entity still names it', () => {
		const columns = columnsOf(membershipSchema, {
			name: 'Ana',
		} as Membership)

		expect(Object.keys(columns)).toEqual([
			'name',
			'user_id',
		])
		expect(columns.user_id).toBeUndefined()
	})

	it('types the result as the schema output, not as the wider row', () => {
		const row = {
			memberships: [],
			name: 'Ana',
			user_id: 'usr_00UTbTGAj3GNNmnPoF2MuHNA',
		}

		expectTypeOf(columnsOf(membershipSchema, row)).toEqualTypeOf<Membership>()
	})
})
