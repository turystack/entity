import superjson from 'superjson'
import { describe, expect, it } from 'vitest'

import { Entity } from '@/entity/entity.js'
import { TrackedEntity } from '@/tracking/tracked-entity.js'
import {
	isTrackedEntity,
	TRACKED_ENTITY,
	trackEntity,
	UntrackedEntityError,
} from '@/tracking/tracking.js'

type UserRow = {
	user_id: string
	name: string
	email: string
	password_hash: string | null
	tags: string[]
	profile: {
		bio: string | null
	}
	birthday: Date | null
	updated_at: Date
}

@Entity('tests.user')
class User extends TrackedEntity {
	user_id!: string
	name!: string
	email!: string
	password_hash!: string | null
	tags!: string[]
	profile!: {
		bio: string | null
	}
	birthday!: Date | null
	updated_at!: Date

	constructor(row: UserRow) {
		super()
		Object.assign(this, row)
	}

	rename(name: string): void {
		this.name = name
	}
}

@Entity('tests.admin')
class Admin extends User {
	mfa_secret!: string
}

const row = (): UserRow => ({
	birthday: null,
	email: 'bia@acme.com',
	name: 'Bia',
	password_hash: 'hash-1',
	profile: {
		bio: null,
	},
	tags: [
		'a',
	],
	updated_at: new Date('2026-12-06T10:00:00.000Z'),
	user_id: 'user-1',
})

const loaded = () => trackEntity(new User(row()))

describe('TrackedEntity', () => {
	it('should be clean right after it is loaded', () => {
		const user = loaded()

		expect(user.isDirty()).toBe(false)
		expect(user.dirtyFields()).toEqual([])
		expect(user.changes()).toEqual({})
	})

	it('should report a field an edit method changed, with before and after', () => {
		const user = loaded()

		user.rename('Beatriz')

		expect(user.isDirty()).toBe(true)
		expect(user.dirtyFields()).toEqual([
			'name',
		])
		expect(user.changes()).toEqual({
			name: {
				after: 'Beatriz',
				before: 'Bia',
			},
		})
	})

	it('should not report a value set back to what was loaded', () => {
		const user = loaded()

		user.rename('Beatriz')
		user.rename('Bia')

		expect(user.isDirty()).toBe(false)
		expect(user.changes()).toEqual({})
	})

	it('should compare a date by its instant', () => {
		const user = loaded()

		user.updated_at = new Date('2026-12-06T10:00:00.000Z')

		expect(user.isDirty()).toBe(false)

		user.birthday = new Date('1990-01-01T00:00:00.000Z')

		expect(user.changes()).toEqual({
			birthday: {
				after: new Date('1990-01-01T00:00:00.000Z'),
				before: null,
			},
		})
	})

	it('should see an in-place edit of a list or an object', () => {
		const user = loaded()

		user.tags.push('b')
		user.profile.bio = 'Kiter'

		expect(user.changes()).toEqual({
			profile: {
				after: {
					bio: 'Kiter',
				},
				before: {
					bio: null,
				},
			},
			tags: {
				after: [
					'a',
					'b',
				],
				before: [
					'a',
				],
			},
		})
	})

	it('should not count a list rebuilt with the same content', () => {
		const user = loaded()

		user.tags = [
			'a',
		]
		user.profile = {
			bio: null,
		}

		expect(user.isDirty()).toBe(false)
	})

	it('should read null and undefined as the same empty value', () => {
		const user = loaded()

		user.birthday = undefined as unknown as null

		expect(user.isDirty()).toBe(false)

		user.name = undefined as unknown as string

		expect(user.changes()).toEqual({
			name: {
				after: null,
				before: 'Bia',
			},
		})
	})

	it('should report every changed field, password_hash included', () => {
		const user = loaded()

		user.password_hash = 'hash-2'

		expect(user.isDirty()).toBe(true)
		expect(user.dirtyFields()).toEqual([
			'password_hash',
		])
		expect(user.changes()).toEqual({
			password_hash: {
				after: 'hash-2',
				before: 'hash-1',
			},
		})
	})

	it('should report a subclass field beside its parent ones', () => {
		const admin = trackEntity(
			Object.assign(new Admin(row()), {
				mfa_secret: 'secret-1',
			}),
		)

		admin.mfa_secret = 'secret-2'
		admin.rename('Ana')

		expect(admin.dirtyFields()).toEqual([
			'name',
			'mfa_secret',
		])
		expect(admin.changes()).toEqual({
			mfa_secret: {
				after: 'secret-2',
				before: 'secret-1',
			},
			name: {
				after: 'Ana',
				before: 'Bia',
			},
		})
	})

	it('should hand out a before value that cannot reach the snapshot', () => {
		const user = loaded()

		user.tags.push('b')

		const before = user.changes().tags?.before as string[]

		before.push('x')

		expect(user.changes().tags?.before).toEqual([
			'a',
		])
	})

	it('should hand out an after value that cannot reach the entity', () => {
		const user = loaded()

		user.tags.push('b')

		const after = user.changes().tags?.after as string[]

		after.push('x')

		expect(user.tags).toEqual([
			'a',
			'b',
		])
	})

	it('should carry the mark a repository reads, off the instance', () => {
		const user = loaded()

		expect((user as unknown as Record<symbol, unknown>)[TRACKED_ENTITY]).toBe(
			true,
		)
		expect(Object.getOwnPropertySymbols(user)).toEqual([])
	})

	it('should keep the snapshot off the instance', () => {
		const user = loaded()

		user.rename('Beatriz')

		expect(Object.keys(user).sort()).toEqual(Object.keys(row()).sort())
		expect(JSON.parse(JSON.stringify(user))).not.toHaveProperty('snapshot')
		expect({
			...user,
		}).toEqual({
			...row(),
			name: 'Beatriz',
		})
	})

	it('should come back from superjson untracked, its state unknown', () => {
		const user = loaded()

		user.rename('Beatriz')

		const parsed = superjson.parse<User>(superjson.stringify(user))

		expect(parsed).toBeInstanceOf(User)
		expect(parsed.name).toBe('Beatriz')
		expect(isTrackedEntity(parsed)).toBe(false)
		expect(() => parsed.isDirty()).toThrow(UntrackedEntityError)
		expect(() => parsed.changes()).toThrow(UntrackedEntityError)
		expect(user.isDirty()).toBe(true)
	})

	it('should refuse an entity built with new and never loaded', () => {
		const user = new User(row())

		expect(() => user.isDirty()).toThrow(
			'[entity] User was not loaded through a repository',
		)
		expect(() => user.dirtyFields()).toThrow(UntrackedEntityError)
	})
})
