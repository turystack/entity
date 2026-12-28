/** A field whose persisted value differs from its value now. */
export type FieldChange<TValue = unknown> = {
	after: TValue | null
	before: TValue | null
}

/** The keys of an entity that hold data — its methods left out. */
export type EntityField<TEntity> = {
	[K in keyof TEntity]: TEntity[K] extends (...args: never[]) => unknown
		? never
		: K
}[keyof TEntity] &
	string

/** Each data field that changed since the entity was loaded, before and after. */
export type EntityChanges<TEntity> = {
	[K in EntityField<TEntity>]?: FieldChange<TEntity[K]>
}

/**
 * What a repository needs from the tracking an entity carries. It lives on
 * `globalThis` under a registered symbol, so every copy of this package a
 * process loads — and a database library that never imports it — reads the
 * same snapshots.
 */
export type EntityTracker = {
	/** The fields whose value differs from the persisted one. */
	dirtyFields(entity: object): string[]
	/** Whether a repository loaded or wrote this instance. */
	isTracked(entity: object): boolean
	/** The persisted value of one field, as it was read. */
	persisted(entity: object, field: string): unknown
	/** Takes the entity's fields now as its persisted state. */
	track(entity: object): void
}

/**
 * The mark on `TrackedEntity`'s prototype a repository reads before taking a
 * snapshot: only an entity that can answer `isDirty()` pays for one — a read
 * of a hundred rows of an entity with no edits clones nothing.
 */
export const TRACKED_ENTITY = Symbol.for('@turystack/entity.tracked')

/** The `globalThis` key the tracker is reachable under. */
export const ENTITY_TRACKER = Symbol.for('@turystack/entity.tracker')

/**
 * `isDirty`, `dirtyFields`, `changes` or a repository `update` on an entity
 * no repository loaded: one built with `new`, or rebuilt by superjson. Its
 * persisted state is unknown, so nothing about it can be called a change.
 */
export class UntrackedEntityError extends Error {
	constructor(entity: object) {
		super(
			`[entity] ${entity.constructor.name} was not loaded through a repository, so it has no persisted state to compare against — load it with the repository first (an entity rebuilt by superjson is untracked too)`,
		)
		this.name = 'UntrackedEntityError'
	}
}

type Snapshot = Map<string, unknown>

/**
 * An entity's own data fields: enumerable, writable string keys holding no
 * function. A relation a read carries is set read-only by the repository, so
 * it never enters the snapshot — not on the first read, not when an
 * `update` takes a fresh one.
 */
function fieldsOf(entity: object): string[] {
	return Object.keys(entity).filter((key) => {
		const descriptor = Object.getOwnPropertyDescriptor(entity, key)

		return (
			descriptor?.writable === true && typeof descriptor.value !== 'function'
		)
	})
}

/** A copy no later mutation of the original reaches: in-place edits show up. */
export function cloneValue(value: unknown, seen = new WeakMap()): unknown {
	if (value === null || typeof value !== 'object') {
		return value
	}

	const known = seen.get(value)

	if (known !== undefined) {
		return known
	}

	if (value instanceof Date) {
		return new Date(value.getTime())
	}

	if (value instanceof ArrayBuffer) {
		return value.slice(0)
	}

	if (ArrayBuffer.isView(value)) {
		// Copied byte by byte into a buffer of its own: `Buffer#slice` shares
		// memory, so an in-place edit would reach the snapshot too.
		const bytes = new Uint8Array(
			value.buffer,
			value.byteOffset,
			value.byteLength,
		).slice()
		const View = value.constructor as new (
			buffer: ArrayBufferLike,
			byteOffset: number,
			length: number,
		) => ArrayBufferView
		const isDataView = value instanceof DataView
		const width = isDataView
			? 1
			: (
					value as unknown as {
						BYTES_PER_ELEMENT: number
					}
				).BYTES_PER_ELEMENT

		return new View(bytes.buffer, 0, value.byteLength / width)
	}

	if (Array.isArray(value)) {
		const copy: unknown[] = new Array(value.length)

		seen.set(value, copy)

		for (let index = 0; index < value.length; index += 1) {
			copy[index] = cloneValue(value[index], seen)
		}

		return copy
	}

	if (value instanceof Map) {
		const copy = new Map()

		seen.set(value, copy)

		for (const [key, item] of value) {
			copy.set(key, cloneValue(item, seen))
		}

		return copy
	}

	if (value instanceof Set) {
		const copy = new Set()

		seen.set(value, copy)

		for (const item of value) {
			copy.add(cloneValue(item, seen))
		}

		return copy
	}

	const copy = Object.create(Object.getPrototypeOf(value)) as Record<
		string,
		unknown
	>

	seen.set(value, copy)

	for (const key of Object.keys(value)) {
		copy[key] = cloneValue((value as Record<string, unknown>)[key], seen)
	}

	return copy
}

/** The bytes of a buffer or a view of one, without copying them. */
function bytesOf(value: ArrayBuffer | ArrayBufferView): Uint8Array {
	return value instanceof ArrayBuffer
		? new Uint8Array(value)
		: new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
}

/**
 * Whether two field values are the same value: `null` and `undefined` are
 * both "no value", a `Date` compares by instant, a list or an object by
 * content — at every depth, keys in any order, a key holding `undefined` the
 * same as a missing one (a hole in a list too). Values of different types
 * differ: a `numeric` read as `'10.50'` and set to `'10.5'` or `10` is a
 * change — assign the form the column reads back.
 */
