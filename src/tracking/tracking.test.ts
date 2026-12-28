import { describe, expect, it } from 'vitest'

import {
	cloneValue,
	ENTITY_TRACKER,
	entityTracker,
	isTrackedEntity,
	sameValue,
	trackEntity,
	UntrackedEntityError,
} from '@/tracking/tracking.js'

/** Node's `Buffer`, without node's types: this package targets any runtime. */
const NodeBuffer = (
	globalThis as unknown as {
		Buffer: (new () => Uint8Array) & {
			from(bytes: number[]): Uint8Array
		}
	}
).Buffer

class Point {
	constructor(
		readonly x: number,
		readonly y: number,
	) {}
}

describe('sameValue', () => {
	it('should treat null and undefined as the same empty value', () => {
		expect(sameValue(null, undefined)).toBe(true)
		expect(sameValue(undefined, null)).toBe(true)
		expect(sameValue(null, 0)).toBe(false)
		expect(sameValue('', null)).toBe(false)
	})

	it('should compare primitives by value, NaN equal to itself', () => {
		expect(sameValue('a', 'a')).toBe(true)
		expect(sameValue(1, 1)).toBe(true)
		expect(sameValue(0, -0)).toBe(true)
		expect(sameValue(Number.NaN, Number.NaN)).toBe(true)
		expect(sameValue(10n, 10n)).toBe(true)
		expect(sameValue(1, '1')).toBe(false)
		expect(sameValue(true, false)).toBe(false)
	})

	it('should compare dates by instant, not by reference', () => {
		expect(
			sameValue(
				new Date('2026-12-06T10:00:00.000Z'),
				new Date('2026-12-06T10:00:00.000Z'),
			),
		).toBe(true)
		expect(
			sameValue(
				new Date('2026-12-06T10:00:00.000Z'),
				new Date('2026-12-06T10:00:00.001Z'),
			),
		).toBe(false)
		expect(sameValue(new Date(Number.NaN), new Date(Number.NaN))).toBe(true)
		expect(sameValue(new Date(0), 0)).toBe(false)
		expect(sameValue(new Date(0), {})).toBe(false)
	})

	it('should compare lists by content and order', () => {
		expect(
			sameValue(
				[
					'a',
					'b',
				],
				[
					'a',
					'b',
				],
			),
		).toBe(true)
		expect(
			sameValue(
				[
					'a',
					'b',
				],
				[
					'b',
					'a',
				],
			),
		).toBe(false)
		expect(
			sameValue(
				[
					'a',
				],
				[
					'a',
					'b',
				],
			),
		).toBe(false)
		expect(
			sameValue(
				[
					'a',
				],
				{
					0: 'a',
				},
			),
		).toBe(false)
	})

	it('should compare objects by content at every depth, in any key order', () => {
		expect(
			sameValue(
				{
					a: 1,
					b: {
						c: [
							new Date(0),
						],
					},
				},
				{
					a: 1,
					b: {
						c: [
							new Date(0),
						],
					},
				},
			),
		).toBe(true)
		expect(
			sameValue(
				{
					b: {
						c: 1,
					},
				},
				{
					b: {
						c: 2,
					},
				},
			),
		).toBe(false)
	})

	it('should read a key holding undefined as a missing key', () => {
		expect(
			sameValue(
				{
					a: 1,
					b: undefined,
				},
				{
					a: 1,
				},
			),
		).toBe(true)
		expect(
			sameValue(
				{
					a: 1,
					b: null,
				},
				{
					a: 1,
				},
			),
		).toBe(true)
	})

	it('should tell instances of different classes apart', () => {
		expect(sameValue(new Point(1, 2), new Point(1, 2))).toBe(true)
		expect(sameValue(new Point(1, 2), new Point(1, 3))).toBe(false)
		expect(
			sameValue(new Point(1, 2), {
				x: 1,
				y: 2,
			}),
		).toBe(false)
	})

	it('should compare byte views by bytes', () => {
		expect(
			sameValue(
				new Uint8Array([
					1,
					2,
				]),
				new Uint8Array([
					1,
					2,
				]),
			),
		).toBe(true)
		expect(
			sameValue(
				new Uint8Array([
					1,
					2,
				]),
				new Uint8Array([
					1,
					3,
				]),
			),
		).toBe(false)
		expect(
			sameValue(
				new Uint8Array([
					1,
				]),
				new Uint8Array([
					1,
					2,
				]),
			),
		).toBe(false)
	})

	it('should compare maps by entries', () => {
		expect(
			sameValue(
				new Map([
					[
						'a',
						[
							1,
						],
					],
				]),
				new Map([
					[
						'a',
						[
							1,
						],
					],
				]),
			),
		).toBe(true)
		expect(
			sameValue(
				new Map([
					[
						'a',
						1,
					],
				]),
				new Map([
					[
						'a',
						2,
					],
				]),
			),
		).toBe(false)
		expect(
			sameValue(
				new Map([
					[
						'a',
						1,
					],
				]),
				new Map([
					[
						'b',
						1,
					],
				]),
			),
		).toBe(false)
		expect(
			sameValue(
				new Map([
					[
						'a',
						1,
					],
				]),
				new Map(),
			),
		).toBe(false)
	})

	it('should compare sets by members, in any order', () => {
		expect(
			sameValue(
				new Set([
					'a',
					'b',
				]),
				new Set([
					'b',
					'a',
				]),
			),
		).toBe(true)
		expect(
			sameValue(
				new Set([
					'a',
				]),
				new Set([
					'b',
				]),
			),
		).toBe(false)
		expect(
			sameValue(
				new Set([
					'a',
				]),
				new Set(),
			),
		).toBe(false)
	})
})

