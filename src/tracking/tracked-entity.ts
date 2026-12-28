import {
	cloneValue,
	type EntityChanges,
	type EntityField,
	entityTracker,
	type FieldChange,
	TRACKED_ENTITY,
} from './tracking.js'

/**
 * The base of an entity a repository writes back. A repository read keeps a
 * snapshot of the row it loaded; the entity's edit methods only assign
 * fields, and these three answer what changed since — the repository's
 * `update(entity)` writes those fields and nothing else.
 *
 * The snapshot lives beside the instance, never on it: a spread, `JSON`,
 * superjson or a zod parse of the entity carries none of it. An instance a
 * repository did not load — built with `new`, rebuilt by superjson — has no
 * snapshot, and these methods throw `UntrackedEntityError`.
 *
 * @example
 * ```ts
 * role.rename(input.name)
 *
 * const dirty = role.isDirty()
 *
 * if (!dirty) {
 *   return role
 * }
 *
 * const changes = role.changes()
 * const saved = await this.roleRepository.update(role)
 * ```
 */
export abstract class TrackedEntity {
	/** Read by the repository: snapshot this entity on every read and write. */
	get [TRACKED_ENTITY](): true {
		return true
	}

	/** Whether any field differs from the value the repository loaded. */
	isDirty(): boolean {
		return this.dirtyFields().length > 0
	}

	/** The fields that differ from the loaded values. */
	dirtyFields(): EntityField<this>[] {
		return entityTracker().dirtyFields(this) as EntityField<this>[]
	}

	/**
	 * Each changed field with its loaded and current value — `null` for no
	 * value. What an `*_updated` event carries as `changes`.
	 */
	changes(): EntityChanges<this> {
		const tracker = entityTracker()
		const current = this as Record<string, unknown>
		const changes: Record<string, FieldChange> = {}

		for (const field of tracker.dirtyFields(this)) {
			changes[field] = {
				after: cloneValue(current[field]) ?? null,
				before: tracker.persisted(this, field) ?? null,
			}
		}

		return changes as EntityChanges<this>
	}
}