export function sameValue(
	left: unknown,
	right: unknown,
	seen = new WeakMap<object, WeakSet<object>>(),
): boolean {
	const leftEmpty = left === null || left === undefined
	const rightEmpty = right === null || right === undefined

	if (leftEmpty || rightEmpty) {
		return leftEmpty && rightEmpty
	}

	if (typeof left !== 'object' || typeof right !== 'object') {
		return Object.is(left, right) || left === right
	}

	if (left instanceof Date || right instanceof Date) {
		const bothDates = left instanceof Date && right instanceof Date

		return bothDates && Object.is(left.getTime(), right.getTime())
	}

	if (Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)) {
		return false
	}

	// A pair already being compared higher up is assumed equal: a cycle
	// compares by the rest of its content instead of recursing forever.
	const pairs = seen.get(left)

	if (pairs?.has(right)) {
		return true
	}

	if (pairs) {
		pairs.add(right)
	} else {
		seen.set(
			left,
			new WeakSet([
				right,
			]),
		)
	}

	try {
		return sameContent(left, right, seen)
	} finally {
		// Only the pairs still being compared stay: a pair that compared
		// unequal must not pass for equal when it is met again.
		seen.get(left)?.delete(right)
	}
}

/** The structural half of `sameValue`: two objects of one prototype. */
function sameContent(
	left: object,
	right: object,
	seen: WeakMap<object, WeakSet<object>>,
): boolean {
	const isBinary = left instanceof ArrayBuffer || ArrayBuffer.isView(left)

	if (isBinary) {
		const leftBytes = bytesOf(left as ArrayBuffer | ArrayBufferView)
		const rightBytes = bytesOf(right as ArrayBuffer | ArrayBufferView)

		return (
			leftBytes.length === rightBytes.length &&
			leftBytes.every((byte, index) => byte === rightBytes[index])
		)
	}

	if (Array.isArray(left)) {
		const rightList = right as unknown[]

		if (left.length !== rightList.length) {
			return false
		}

		for (let index = 0; index < left.length; index += 1) {
			if (!sameValue(left[index], rightList[index], seen)) {
				return false
			}
		}

		return true
	}

	if (left instanceof Map) {
		const rightMap = right as Map<unknown, unknown>

		if (left.size !== rightMap.size) {
			return false
		}

		for (const [key, item] of left) {
			const present = rightMap.has(key)

			if (!present || !sameValue(item, rightMap.get(key), seen)) {
				return false
			}
		}

		return true
	}

	if (left instanceof Set) {
		const rightSet = right as Set<unknown>

		if (left.size !== rightSet.size) {
			return false
		}

		const pending = [
			...rightSet,
		]

		for (const item of left) {
			const index = pending.findIndex((candidate) =>
				sameValue(item, candidate, seen),
			)

			if (index === -1) {
				return false
			}

			pending.splice(index, 1)
		}

		return true
	}

	const leftRecord = left as Record<string, unknown>
	const rightRecord = right as Record<string, unknown>
	const keys = new Set([
		...Object.keys(leftRecord),
		...Object.keys(rightRecord),
	])

	for (const key of keys) {
		if (!sameValue(leftRecord[key], rightRecord[key], seen)) {
			return false
		}
	}

	return true
}

function createTracker(): EntityTracker {
	const snapshots = new WeakMap<object, Snapshot>()

	const snapshotOf = (entity: object): Snapshot => {
		const snapshot = snapshots.get(entity)

		if (!snapshot) {
			throw new UntrackedEntityError(entity)
		}

		return snapshot
	}

	return {
		dirtyFields(entity) {
			const snapshot = snapshotOf(entity)
			const current = entity as Record<string, unknown>
			const dirty: string[] = []

			for (const [field, persisted] of snapshot) {
				if (!sameValue(persisted, current[field])) {
					dirty.push(field)
				}
			}

			return dirty
		},
		isTracked(entity) {
			return snapshots.has(entity)
		},
		persisted(entity, field) {
			return cloneValue(snapshotOf(entity).get(field))
		},
		track(entity) {
			const current = entity as Record<string, unknown>
			const snapshot: Snapshot = new Map()

			for (const field of fieldsOf(entity)) {
				snapshot.set(field, cloneValue(current[field]))
			}

			snapshots.set(entity, snapshot)
		},
	}
}

/**
 * The process's one tracker: created by the first copy of this package that
 * loads, reused by every other — two copies with two stores would each call
 * the other's entities untracked.
 */
export function entityTracker(): EntityTracker {
	const holder = globalThis as {
		[ENTITY_TRACKER]?: EntityTracker
	}

	holder[ENTITY_TRACKER] ??= createTracker()

	return holder[ENTITY_TRACKER]
}

// Installed as the package loads: a repository reads the tracker from
// `globalThis` and never imports this package, so it must be there before the
// first read hydrates an entity.
entityTracker()

/**
 * Takes the entity's fields now as its persisted state. The repository calls
 * it on every entity it reads or writes; a test calls it on a mock that
 * stands for a loaded row. Fields added after it — the relations a read
 * carries — are not part of the state.
 */
export function trackEntity<TEntity extends object>(entity: TEntity): TEntity {
	entityTracker().track(entity)

	return entity
}

/** Whether a repository loaded or wrote this instance. */
export function isTrackedEntity(entity: object): boolean {
	return entityTracker().isTracked(entity)
}