describe('sameValue, at the edges', () => {
	it('should compare bare buffers and data views by bytes', () => {
		expect(
			sameValue(
				new Uint8Array([
					1,
					2,
				]).buffer,
				new Uint8Array([
					1,
					3,
				]).buffer,
			),
		).toBe(false)
		expect(
			sameValue(
				new DataView(
					new Uint8Array([
						1,
					]).buffer,
				),
				new DataView(
					new Uint8Array([
						1,
					]).buffer,
				),
			),
		).toBe(true)
	})

	it('should read a hole in a list as no value, either way round', () => {
		// biome-ignore lint/suspicious/noSparseArray: the hole is the case
		const holed = [
			,
			1,
		]

		expect(
			sameValue(
				holed,
				[
					2,
					1,
				],
			),
		).toBe(false)
		expect(
			sameValue(
				[
					2,
					1,
				],
				holed,
			),
		).toBe(false)
		expect(
			sameValue(holed, [
				undefined,
				1,
			]),
		).toBe(true)
	})

	it('should compare cyclic values without overflowing', () => {
		const left: Record<string, unknown> = {
			name: 'a',
		}
		const right: Record<string, unknown> = {
			name: 'a',
		}
		const other: Record<string, unknown> = {
			name: 'b',
		}

		left.self = left
		right.self = right
		other.self = other

		expect(sameValue(left, right)).toBe(true)
		expect(sameValue(left, other)).toBe(false)
	})

	it('should not take a pair that compared unequal as equal when met again', () => {
		const o = {
			v: 1,
		}
		const p = {
			v: 2,
		}

		expect(
			sameValue(
				new Set([
					{
						x: o,
						y: 1,
					},
					{
						x: o,
						y: 2,
					},
				]),
				new Set([
					{
						x: p,
						y: 2,
					},
					{
						x: o,
						y: 1,
					},
				]),
			),
		).toBe(false)
	})
})

describe('cloneValue', () => {
	it('should copy every level so a later in-place edit is not shared', () => {
		const original = {
			bytes: new Uint8Array([
				1,
			]),
			list: [
				{
					at: new Date(0),
				},
			],
			map: new Map([
				[
					'k',
					[
						1,
					],
				],
			]),
			point: new Point(1, 2),
			set: new Set([
				'a',
			]),
		}
		const copy = cloneValue(original) as typeof original

		original.list[0]!.at.setTime(5)
		original.list.push({
			at: new Date(1),
		})
		original.map.get('k')!.push(2)
		original.set.add('b')
		original.bytes[0] = 9

		expect(copy.list).toEqual([
			{
				at: new Date(0),
			},
		])
		expect(copy.map.get('k')).toEqual([
			1,
		])
		expect([
			...copy.set,
		]).toEqual([
			'a',
		])
		expect(copy.bytes[0]).toBe(1)
		expect(copy.point).toBeInstanceOf(Point)
		expect(copy.point).toEqual(new Point(1, 2))
	})

	it('should copy a Buffer, a DataView and a bare buffer into memory of their own', () => {
		const buffer = NodeBuffer.from([
			1,
			2,
		])
		const view = new DataView(
			new Uint8Array([
				1,
				2,
			]).buffer,
		)
		const bare = new Uint8Array([
			1,
		]).buffer
		const copies = cloneValue({
			bare,
			buffer,
			view,
		}) as {
			bare: ArrayBuffer
			buffer: Uint8Array
			view: DataView
		}

		buffer[0] = 9
		view.setUint8(0, 9)
		new Uint8Array(bare)[0] = 9

		expect(copies.buffer).toBeInstanceOf(NodeBuffer)
		expect([
			...copies.buffer,
		]).toEqual([
			1,
			2,
		])
		expect(copies.view).toBeInstanceOf(DataView)
		expect(copies.view.getUint8(0)).toBe(1)
		expect(new Uint8Array(copies.bare)[0]).toBe(1)
	})

	it('should keep the holes of a list', () => {
		// biome-ignore lint/suspicious/noSparseArray: the hole is the case
		const copy = cloneValue([
			,
			1,
		]) as unknown[]

		expect(copy).toHaveLength(2)
		expect(1 in copy).toBe(true)
	})

	it('should keep a cycle a cycle', () => {
		const node: Record<string, unknown> = {
			name: 'a',
		}

		node.self = node

		const copy = cloneValue(node) as Record<string, unknown>

		expect(copy).not.toBe(node)
		expect(copy.self).toBe(copy)
	})
})

describe('entityTracker', () => {
	it('should be one tracker per process, on a registered symbol', () => {
		const holder = globalThis as Record<symbol, unknown>

		expect(entityTracker()).toBe(entityTracker())
		expect(holder[ENTITY_TRACKER]).toBe(entityTracker())
		expect(ENTITY_TRACKER).toBe(Symbol.for('@turystack/entity.tracker'))
	})

	it('should see an in-place edit of a Buffer field', () => {
		const row = {
			bytes: NodeBuffer.from([
				1,
				2,
			]),
		}

		trackEntity(row)
		row.bytes[0] = 9

		expect(entityTracker().dirtyFields(row)).toEqual([
			'bytes',
		])
	})

	it('should snapshot own data fields and report the ones that changed', () => {
		const row = {
			name: 'Owner',
			tags: [
				'a',
			],
			updated_at: new Date(0),
		}

		trackEntity(row)
		row.tags.push('b')

		expect(entityTracker().dirtyFields(row)).toEqual([
			'tags',
		])
		expect(entityTracker().persisted(row, 'tags')).toEqual([
			'a',
		])
	})

	it('should leave out functions and fields added after the snapshot', () => {
		const row: Record<string, unknown> = {
			describe: () => 'row',
			name: 'Owner',
		}

		trackEntity(row)
		row.relation = [
			1,
		]
		row.describe = () => 'other'

		expect(entityTracker().dirtyFields(row)).toEqual([])
	})

	it('should leave out a read-only field, as a relation is carried', () => {
		const row: Record<string, unknown> = {
			name: 'Owner',
		}

		Object.defineProperty(row, 'permissions', {
			enumerable: true,
			value: [
				'a',
			],
			writable: false,
		})
		trackEntity(row)
		;(row.permissions as string[]).push('b')
		trackEntity(row)
		;(row.permissions as string[]).push('c')

		expect(entityTracker().dirtyFields(row)).toEqual([])
	})

	it('should take a fresh snapshot when tracked again', () => {
		const row = {
			name: 'Owner',
		}

		trackEntity(row)
		row.name = 'Admin'
		trackEntity(row)

		expect(entityTracker().dirtyFields(row)).toEqual([])
	})

	it('should refuse an instance it never tracked', () => {
		const row = {
			name: 'Owner',
		}

		expect(isTrackedEntity(row)).toBe(false)
		expect(() => entityTracker().dirtyFields(row)).toThrow(UntrackedEntityError)
		expect(() => entityTracker().persisted(row, 'name')).toThrow(
			/was not loaded through a repository/,
		)
	})
})
